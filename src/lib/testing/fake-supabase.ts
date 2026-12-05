/**
 * Minimal in-memory stand-in for a Supabase PostgREST client, used by the
 * workflow end-to-end tests. It supports the subset the admissions workflow
 * uses: select/insert/update/delete with `eq`, `is`, `in`, `like`, `ilike`,
 * `gte`, `lte`, `order`, `limit`, `range`, `single` and `maybeSingle`.
 *
 * It is deliberately dumb: the point is to observe which rows the workflow
 * writes (especially `audit_log`) without touching a real database.
 */

export type Rows = Record<string, any[]>;

type Filter = { op: string; column: string; value: any };

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  const hex = idCounter.toString(16).padStart(12, "0");
  return `00000000-0000-4000-8000-${hex}`;
}

function readPath(row: any, column: string): any {
  // Supports `metadata->>key` style projections used by audit filters.
  const jsonMatch = column.match(/^(\w+)->>(\w+)$/);
  if (jsonMatch) return row?.[jsonMatch[1]]?.[jsonMatch[2]];
  return row?.[column];
}

function matches(row: any, filters: Filter[]): boolean {
  return filters.every((f) => {
    const actual = readPath(row, f.column);
    switch (f.op) {
      case "eq":
        return actual === f.value;
      case "is":
        return f.value === null ? actual === null || actual === undefined : actual === f.value;
      case "in":
        return (f.value as any[]).includes(actual);
      case "gte":
        return actual >= f.value;
      case "lte":
        return actual <= f.value;
      case "like":
      case "ilike": {
        const pattern = String(f.value)
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/%/g, ".*");
        return new RegExp(`^${pattern}$`, f.op === "ilike" ? "i" : "").test(String(actual ?? ""));
      }
      default:
        throw new Error(`fake-supabase: unsupported filter op "${String(f.op)}"`);
    }
  });
}

class Query implements PromiseLike<{ data: any; error: any; count?: number }> {
  private filters: Filter[] = [];
  private mode: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private payload: any = null;
  private conflictCols: string[] = [];
  private rangeStart: number = 0;
  private limitCount: number | null = null;
  private orderBy: { column: string; ascending: boolean } | null = null;

  constructor(
    private db: Rows,
    private table: string,
  ) {}

  private get rows(): any[] {
    this.db[this.table] ??= [];
    return this.db[this.table];
  }

  select(_cols?: string, _opts?: unknown) {
    if (this.mode === "select") this.mode = "select";
    return this;
  }
  insert(payload: any) {
    this.mode = "insert";
    this.payload = payload;
    return this;
  }
  update(payload: any) {
    this.mode = "update";
    this.payload = payload;
    return this;
  }
  upsert(payload: any, opts?: { onConflict?: string }) {
    this.mode = "upsert";
    this.payload = payload;
    this.conflictCols = opts?.onConflict
      ? opts.onConflict
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean)
      : ["id"];
    return this;
  }
  delete() {
    this.mode = "delete";
    return this;
  }
  eq(column: string, value: any) {
    this.filters.push({ op: "eq", column, value });
    return this;
  }
  is(column: string, value: any) {
    this.filters.push({ op: "is", column, value });
    return this;
  }
  in(column: string, value: any[]) {
    this.filters.push({ op: "in", column, value });
    return this;
  }
  gte(column: string, value: any) {
    this.filters.push({ op: "gte", column, value });
    return this;
  }
  lte(column: string, value: any) {
    this.filters.push({ op: "lte", column, value });
    return this;
  }
  like(column: string, value: any) {
    this.filters.push({ op: "like", column, value });
    return this;
  }
  ilike(column: string, value: any) {
    this.filters.push({ op: "ilike", column, value });
    return this;
  }
  or(_expr: string) {
    return this;
  }
  order(column: string, opts?: { ascending?: boolean }) {
    this.orderBy = { column, ascending: opts?.ascending !== false };
    return this;
  }
  limit(count: number) {
    this.limitCount = count;
    return this;
  }
  range(from: number, to: number) {
    this.rangeStart = Math.max(0, from);
    this.limitCount = Math.max(0, to - from + 1);
    return this;
  }

  private run(): { data: any; error: any; count: number } {
    if (this.mode === "insert") {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload];
      const created = list.map((r) => ({
        id: r.id ?? nextId(),
        created_at: new Date().toISOString(),
        ...r,
      }));
      this.rows.push(...created);
      return { data: created, error: null, count: created.length };
    }
    if (this.mode === "upsert") {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload];
      const out: any[] = [];
      for (const item of list) {
        const existing = this.rows.find((row) =>
          this.conflictCols.every((col) => item[col] !== undefined && row[col] === item[col]),
        );
        if (existing) {
          Object.assign(existing, item);
          out.push(existing);
        } else {
          const created = {
            id: item.id ?? nextId(),
            created_at: new Date().toISOString(),
            ...item,
          };
          this.rows.push(created);
          out.push(created);
        }
      }
      return { data: out, error: null, count: out.length };
    }
    if (this.mode === "update") {
      const hits = this.rows.filter((r) => matches(r, this.filters));
      for (const hit of hits) Object.assign(hit, this.payload);
      return { data: hits, error: null, count: hits.length };
    }
    if (this.mode === "delete") {
      const kept: any[] = [];
      const removed: any[] = [];
      for (const r of this.rows) (matches(r, this.filters) ? removed : kept).push(r);
      this.db[this.table] = kept;
      return { data: removed, error: null, count: removed.length };
    }
    let data = this.rows.filter((r) => matches(r, this.filters));
    if (this.orderBy) {
      const { column, ascending } = this.orderBy;
      data = [...data].sort((a, b) =>
        readPath(a, column) === readPath(b, column)
          ? 0
          : (readPath(a, column) > readPath(b, column) ? 1 : -1) * (ascending ? 1 : -1),
      );
    }
    const total = data.length;
    if (this.limitCount !== null) {
      data = data.slice(this.rangeStart, this.rangeStart + this.limitCount);
    }
    return { data, error: null, count: total };
  }

  maybeSingle() {
    const { data, error, count } = this.run();
    return Promise.resolve({ data: (data as any[])[0] ?? null, error, count });
  }
  single() {
    const { data, error, count } = this.run();
    const row = (data as any[])[0] ?? null;
    return Promise.resolve({
      data: row,
      error: row ? error : { message: "no rows" },
      count,
    });
  }
  then<A, B = never>(
    onFulfilled?: ((value: { data: any; error: any; count?: number }) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve(this.run()).then(onFulfilled, onRejected);
  }
}

/** Builds a fake client over `db`; mutations mutate `db` in place. */
export function fakeClient(db: Rows) {
  return { from: (table: string) => new Query(db, table) } as any;
}

/** Audit rows written so far, oldest first. */
export function auditRows(db: Rows): any[] {
  return db["audit_log"] ?? [];
}

/** Actions recorded in the audit trail, in order. */
export function auditActions(db: Rows): string[] {
  return auditRows(db).map((r) => r.action as string);
}
