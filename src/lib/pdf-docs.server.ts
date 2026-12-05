import { enrollmentResult } from "@/lib/enrollment-result";
/**
 * Server-rendered PDF documents (transcript, invoice, class roster).
 *
 * Built with pdf-lib, which is pure JavaScript and therefore safe in the app's
 * edge server runtime. The numbers are never recomputed here: transcripts read
 * the stored snapshot or the shared grading helpers, invoices read the
 * database-derived totals, and the roster reuses the attendance roll-call read.
 *
 * The standard PDF fonts can only encode Latin text, so labels are English and
 * names fall back to the Latin field; any remaining non-Latin characters are
 * transliterated away rather than crashing the document.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { letterForGrade, pointsForLetter } from "@/lib/grading";
import { ID_CARD_LOGO_JPEG_BASE64 } from "@/lib/id-card-logo";

type Ctx = { supabase: any; userId: string };

const BRAND_COLOR = rgb(0.486, 0.114, 0.18);
const INK = rgb(0.11, 0.098, 0.09);
const MUTED = rgb(0.45, 0.44, 0.42);
const RULE = rgb(0.85, 0.84, 0.82);
const PIU_BLUE = rgb(0, 0.2, 0.4);
const PIU_RED = rgb(0.8, 0, 0);
const PIU_PALE = rgb(0.965, 0.975, 0.985);

/** Standard fonts are WinAnsi-only; drop anything they cannot encode. */
function latin(value: unknown): string {
  const s = value == null ? "" : String(value);
  // eslint-disable-next-line no-control-regex
  return s.replace(/[^\u0009\u000A\u0020-\u00FF]/g, "").trim();
}

function money(value: unknown): string {
  const n = Number(value ?? 0);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function day(value: unknown): string {
  if (!value) return "-";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? "-" : d.toISOString().slice(0, 10);
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(raw: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < raw.length; i += chunk) {
    binary += String.fromCharCode(...raw.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fitText(value: unknown, font: PDFFont, maxWidth: number, size: number): string {
  const safe = latin(value) || "-";
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) return safe;
  let clipped = safe;
  while (clipped.length > 1 && font.widthOfTextAtSize(`${clipped}...`, size) > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}...`;
}

function drawRightText(
  page: PDFPage,
  value: string,
  right: number,
  y: number,
  font: PDFFont,
  size: number,
  color = INK,
) {
  page.drawText(value, { x: right - font.widthOfTextAtSize(value, size), y, font, size, color });
}

type Doc = Awaited<ReturnType<typeof newDoc>>;

async function newDoc(title: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setProducer("Passion University");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595, 842]); // A4
  let y = 780;

  const api = {
    pdf,
    get y() {
      return y;
    },
    space(amount: number) {
      y -= amount;
      api.ensure(0);
    },
    ensure(needed: number) {
      if (y - needed < 60) {
        page = pdf.addPage([595, 842]);
        y = 780;
      }
    },
    text(
      value: string,
      opts: {
        x?: number;
        size?: number;
        bold?: boolean;
        color?: typeof INK;
        advance?: number;
      } = {},
    ) {
      const size = opts.size ?? 10;
      page.drawText(latin(value) || " ", {
        x: opts.x ?? 50,
        y,
        size,
        font: opts.bold ? bold : regular,
        color: opts.color ?? INK,
      });
      if (opts.advance !== 0) y -= opts.advance ?? size + 6;
      api.ensure(0);
    },
    row(cells: Array<{ text: string; x: number; bold?: boolean; size?: number }>, advance = 16) {
      api.ensure(advance);
      for (const cell of cells) {
        page.drawText(latin(cell.text) || " ", {
          x: cell.x,
          y,
          size: cell.size ?? 9,
          font: cell.bold ? bold : regular,
          color: cell.bold ? INK : INK,
        });
      }
      y -= advance;
    },
    rule() {
      api.ensure(12);
      page.drawLine({
        start: { x: 50, y: y + 4 },
        end: { x: 545, y: y + 4 },
        thickness: 0.7,
        color: RULE,
      });
      y -= 12;
    },
    header(kicker: string, heading: string, subtitle?: string) {
      page.drawRectangle({ x: 0, y: 812, width: 595, height: 30, color: BRAND_COLOR });
      page.drawText("PASSION UNIVERSITY", {
        x: 50,
        y: 821,
        size: 11,
        font: bold,
        color: rgb(1, 1, 1),
      });
      y = 770;
      api.text(kicker.toUpperCase(), { size: 8, color: MUTED, advance: 22 });
      api.text(heading, { size: 20, bold: true, advance: subtitle ? 18 : 26 });
      if (subtitle) api.text(subtitle, { size: 10, color: MUTED, advance: 26 });
    },
    footer(note: string) {
      for (const p of pdf.getPages()) {
        p.drawText(latin(note) || " ", { x: 50, y: 32, size: 8, font: regular, color: MUTED });
      }
    },
    async bytes(): Promise<string> {
      const raw = await pdf.save();
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < raw.length; i += chunk) {
        binary += String.fromCharCode(...raw.subarray(i, i + chunk));
      }
      return btoa(binary);
    },
  };
  return api;
}

function keyValues(doc: Doc, pairs: Array<[string, string]>) {
  for (const [label, value] of pairs) {
    doc.row([
      { text: label, x: 50, bold: true },
      { text: value, x: 200 },
    ]);
  }
  doc.space(6);
}

/* ------------------------------- transcript ------------------------------- */

type TranscriptCourse = {
  code: string;
  title_en: string;
  title_ar: string;
  credits: number;
  grade: number | null;
  grade_letter: string | null;
  term_en: string;
  term_ar: string;
  component_marks?: {
    practical_max: number;
    practical_score: number | null;
    theoretical_max: number;
    theoretical_score: number | null;
    total: number | null;
  } | null;
};

type TranscriptSnapshot = {
  student_number: string;
  full_name_en: string | null;
  full_name_ar: string | null;
  program_en: string | null;
  program_ar: string | null;
  total_credits: number;
  gpa: number;
  courses: TranscriptCourse[];
  generated_at?: string;
};

/** Reads a stored transcript, or derives one live with the shared grading math. */
async function transcriptSnapshot(
  admin: any,
  studentId: string,
  transcriptId?: string,
): Promise<TranscriptSnapshot> {
  if (transcriptId) {
    const { data } = await admin
      .from("transcripts")
      .select("snapshot_json, generated_at, student_id")
      .eq("id", transcriptId)
      .maybeSingle();
    if (data?.snapshot_json && data.student_id === studentId) {
      return { ...(data.snapshot_json as TranscriptSnapshot), generated_at: data.generated_at };
    }
  }

  const { data: student } = await admin
    .from("students")
    .select("id, user_id, student_number, programs(name_ar,name_en)")
    .eq("id", studentId)
    .maybeSingle();
  if (!student) throw new Error("not_found");

  const { data: profile } = await admin
    .from("profiles")
    .select("full_name_ar, full_name_en")
    .eq("id", student.user_id)
    .maybeSingle();

  const { data: rows } = await admin
    .from("enrollments")
    .select(
      "grade, grade_letter, final_released, enrollment_marks(*), courses(code,title_ar,title_en,credits), academic_terms:term_id(name_ar,name_en)",
    )
    .eq("student_id", studentId);

  let credits = 0;
  let points = 0;
  const courses: TranscriptCourse[] = (rows ?? [])
    .map(enrollmentResult)
    .filter((r: any) => r.final_released)
    .map((r: any) => {
      const c = r.courses;
      const letter = r.grade_letter || (r.grade != null ? letterForGrade(Number(r.grade)) : null);
      if (letter && c?.credits && !r.enrollment_marks) {
        credits += c.credits;
        points += pointsForLetter(letter) * c.credits;
      }
      return {
        code: c?.code ?? "",
        title_en: c?.title_en ?? "",
        title_ar: c?.title_ar ?? "",
        credits: c?.credits ?? 0,
        grade: r.grade,
        grade_letter: letter,
        component_marks: r.enrollment_marks ?? null,
        term_en: r.academic_terms?.name_en ?? "",
        term_ar: r.academic_terms?.name_ar ?? "",
      };
    });

  return {
    student_number: student.student_number,
    full_name_en: profile?.full_name_en ?? null,
    full_name_ar: profile?.full_name_ar ?? null,
    program_en: (student as any).programs?.name_en ?? null,
    program_ar: (student as any).programs?.name_ar ?? null,
    total_credits: credits,
    gpa: credits > 0 ? Number((points / credits).toFixed(2)) : 0,
    courses,
    generated_at: new Date().toISOString(),
  };
}

export async function transcriptPdf(
  ctx: Ctx,
  input: { studentId: string; transcriptId?: string },
): Promise<{ filename: string; base64: string }> {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { data: studentOwner } = await admin
    .from("students")
    .select("user_id")
    .eq("id", input.studentId)
    .maybeSingle();
  if (!studentOwner) throw new Error("NOT_FOUND");
  if (studentOwner.user_id !== ctx.userId) {
    const { data: roleRows } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", ctx.userId);
    const roles = (roleRows ?? []).map((r: { role: string }) => r.role);
    const allowed = ["super_admin", "admin", "staff", "registrar", "dean", "exam_board"];
    if (!roles.some((r: string) => allowed.includes(r))) {
      throw new Error("FORBIDDEN");
    }
  }
  const snap = await transcriptSnapshot(admin, input.studentId, input.transcriptId);

  const doc = await newDoc(`Transcript ${snap.student_number}`);
  doc.header("Official academic record", "Academic Transcript");
  keyValues(doc, [
    ["Student", latin(snap.full_name_en || snap.full_name_ar) || snap.student_number],
    ["Student number", snap.student_number],
    ["Program", latin(snap.program_en || snap.program_ar) || "-"],
    ["Issued", day(snap.generated_at ?? new Date().toISOString())],
  ]);
  doc.rule();

  doc.row(
    [
      { text: "Term", x: 50, bold: true },
      { text: "Code", x: 190, bold: true },
      { text: "Course", x: 250, bold: true },
      { text: "Cr.", x: 445, bold: true },
      { text: "Grade", x: 480, bold: true },
      { text: "Letter", x: 515, bold: true },
    ],
    18,
  );

  const sorted = [...snap.courses].sort((a, b) => a.term_en.localeCompare(b.term_en));
  for (const c of sorted) {
    doc.row([
      { text: c.term_en || c.term_ar || "-", x: 50 },
      { text: c.code, x: 190 },
      { text: (latin(c.title_en || c.title_ar) || "-").slice(0, 34), x: 250 },
      { text: String(c.credits), x: 445 },
      { text: c.grade == null ? "-" : String(c.grade), x: 480 },
      {
        text: c.component_marks
          ? c.grade != null && c.grade >= 60
            ? "Pass"
            : "Fail"
          : (c.grade_letter ?? "-"),
        x: 515,
      },
    ]);
    if (c.component_marks)
      doc.row([
        {
          text: `Practical: ${c.component_marks.practical_score ?? "-"}/${c.component_marks.practical_max}    Theoretical: ${c.component_marks.theoretical_score ?? "-"}/${c.component_marks.theoretical_max}`,
          x: 190,
        },
      ]);
  }
  if (sorted.length === 0) doc.row([{ text: "No graded courses yet.", x: 50 }]);

  doc.rule();
  keyValues(doc, [
    ["Credits earned", String(snap.total_credits)],
    ["Cumulative GPA", snap.gpa.toFixed(2)],
  ]);
  doc.footer(
    "Passion University - computer generated transcript. Arabic names appear in the portal.",
  );

  return { filename: `transcript-${snap.student_number}.pdf`, base64: await doc.bytes() };
}

/* --------------------------------- invoice -------------------------------- */

export async function invoicePdf(
  ctx: Ctx,
  input: { invoiceId: string },
): Promise<{ filename: string; base64: string }> {
  const { data: invoice, error } = await ctx.supabase
    .from("invoices")
    .select(
      "id, invoice_number, status, currency, subtotal_amount, discount_amount, total_amount, paid_amount, issued_at, due_at, notes, student_id, invoice_lines(description, quantity, unit_amount, line_total)",
    )
    .eq("id", input.invoiceId)
    .maybeSingle();
  if (error) throw error;
  if (!invoice) throw new Error("not_found");

  const { data: student } = await ctx.supabase
    .from("students")
    .select("student_number, user_id")
    .eq("id", invoice.student_id)
    .maybeSingle();
  const { data: profile } = student?.user_id
    ? await ctx.supabase
        .from("profiles")
        .select("full_name_en, full_name_ar")
        .eq("id", student.user_id)
        .maybeSingle()
    : { data: null };

  const { data: payments } = await ctx.supabase
    .from("payment_records")
    .select("amount, payment_method, payment_date, status")
    .eq("invoice_id", invoice.id)
    .order("payment_date", { ascending: false });

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${invoice.invoice_number}`);
  pdf.setProducer("Passion International University");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const crest = await pdf.embedJpg(decodeBase64(ID_CARD_LOGO_JPEG_BASE64));
  const currency = latin(invoice.currency) || "SYP";
  const studentName =
    latin(profile?.full_name_en || profile?.full_name_ar) || student?.student_number || "-";
  const lines = invoice.invoice_lines ?? [];
  let page = pdf.addPage([595, 842]);
  let y = 0;

  const drawHeader = () => {
    page.drawRectangle({ x: 0, y: 724, width: 595, height: 118, color: PIU_PALE });
    page.drawRectangle({ x: 0, y: 834, width: 595, height: 8, color: PIU_BLUE });
    page.drawRectangle({ x: 0, y: 830, width: 595, height: 4, color: PIU_RED });
    page.drawImage(crest, { x: 50, y: 752, width: 58, height: 58 });
    page.drawText("PASSION INTERNATIONAL UNIVERSITY", {
      x: 122,
      y: 786,
      size: 13,
      font: bold,
      color: PIU_BLUE,
    });
    page.drawText("Student Finance Office", {
      x: 122,
      y: 767,
      size: 9,
      font: regular,
      color: MUTED,
    });
    drawRightText(page, "INVOICE", 545, 786, bold, 22, PIU_BLUE);
    drawRightText(page, latin(invoice.invoice_number) || "-", 545, 764, bold, 11, INK);
    page.drawLine({
      start: { x: 50, y: 738 },
      end: { x: 545, y: 738 },
      thickness: 0.8,
      color: RULE,
    });
    y = 702;
  };

  const drawFooter = () => {
    const pages = pdf.getPages();
    pages.forEach((pdfPage, index) => {
      pdfPage.drawLine({
        start: { x: 50, y: 48 },
        end: { x: 545, y: 48 },
        thickness: 0.6,
        color: RULE,
      });
      pdfPage.drawText("Passion International University | Computer-generated invoice", {
        x: 50,
        y: 31,
        size: 7.5,
        font: regular,
        color: MUTED,
      });
      drawRightText(
        pdfPage,
        `Generated ${day(new Date().toISOString())} | Page ${index + 1} of ${pages.length}`,
        545,
        31,
        regular,
        7.5,
        MUTED,
      );
    });
  };

  const newInvoicePage = () => {
    page = pdf.addPage([595, 842]);
    drawHeader();
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < 66) newInvoicePage();
  };

  const metadata = [
    ["ISSUED", day(invoice.issued_at)],
    ["DUE", day(invoice.due_at)],
    ["STATUS", latin(invoice.status).replaceAll("_", " ").toUpperCase() || "-"],
  ] as const;

  drawHeader();
  page.drawText("BILL TO", { x: 50, y, size: 7.5, font: bold, color: PIU_RED });
  page.drawText(fitText(studentName, bold, 260, 13), {
    x: 50,
    y: y - 20,
    size: 13,
    font: bold,
    color: INK,
  });
  page.drawText(`Student number  ${latin(student?.student_number) || "-"}`, {
    x: 50,
    y: y - 39,
    size: 9,
    font: regular,
    color: MUTED,
  });
  metadata.forEach(([label, value], index) => {
    const rowY = y - index * 20;
    page.drawText(label, { x: 358, y: rowY, size: 7.5, font: bold, color: MUTED });
    drawRightText(
      page,
      value,
      545,
      rowY,
      index === 2 ? bold : regular,
      9,
      index === 2 ? PIU_BLUE : INK,
    );
  });
  y -= 82;

  const drawChargeHeader = () => {
    page.drawRectangle({ x: 50, y: y - 5, width: 495, height: 26, color: PIU_BLUE });
    page.drawText("DESCRIPTION", { x: 62, y: y + 4, size: 8, font: bold, color: rgb(1, 1, 1) });
    drawRightText(page, "QTY", 382, y + 4, bold, 8, rgb(1, 1, 1));
    drawRightText(page, "UNIT", 466, y + 4, bold, 8, rgb(1, 1, 1));
    drawRightText(page, "TOTAL", 533, y + 4, bold, 8, rgb(1, 1, 1));
    y -= 30;
  };

  drawChargeHeader();
  if (lines.length === 0) {
    page.drawText("No charge lines", { x: 62, y, size: 9, font: regular, color: MUTED });
    y -= 24;
  } else {
    for (const line of lines) {
      ensureSpace(32);
      page.drawText(fitText(line.description, regular, 276, 9), {
        x: 62,
        y,
        size: 9,
        font: regular,
        color: INK,
      });
      drawRightText(page, String(line.quantity), 382, y, regular, 9);
      drawRightText(page, money(line.unit_amount), 466, y, regular, 9);
      drawRightText(page, money(line.line_total), 533, y, bold, 9);
      page.drawLine({
        start: { x: 50, y: y - 10 },
        end: { x: 545, y: y - 10 },
        thickness: 0.45,
        color: RULE,
      });
      y -= 27;
    }
  }

  ensureSpace(142);
  const outstanding = Number(invoice.total_amount ?? 0) - Number(invoice.paid_amount ?? 0);
  const totals = [
    ["Subtotal", money(invoice.subtotal_amount), false],
    ["Discount", money(invoice.discount_amount), false],
    ["Total", money(invoice.total_amount), true],
    ["Paid", money(invoice.paid_amount), false],
    ["Outstanding", money(outstanding), true],
  ] as const;
  y -= 4;
  totals.forEach(([label, value, emphasized], index) => {
    const rowY = y - index * 23;
    if (label === "Outstanding") {
      page.drawRectangle({ x: 336, y: rowY - 7, width: 209, height: 25, color: PIU_PALE });
      page.drawRectangle({ x: 336, y: rowY - 7, width: 4, height: 25, color: PIU_RED });
    }
    page.drawText(label, {
      x: 350,
      y: rowY,
      size: emphasized ? 9.5 : 8.5,
      font: emphasized ? bold : regular,
      color: emphasized ? PIU_BLUE : MUTED,
    });
    drawRightText(
      page,
      `${value} ${currency}`,
      533,
      rowY,
      emphasized ? bold : regular,
      emphasized ? 10 : 8.5,
      emphasized ? INK : MUTED,
    );
  });
  y -= 126;

  if ((payments ?? []).length > 0) {
    ensureSpace(56 + (payments?.length ?? 0) * 20);
    page.drawText("PAYMENT HISTORY", { x: 50, y, size: 8, font: bold, color: PIU_RED });
    y -= 22;
    for (const payment of payments ?? []) {
      ensureSpace(22);
      page.drawText(day(payment.payment_date), { x: 50, y, size: 8.5, font: regular, color: INK });
      page.drawText(fitText(payment.payment_method, regular, 120, 8.5), {
        x: 160,
        y,
        size: 8.5,
        font: regular,
        color: INK,
      });
      page.drawText(fitText(payment.status, regular, 90, 8.5), {
        x: 310,
        y,
        size: 8.5,
        font: regular,
        color: MUTED,
      });
      drawRightText(page, `${money(payment.amount)} ${currency}`, 533, y, bold, 8.5);
      y -= 20;
    }
    y -= 8;
  }

  if (invoice.notes) {
    ensureSpace(54);
    page.drawText("NOTES", { x: 50, y, size: 8, font: bold, color: PIU_RED });
    y -= 18;
    page.drawText(fitText(invoice.notes, regular, 495, 8.5), {
      x: 50,
      y,
      size: 8.5,
      font: regular,
      color: MUTED,
    });
  }

  drawFooter();
  const raw = await pdf.save();
  return { filename: `invoice-${invoice.invoice_number}.pdf`, base64: bytesToBase64(raw) };
}

/* --------------------------------- receipt -------------------------------- */

/**
 * Receipt PDF. Receipts are issued by the database when a payment is confirmed,
 * so this only renders the stored row — it never derives amounts or balances.
 */
export async function receiptPdf(
  ctx: Ctx,
  input: { receiptId: string },
): Promise<{ filename: string; base64: string }> {
  const { data: receipt, error } = await ctx.supabase
    .from("receipts")
    .select(
      "id, receipt_number, amount, currency, balance_after, generated_at, student_id, payment_record_id",
    )
    .eq("id", input.receiptId)
    .maybeSingle();
  if (error) throw error;
  if (!receipt) throw new Error("not_found");

  const { data: payment } = await ctx.supabase
    .from("payment_records")
    .select("payment_method, payment_date, status, invoice_id, provider_transaction_id")
    .eq("id", receipt.payment_record_id)
    .maybeSingle();

  const { data: invoice } = payment?.invoice_id
    ? await ctx.supabase
        .from("invoices")
        .select("invoice_number, total_amount, paid_amount, status")
        .eq("id", payment.invoice_id)
        .maybeSingle()
    : { data: null };

  const { data: student } = await ctx.supabase
    .from("students")
    .select("student_number, user_id")
    .eq("id", receipt.student_id)
    .maybeSingle();
  const { data: profile } = student?.user_id
    ? await ctx.supabase
        .from("profiles")
        .select("full_name_en, full_name_ar")
        .eq("id", student.user_id)
        .maybeSingle()
    : { data: null };

  const doc = await newDoc(`Receipt ${receipt.receipt_number}`);
  doc.header("Payment receipt", `Receipt ${receipt.receipt_number}`);
  keyValues(doc, [
    [
      "Student",
      latin(profile?.full_name_en || profile?.full_name_ar) || (student?.student_number ?? "-"),
    ],
    ["Student number", student?.student_number ?? "-"],
    ["Issued", day(receipt.generated_at)],
    ["Invoice", invoice?.invoice_number ?? "-"],
  ]);
  doc.rule();

  keyValues(doc, [
    ["Payment date", day(payment?.payment_date)],
    ["Method", String(payment?.payment_method ?? "-")],
    ["Reference", latin(payment?.provider_transaction_id) || "-"],
    ["Amount received", `${money(receipt.amount)} ${receipt.currency}`],
    ["Balance after payment", `${money(receipt.balance_after)} ${receipt.currency}`],
  ]);

  if (invoice) {
    doc.rule();
    keyValues(doc, [
      ["Invoice total", `${money(invoice.total_amount)} ${receipt.currency}`],
      ["Invoice paid", `${money(invoice.paid_amount)} ${receipt.currency}`],
      ["Invoice status", String(invoice.status)],
    ]);
  }

  doc.rule();
  doc.text("This receipt confirms the payment recorded above.", { size: 9, color: MUTED });
  doc.footer("Passion University - computer generated receipt.");

  return { filename: `receipt-${receipt.receipt_number}.pdf`, base64: await doc.bytes() };
}

/* ---------------------------------- roster -------------------------------- */

export async function rosterPdf(
  ctx: Ctx,
  input: { sessionId: string },
): Promise<{ filename: string; base64: string }> {
  const mod = await import("@/lib/attendance.server");
  const sheet = await mod.rollCallSheet(ctx, input.sessionId);
  if (!sheet.canMark) throw new Error("forbidden");
  const session = sheet.session as any;
  const course = session.courses ?? {};

  const doc = await newDoc(`Roster ${course.code ?? ""}`);
  doc.header(
    "Class roster",
    latin(course.code ? `${course.code} - ${course.title_en ?? ""}` : "Class roster"),
    `${day(session.scheduled_date)}  ${String(session.start_time ?? "").slice(0, 5)}-${String(session.end_time ?? "").slice(0, 5)}`,
  );
  keyValues(doc, [
    ["Session type", String(session.session_type ?? "-")],
    ["Students", String(sheet.rows.length)],
    ["Marked", sheet.alreadyMarked ? "yes" : "no"],
  ]);
  doc.rule();

  doc.row(
    [
      { text: "#", x: 50, bold: true },
      { text: "Student no.", x: 80, bold: true },
      { text: "Name", x: 180, bold: true },
      { text: "Status", x: 400, bold: true },
      { text: "Signature", x: 470, bold: true },
    ],
    18,
  );
  sheet.rows.forEach((r: any, index: number) => {
    doc.row([
      { text: String(index + 1), x: 50 },
      { text: r.studentNumber, x: 80 },
      {
        text: (latin(r.profile?.full_name_en || r.profile?.full_name_ar) || "-").slice(0, 36),
        x: 180,
      },
      { text: sheet.alreadyMarked ? String(r.status) : "", x: 400 },
      { text: "____________", x: 470 },
    ]);
  });
  if (sheet.rows.length === 0) doc.row([{ text: "No enrolled students.", x: 50 }]);

  doc.footer("Passion University - computer generated class roster.");
  return {
    filename: `roster-${course.code ?? "session"}-${day(session.scheduled_date)}.pdf`,
    base64: await doc.bytes(),
  };
}
