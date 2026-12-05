import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormatDate } from "@/lib/format-date";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useStudentId } from "@/lib/lms";
import { useLocaleName } from "@/lib/sis";
import { usePagination, paginationMeta } from "@/hooks/usePagination";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  PAYMENT_METHODS,
  invoiceStatusVariant,
  useFeeItems,
  useMoney,
  type PaymentMethod,
} from "@/lib/fees";
import {
  cancelInvoice,
  createInvoice,
  getStudentFees,
  issueInvoice,
  recordPayment,
} from "@/lib/fees.functions";

import { PageHeader } from "@/components/common/PageHeader";
import { AppBreadcrumbs } from "@/components/common/AppBreadcrumbs";
import { EmptyState, NoStudentRecordState } from "@/components/common/EmptyState";
import { ListSkeleton } from "@/components/common/DataState";
import { Pagination } from "@/components/common/Pagination";
import { RouteError, RouteNotFound } from "@/components/common/RouteError";
import { PdfDownloadButton } from "@/components/common/PdfDownloadButton";
import { PdfPreviewButton } from "@/components/common/PdfPreviewDialog";
import {
  BulkEmailButton,
  BulkPdfDownloadButton,
  EmailDocumentButton,
  safeLog,
  type FeeDocRef,
} from "@/components/fees/FeeDocumentActions";
import { FeeFilterPresets, type FeeFilterValue } from "@/components/fees/FeeFilterPresets";
import { MyScholarships } from "@/components/fees/MyScholarships";
import { downloadCsv, feesCsv, type FeesCsvRow } from "@/lib/fees-csv";
import { Checkbox } from "@/components/ui/checkbox";
import {
  PayInvoiceDialog,
  PaymentAttempts,
  PaymentReturnNotice,
} from "@/components/fees/OnlinePayment";
import {
  DeclareOnsiteDialog,
  OnsiteConfirmationsQueue,
  PaymentStatusNote,
  WithdrawClaimButton,
} from "@/components/fees/OnsitePayments";
import { onlinePaymentsEnabled } from "@/lib/feature-flags";
import { reconcilePayments } from "@/lib/payments.functions";
import { invoicePdfDocument, receiptPdfDocument } from "@/lib/pdf-docs.functions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/fees")({
  head: () => ({
    meta: [
      { title: "Fees & Billing — University Hub" },
      {
        name: "description",
        content: "Student invoices, balances and recorded payments for the university.",
      },
      { property: "og:title", content: "Fees & Billing — University Hub" },
      {
        property: "og:description",
        content: "Student invoices, balances and recorded payments for the university.",
      },
    ],
  }),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: FeesPage,
});

const STATUSES = ["draft", "issued", "sent", "partial", "paid", "overdue", "cancelled"] as const;

/** Confirmed payments carry the receipts; drafts and failures contribute nothing. */
function receiptsOf(invoice: any): any[] {
  const records = Array.isArray(invoice.payment_records)
    ? invoice.payment_records
    : invoice.payment_records
      ? [invoice.payment_records]
      : [];
  return records
    .filter((p: any) => p.status === "confirmed")
    .flatMap((p: any) => {
      // PostgREST may return a one-to-one relation as a single object instead
      // of an array — normalize so callers never trip over `.map`.
      const r = p.receipts;
      return Array.isArray(r) ? r : r ? [r] : [];
    });
}

/** Flattens one invoice row (with its receipts) into the CSV shape. */
function invoiceCsvRow(invoice: any): FeesCsvRow {
  const receipts = receiptsOf(invoice);
  const total = Number(invoice.total_amount ?? 0);
  const paid = Number(invoice.paid_amount ?? 0);
  return {
    invoiceNumber: invoice.invoice_number,
    studentNumber: invoice.students?.student_number ?? null,
    status: invoice.status,
    currency: invoice.currency,
    issuedAt: invoice.issued_at,
    dueAt: invoice.due_at,
    total,
    paid,
    outstanding: total - paid,
    receiptNumbers: receipts.map((r: any) => r.receipt_number).filter(Boolean),
    receiptTotal: receipts.reduce((sum: number, r: any) => sum + Number(r.amount ?? 0), 0),
    balanceAfter: receipts.length > 0 ? Number(receipts[0].balance_after ?? 0) : null,
  };
}

function FeesPage() {
  const { t } = useTranslation();
  const { hasAnyRole } = useAuth();
  const isFinance = hasAnyRole(["super_admin", "staff", "finance_staff"]);

  return (
    <>
      <AppBreadcrumbs
        items={[{ label: t("nav.dashboard"), to: "/dashboard" }, { label: t("fees.title") }]}
      />
      <PageHeader title={t("fees.title")} description={t("fees.subtitle")} />
      {isFinance ? <FinanceView /> : <MyFeesView />}
    </>
  );
}

/* ----------------------------- Finance staff ----------------------------- */

function FinanceView() {
  const { t } = useTranslation();
  const money = useMoney();
  const { page, limit, setPage, setLimit, reset, from, to } = usePagination();
  const [status, setStatus] = useState("all");
  const [searchRaw, setSearchRaw] = useState("");
  const search = useDebouncedValue(searchRaw, 300);
  const [issuedFrom, setIssuedFrom] = useState("");
  const [issuedTo, setIssuedTo] = useState("");
  const [docType, setDocType] = useState<FeeFilterValue["documentType"]>("all");
  const [openInvoice, setOpenInvoice] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["invoices", page, limit, status, search, issuedFrom, issuedTo],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase
        .from("invoices")
        .select(
          "id, invoice_number, status, currency, total_amount, paid_amount, issued_at, due_at, student_id, students(student_number), payment_records(id, amount, status, receipts(id, receipt_number, balance_after))",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .range(from, to);
      if (status !== "all") q = q.eq("status", status as never);
      if (search) q = q.ilike("invoice_number", `%${search}%`);
      // Date range filters the issue date; drafts have no issued_at and drop out.
      if (issuedFrom) q = q.gte("issued_at", `${issuedFrom}T00:00:00Z`);
      if (issuedTo) q = q.lte("issued_at", `${issuedTo}T23:59:59Z`);
      const { data, error, count } = await q;
      if (error) throw error;
      return { rows: data ?? [], total: count ?? 0 };
    },
  });

  const rows = data?.rows ?? [];
  const selectedRows = rows.filter((r: any) => selected.includes(r.id));
  const allSelected = rows.length > 0 && selectedRows.length === rows.length;

  const toggleRow = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleAll = () => setSelected(allSelected ? [] : rows.map((r: any) => r.id));

  /** Filters recorded alongside every export so history explains the payload. */
  const filterSnapshot = {
    status,
    documentType: docType,
    issuedFrom: issuedFrom || null,
    issuedTo: issuedTo || null,
    search: search || null,
  };

  /** Document type narrows what a bulk action touches, not the invoice list. */
  const selectedDocs: FeeDocRef[] = [
    ...(docType === "receipt"
      ? []
      : selectedRows.map((r: any) => ({
          kind: "invoice" as const,
          id: r.id,
          number: r.invoice_number as string,
        }))),
    ...(docType === "invoice"
      ? []
      : selectedRows.flatMap((r: any) =>
          receiptsOf(r).map((rec: any) => ({
            kind: "receipt" as const,
            id: rec.id,
            number: rec.receipt_number as string,
          })),
        )),
  ];

  const csvSource = () => (selectedRows.length > 0 ? selectedRows : rows);
  const csvText = () => feesCsv(csvSource().map(invoiceCsvRow));

  const exportCsv = async () => {
    const source = csvSource();
    downloadCsv(csvText(), `fees-${new Date().toISOString().slice(0, 10)}.csv`);
    await safeLog({
      action: "csv_export",
      scope: "fees",
      filters: filterSnapshot,
      documentIds: source.map((r: any) => r.id).slice(0, 500),
      documentNumbers: source.map((r: any) => r.invoice_number).slice(0, 500),
      documentCount: source.length,
      succeededCount: source.length,
      failedCount: 0,
      status: "success",
    });
  };

  const applyPreset = (preset: FeeFilterValue) => {
    setStatus(preset.status || "all");
    setDocType(preset.documentType);
    setIssuedFrom(preset.issuedFrom);
    setIssuedTo(preset.issuedTo);
    setSelected([]);
    reset();
  };

  return (
    <div className="mt-4 space-y-4">
      <OnsiteConfirmationsQueue />

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56">
          <Label>{t("fees.searchInvoice")}</Label>
          <Input
            value={searchRaw}
            onChange={(e) => {
              setSearchRaw(e.target.value);
              reset();
            }}
            placeholder="INV-2026-0001"
          />
        </div>
        <div className="w-44">
          <Label>{t("fees.status")}</Label>
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v);
              reset();
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("common.all")}</SelectItem>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`fees.statuses.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Label>{t("fees.issuedFrom")}</Label>
          <Input
            type="date"
            value={issuedFrom}
            onChange={(e) => {
              setIssuedFrom(e.target.value);
              reset();
            }}
          />
        </div>
        <div className="w-40">
          <Label>{t("fees.issuedTo")}</Label>
          <Input
            type="date"
            value={issuedTo}
            onChange={(e) => {
              setIssuedTo(e.target.value);
              reset();
            }}
          />
        </div>
        <div className="w-40">
          <Label>{t("fees.documentType")}</Label>
          <Select
            value={docType}
            onValueChange={(v) => setDocType(v as FeeFilterValue["documentType"])}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("common.all")}</SelectItem>
              <SelectItem value="invoice">{t("fees.docKinds.invoice")}</SelectItem>
              <SelectItem value="receipt">{t("fees.docKinds.receipt")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {issuedFrom || issuedTo || status !== "all" || searchRaw || docType !== "all" ? (
          <Button
            variant="ghost"
            onClick={() => {
              setIssuedFrom("");
              setIssuedTo("");
              setStatus("all");
              setDocType("all");
              setSearchRaw("");
              setSelected([]);
              reset();
            }}
          >
            {t("fees.clearFilters")}
          </Button>
        ) : null}
        <div className="ms-auto flex flex-wrap gap-2">
          {onlinePaymentsEnabled ? <ReconcileButton /> : null}
          <FeeCatalogueDialog />
          <NewInvoiceDialog />
        </div>
      </div>

      <FeeFilterPresets
        value={{ status, documentType: docType, issuedFrom, issuedTo }}
        onApply={applyPreset}
      />

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {t("fees.selectedCount", { count: selectedRows.length })}
        </span>
        <BulkPdfDownloadButton items={selectedDocs} filters={filterSnapshot} />
        <BulkPdfDownloadButton
          mode="zip"
          items={selectedDocs}
          filters={filterSnapshot}
          extraFiles={
            selectedRows.length > 0 ? [{ filename: "fees-summary.csv", text: csvText() }] : []
          }
        />
        <BulkEmailButton items={selectedDocs} filters={filterSnapshot} />
        <Button variant="outline" onClick={() => void exportCsv()} disabled={rows.length === 0}>
          <FileSpreadsheet className="me-2 h-4 w-4" />
          {t("fees.exportCsv")}
        </Button>
        <Button variant="ghost" asChild className="ms-auto">
          <Link to="/fees-exports">{t("fees.exportHistory")}</Link>
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4">
              <ListSkeleton rows={6} columns={5} />
            </div>
          ) : rows.length === 0 ? (
            <div className="p-4">
              <EmptyState title={t("fees.noInvoices")} description={t("fees.noInvoicesBody")} />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={toggleAll}
                      aria-label={t("common.selectAll")}
                    />
                  </TableHead>
                  <TableHead>{t("fees.invoiceNumber")}</TableHead>
                  <TableHead>{t("fees.student")}</TableHead>
                  <TableHead>{t("fees.status")}</TableHead>
                  <TableHead>{t("fees.total")}</TableHead>
                  <TableHead>{t("fees.paid")}</TableHead>
                  <TableHead>{t("fees.outstanding")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r: any) => {
                  const outstanding = Number(r.total_amount ?? 0) - Number(r.paid_amount ?? 0);
                  return (
                    <TableRow key={r.id}>
                      <TableCell>
                        <Checkbox
                          checked={selected.includes(r.id)}
                          onCheckedChange={() => toggleRow(r.id)}
                          aria-label={r.invoice_number}
                        />
                      </TableCell>
                      <TableCell className="font-medium">{r.invoice_number}</TableCell>
                      <TableCell>{r.students?.student_number ?? "—"}</TableCell>
                      <TableCell>
                        <Badge variant={invoiceStatusVariant(r.status)}>
                          {t(`fees.statuses.${r.status}`)}
                        </Badge>
                      </TableCell>
                      <TableCell>{money(r.total_amount, r.currency)}</TableCell>
                      <TableCell>{money(r.paid_amount, r.currency)}</TableCell>
                      <TableCell>{money(outstanding, r.currency)}</TableCell>
                      <TableCell className="text-end">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <PdfPreviewButton
                            title={`${t("fees.invoice")} ${r.invoice_number}`}
                            fetchPdf={() => invoicePdfDocument({ data: { invoiceId: r.id } })}
                          />
                          <Button variant="outline" size="sm" onClick={() => setOpenInvoice(r.id)}>
                            {t("common.view")}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          <Pagination
            meta={paginationMeta(page, limit, data?.total ?? 0)}
            onPageChange={setPage}
            onLimitChange={setLimit}
            isFetching={isFetching}
          />
        </CardContent>
      </Card>

      {openInvoice ? (
        <InvoiceDetailDialog invoiceId={openInvoice} onClose={() => setOpenInvoice(null)} />
      ) : null}
    </div>
  );
}

/* --------------------------- Invoice detail --------------------------- */

function InvoiceDetailDialog({ invoiceId, onClose }: { invoiceId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const money = useMoney();
  const formatDate = useFormatDate();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["invoice", invoiceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select(
          "id, invoice_number, status, currency, subtotal_amount, discount_amount, total_amount, paid_amount, issued_at, due_at, notes, students(student_number), invoice_lines(id, description, quantity, unit_amount, line_total)",
        )
        .eq("id", invoiceId)
        .maybeSingle();
      if (error) throw error;
      const { data: payments } = await supabase
        .from("payment_records")
        // receipts are generated automatically when a payment is confirmed
        .select(
          "id, amount, currency, payment_method, payment_date, status, receipts(id, receipt_number, balance_after)",
        )
        .eq("invoice_id", invoiceId)
        .order("payment_date", { ascending: false });

      return { invoice: data, payments: payments ?? [] };
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["invoice", invoiceId] });
    qc.invalidateQueries({ queryKey: ["invoices"] });
  };

  const issue = useMutation({
    mutationFn: () => issueInvoice({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success(t("fees.issued"));
      invalidate();
    },
    onError: (e: Error) => toast.error(t(`errors.${e.message}`, { defaultValue: e.message })),
  });

  const cancel = useMutation({
    mutationFn: () => cancelInvoice({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success(t("fees.cancelled"));
      invalidate();
    },
    onError: (e: Error) => toast.error(t(`errors.${e.message}`, { defaultValue: e.message })),
  });

  const invoice: any = data?.invoice;
  const outstanding = invoice
    ? Number(invoice.total_amount ?? 0) - Number(invoice.paid_amount ?? 0)
    : 0;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {t("fees.invoice")} {invoice?.invoice_number ?? ""}
          </DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <ListSkeleton rows={4} columns={3} />
        ) : !invoice ? (
          <EmptyState title={t("errors.notFoundTitle")} description="" />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <PdfDownloadButton
                fetchPdf={() => invoicePdfDocument({ data: { invoiceId: invoice.id } })}
              />
              <PdfPreviewButton
                title={`${t("fees.invoice")} ${invoice.invoice_number}`}
                fetchPdf={() => invoicePdfDocument({ data: { invoiceId: invoice.id } })}
              />
              <EmailDocumentButton kind="invoice" id={invoice.id} label={t("fees.emailInvoice")} />
              <Badge variant={invoiceStatusVariant(invoice.status)}>
                {t(`fees.statuses.${invoice.status}`)}
              </Badge>
              <span className="text-muted-foreground">
                {t("fees.student")}: {invoice.students?.student_number ?? "—"}
              </span>
              {invoice.due_at ? (
                <span className="text-muted-foreground">
                  {t("fees.dueAt")}: {formatDate(invoice.due_at)}
                </span>
              ) : null}
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("fees.description")}</TableHead>
                  <TableHead>{t("fees.quantity")}</TableHead>
                  <TableHead>{t("fees.unitAmount")}</TableHead>
                  <TableHead>{t("fees.lineTotal")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(invoice.invoice_lines ?? []).map((l: any) => (
                  <TableRow key={l.id}>
                    <TableCell>{l.description}</TableCell>
                    <TableCell>{Number(l.quantity)}</TableCell>
                    <TableCell>{money(l.unit_amount, invoice.currency)}</TableCell>
                    <TableCell>{money(l.line_total, invoice.currency)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <div className="grid grid-cols-2 gap-2 rounded-md border border-border p-3 text-sm sm:grid-cols-4">
              <Figure
                label={t("fees.subtotal")}
                value={money(invoice.subtotal_amount, invoice.currency)}
              />
              <Figure
                label={t("fees.discount")}
                value={money(invoice.discount_amount, invoice.currency)}
              />
              <Figure label={t("fees.paid")} value={money(invoice.paid_amount, invoice.currency)} />
              <Figure label={t("fees.outstanding")} value={money(outstanding, invoice.currency)} />
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold">{t("fees.payments")}</h3>
              {(data?.payments ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("fees.noPayments")}</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {(data?.payments ?? []).map((p: any) => (
                    <li
                      key={p.id}
                      className="flex justify-between rounded border border-border px-3 py-2"
                    >
                      <span>
                        {t(`fees.methods.${p.payment_method}`, { defaultValue: p.payment_method })}
                        {" · "}
                        {formatDate(p.payment_date)}
                        {p.receipts?.[0]?.receipt_number ? (
                          <span className="ms-2 text-xs text-muted-foreground">
                            {p.receipts[0].receipt_number}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex flex-wrap items-center justify-end gap-2">
                        <span className="tabular-nums">{money(p.amount, p.currency)}</span>
                        {p.receipts?.[0]?.id ? (
                          <PdfPreviewButton
                            label={t("documents.preview")}
                            title={p.receipts[0].receipt_number}
                            fetchPdf={() =>
                              receiptPdfDocument({ data: { receiptId: p.receipts[0].id } })
                            }
                          />
                        ) : null}
                        {p.receipts?.[0]?.id ? (
                          <EmailDocumentButton
                            kind="receipt"
                            id={p.receipts[0].id}
                            label={t("fees.emailReceipt")}
                          />
                        ) : null}
                        {p.receipts?.[0]?.id ? (
                          <PdfDownloadButton
                            label={t("fees.downloadReceipt")}
                            fetchPdf={() =>
                              receiptPdfDocument({ data: { receiptId: p.receipts[0].id } })
                            }
                          />
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="flex-wrap gap-2">
          {invoice?.status === "draft" ? (
            <Button onClick={() => issue.mutate()} disabled={issue.isPending}>
              {t("fees.issue")}
            </Button>
          ) : null}
          {invoice && invoice.status !== "cancelled" && invoice.status !== "paid" ? (
            <>
              {invoice.status !== "draft" ? (
                <RecordPaymentDialog
                  invoiceId={invoiceId}
                  outstanding={outstanding}
                  currency={invoice.currency}
                  onDone={invalidate}
                />
              ) : null}
              <Button
                variant="destructive"
                onClick={() => {
                  if (confirm(`${t("fees.cancel")} (${invoice.invoice_number})?`)) {
                    cancel.mutate();
                  }
                }}
                disabled={cancel.isPending}
              >
                {t("fees.cancel")}
              </Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}

/* --------------------------- Record payment --------------------------- */

function RecordPaymentDialog({
  invoiceId,
  outstanding,
  currency,
  onDone,
}: {
  invoiceId: string;
  outstanding: number;
  currency: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(outstanding));
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reference, setReference] = useState("");

  // Default to the full outstanding balance every time the dialog opens —
  // the invoice may change between openings, so a stale amount is wrong.
  useEffect(() => {
    if (open) {
      setAmount(String(outstanding));
      setMethod("cash");
      setReference("");
    }
  }, [open, outstanding]);

  const save = useMutation({
    mutationFn: async () => {
      const result: any = await recordPayment({
        data: {
          invoiceId,
          amount: Number(amount),
          paymentMethod: method,
          reference: reference || null,
        },
      });
      if (!result?.ok) throw new Error(result?.reason ?? "internal_error");
      return result;
    },
    onSuccess: () => {
      toast.success(t("fees.paymentRecorded"));
      setOpen(false);
      onDone();
    },
    onError: (e: Error) => toast.error(t(`fees.errors.${e.message}`, { defaultValue: e.message })),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">{t("fees.recordPayment")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("fees.recordPayment")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {t("fees.outstanding")}: {money(outstanding, currency)}
          </p>
          <div>
            <Label>{t("fees.amount")}</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div>
            <Label>{t("fees.method")}</Label>
            <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {t(`fees.methods.${m}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{t("fees.reference")}</Label>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button
            onClick={() => save.mutate()}
            disabled={save.isPending || !(Number(amount) > 0) || Number(amount) > outstanding}
          >
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------- New invoice ---------------------------- */

type DraftLine = { description: string; quantity: string; unitAmount: string; feeItemId?: string };

function NewInvoiceDialog() {
  const { t } = useTranslation();
  const pick = useLocaleName();
  const qc = useQueryClient();
  const { data: feeItems = [] } = useFeeItems();

  const [open, setOpen] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentId, setStudentId] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([
    { description: "", quantity: "1", unitAmount: "0" },
  ]);

  const { data: students = [] } = useQuery({
    queryKey: ["fees-students", studentSearch],
    enabled: open,
    queryFn: async () => {
      let q = supabase
        .from("students")
        .select("id, student_number")
        .order("student_number")
        .limit(20);
      if (studentSearch) q = q.ilike("student_number", `%${studentSearch}%`);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const total = useMemo(
    () =>
      lines.reduce((sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitAmount) || 0), 0),
    [lines],
  );

  const save = useMutation({
    mutationFn: () =>
      createInvoice({
        data: {
          studentId,
          dueAt: dueAt || null,
          notes: notes || null,
          currency: "SYP",
          discountAmount: 0,
          lines: lines
            .filter((l) => l.description.trim())
            .map((l) => ({
              feeItemId: l.feeItemId ?? null,
              description: l.description.trim(),
              quantity: Number(l.quantity) || 1,
              unitAmount: Number(l.unitAmount) || 0,
            })),
        },
      }),
    onSuccess: () => {
      toast.success(t("fees.invoiceCreated"));
      setOpen(false);
      setLines([{ description: "", quantity: "1", unitAmount: "0" }]);
      setStudentId("");
      qc.invalidateQueries({ queryKey: ["invoices"] });
    },
    onError: (e: Error) => toast.error(t(`errors.${e.message}`, { defaultValue: e.message })),
  });

  const applyFeeItem = (index: number, feeItemId: string) => {
    const item: any = feeItems.find((f: any) => f.id === feeItemId);
    setLines((prev) =>
      prev.map((l, i) =>
        i === index
          ? {
              ...l,
              feeItemId,
              description: item ? pick(item) : l.description,
              unitAmount: item ? String(item.default_amount) : l.unitAmount,
            }
          : l,
      ),
    );
  };

  const canSave = !!studentId && lines.some((l) => l.description.trim()) && !save.isPending;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="me-2 h-4 w-4" />
          {t("fees.newInvoice")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("fees.newInvoice")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>{t("fees.studentSearch")}</Label>
              <Input value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} />
              <Select value={studentId} onValueChange={setStudentId}>
                <SelectTrigger className="mt-2">
                  <SelectValue placeholder={t("fees.selectStudent")} />
                </SelectTrigger>
                <SelectContent>
                  {students.map((s: any) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.student_number}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>{t("fees.dueAt")}</Label>
              <Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t("fees.lines")}</Label>
            {lines.map((l, i) => (
              <div
                key={i}
                className="grid gap-2 rounded-md border border-border p-2 sm:grid-cols-12"
              >
                <div className="sm:col-span-4">
                  <Select value={l.feeItemId ?? ""} onValueChange={(v) => applyFeeItem(i, v)}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("fees.feeItem")} />
                    </SelectTrigger>
                    <SelectContent>
                      {feeItems.map((f: any) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.code} — {pick(f)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Input
                  className="sm:col-span-4"
                  placeholder={t("fees.description")}
                  value={l.description}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((x, xi) => (xi === i ? { ...x, description: e.target.value } : x)),
                    )
                  }
                />
                <Input
                  className="sm:col-span-1"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={l.quantity}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((x, xi) => (xi === i ? { ...x, quantity: e.target.value } : x)),
                    )
                  }
                />
                <Input
                  className="sm:col-span-2"
                  type="number"
                  min="0"
                  step="0.01"
                  value={l.unitAmount}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((x, xi) => (xi === i ? { ...x, unitAmount: e.target.value } : x)),
                    )
                  }
                />
                <Button
                  className="sm:col-span-1"
                  variant="ghost"
                  size="icon"
                  aria-label={t("common.delete")}
                  onClick={() => setLines((prev) => prev.filter((_, xi) => xi !== i))}
                  disabled={lines.length === 1}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setLines((prev) => [...prev, { description: "", quantity: "1", unitAmount: "0" }])
              }
            >
              <Plus className="me-2 h-4 w-4" />
              {t("fees.addLine")}
            </Button>
          </div>

          <div>
            <Label>{t("fees.notes")}</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>

          <p className="text-sm text-muted-foreground">
            {t("fees.total")}:{" "}
            <span className="font-semibold tabular-nums">{total.toFixed(2)}</span>
          </p>
        </div>

        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={!canSave}>
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------- Payment reconciliation ------------------------- */

/**
 * Fallback poller for abandoned checkouts. It shares the advisory lock with the
 * gateway webhook, so a callback arriving mid-sweep still settles exactly once.
 */
function ReconcileButton() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const run = useMutation({
    mutationFn: () => reconcilePayments({}) as Promise<any>,
    onSuccess: () => {
      toast.success(t("pay.reconciled"));
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
    },
    onError: () => toast.error(t("common.error")),
  });
  return (
    <Button variant="outline" onClick={() => run.mutate()} disabled={run.isPending}>
      {t("pay.reconcile")}
    </Button>
  );
}

/* ---------------------------- Fee catalogue ---------------------------- */

function FeeCatalogueDialog() {
  const { t } = useTranslation();
  const pick = useLocaleName();
  const money = useMoney();
  const formatDate = useFormatDate();
  const { data: items = [], isLoading } = useFeeItems();

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">{t("fees.catalogue")}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("fees.catalogue")}</DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <ListSkeleton rows={4} columns={3} />
        ) : items.length === 0 ? (
          <EmptyState title={t("fees.noFeeItems")} description={t("fees.noFeeItemsBody")} />
        ) : (
          <ul className="space-y-1 text-sm">
            {items.map((f: any) => (
              <li
                key={f.id}
                className="flex justify-between rounded border border-border px-3 py-2"
              >
                <span>
                  <span className="font-medium">{f.code}</span> — {pick(f)}
                </span>
                <span className="tabular-nums">{money(f.default_amount, f.currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Student view ------------------------------ */

export function MyFeesView({ studentId: forced }: { studentId?: string } = {}) {
  const { t } = useTranslation();
  const money = useMoney();
  const formatDate = useFormatDate();
  const { data: ownId } = useStudentId();
  const studentId = forced ?? ownId ?? "";

  const [myStatus, setMyStatus] = useState("all");
  const [myFrom, setMyFrom] = useState("");
  const [myTo, setMyTo] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["student-fees", studentId],
    enabled: !!studentId,
    queryFn: () => getStudentFees({ data: { studentId } }) as Promise<any>,
  });

  const balance = data?.balance ?? { billed: 0, paid: 0, outstanding: 0, currency: "SYP" };
  const allPayments: any[] = data?.payments ?? [];
  const visible: any[] = (data?.invoices ?? []).filter(
    (i: any) => i.status !== "draft" && i.status !== "cancelled",
  );
  // Filters run client-side: a student's invoice list is small enough to hold whole.
  const invoices: any[] = visible.filter((i: any) => {
    if (myStatus !== "all" && i.status !== myStatus) return false;
    const issued = i.issued_at ? i.issued_at.slice(0, 10) : "";
    if (myFrom && (!issued || issued < myFrom)) return false;
    if (myTo && (!issued || issued > myTo)) return false;
    return true;
  });

  const exportMyCsv = () =>
    downloadCsv(
      feesCsv(
        invoices.map((i: any) =>
          invoiceCsvRow({
            ...i,
            payment_records: allPayments.filter((p: any) => p.invoice_id === i.id),
          }),
        ),
      ),
      `my-fees-${new Date().toISOString().slice(0, 10)}.csv`,
    );

  if (!studentId && !isLoading) return <NoStudentRecordState />;
  if (isLoading) return <ListSkeleton rows={4} columns={4} />;

  return (
    <div className="mt-4 space-y-4">
      <MyScholarships />

      <div className="grid gap-4 sm:grid-cols-3">
        <BalanceCard label={t("fees.billed")} value={money(balance.billed, balance.currency)} />
        <BalanceCard label={t("fees.paid")} value={money(balance.paid, balance.currency)} />
        <BalanceCard
          label={t("fees.outstanding")}
          value={money(balance.outstanding, balance.currency)}
          highlight={balance.outstanding > 0}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Label>{t("fees.status")}</Label>
          <Select value={myStatus} onValueChange={setMyStatus}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("common.all")}</SelectItem>
              {STATUSES.filter((s) => s !== "draft" && s !== "cancelled").map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`fees.statuses.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Label>{t("fees.issuedFrom")}</Label>
          <Input type="date" value={myFrom} onChange={(e) => setMyFrom(e.target.value)} />
        </div>
        <div className="w-40">
          <Label>{t("fees.issuedTo")}</Label>
          <Input type="date" value={myTo} onChange={(e) => setMyTo(e.target.value)} />
        </div>
        <div className="ms-auto flex flex-wrap gap-2">
          <BulkPdfDownloadButton
            items={[
              ...invoices.map((i: any) => ({ kind: "invoice" as const, id: i.id })),
              ...invoices.flatMap((i: any) =>
                allPayments
                  .filter((p: any) => p.invoice_id === i.id && p.status === "confirmed")
                  .flatMap((p: any) =>
                    (Array.isArray(p.receipts) ? p.receipts : p.receipts ? [p.receipts] : []).map(
                      (r: any) => ({ kind: "receipt" as const, id: r.id }),
                    ),
                  ),
              ),
            ]}
          />
          <Button variant="outline" onClick={exportMyCsv} disabled={invoices.length === 0}>
            <FileSpreadsheet className="me-2 h-4 w-4" />
            {t("fees.exportCsv")}
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("fees.myInvoices")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {invoices.length === 0 ? (
            <div className="p-4">
              <EmptyState title={t("fees.noInvoices")} description="" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("fees.invoiceNumber")}</TableHead>
                  <TableHead>{t("fees.status")}</TableHead>
                  <TableHead>{t("fees.dueAt")}</TableHead>
                  <TableHead>{t("fees.total")}</TableHead>
                  <TableHead>{t("fees.outstanding")}</TableHead>
                  <TableHead className="text-end">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((i) => {
                  const due = Number(i.total_amount ?? 0) - Number(i.paid_amount ?? 0);
                  return (
                    <TableRow key={i.id}>
                      <TableCell className="font-medium">{i.invoice_number}</TableCell>
                      <TableCell>
                        <Badge variant={invoiceStatusVariant(i.status)}>
                          {t(`fees.statuses.${i.status}`)}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDate(i.due_at)}</TableCell>
                      <TableCell>{money(i.total_amount, i.currency)}</TableCell>
                      <TableCell>{money(due, i.currency)}</TableCell>
                      <TableCell className="text-end">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {due > 0 && onlinePaymentsEnabled ? (
                            <PayInvoiceDialog
                              invoiceId={i.id}
                              outstanding={Number(due.toFixed(2))}
                              currency={i.currency}
                            />
                          ) : null}
                          {due > 0 ? (
                            <DeclareOnsiteDialog
                              invoiceId={i.id}
                              outstanding={Number(due.toFixed(2))}
                              currency={i.currency}
                            />
                          ) : null}
                          <PdfPreviewButton
                            title={`${t("fees.invoice")} ${i.invoice_number}`}
                            fetchPdf={() => invoicePdfDocument({ data: { invoiceId: i.id } })}
                          />
                          <PdfDownloadButton
                            label={t("fees.downloadInvoice")}
                            fetchPdf={() => invoicePdfDocument({ data: { invoiceId: i.id } })}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {invoices.length > 0 && onlinePaymentsEnabled ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("pay.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <PaymentReturnNotice />
            {invoices.map((i) => (
              <PaymentAttempts key={i.id} invoiceId={i.id} />
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("fees.payments")}</CardTitle>
        </CardHeader>
        <CardContent>
          {(data?.payments ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("fees.noPayments")}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {(data?.payments ?? []).map((p: any) => (
                <li
                  key={p.id}
                  className="flex justify-between rounded border border-border px-3 py-2"
                >
                  <span>
                    {t(`fees.methods.${p.payment_method}`, { defaultValue: p.payment_method })}
                    {" · "}
                    {formatDate(p.payment_date)}
                    <PaymentStatusNote payment={p} />
                    {p.receipts?.[0]?.receipt_number ? (
                      <span className="ms-2 text-xs text-muted-foreground">
                        {t("fees.receiptNumber", { number: p.receipts[0].receipt_number })}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums">{money(p.amount, p.currency)}</span>
                    {p.status === "pending" ? <WithdrawClaimButton paymentId={p.id} /> : null}
                    {p.receipts?.[0]?.id ? (
                      <PdfPreviewButton
                        label={t("documents.preview")}
                        title={p.receipts[0].receipt_number}
                        fetchPdf={() =>
                          receiptPdfDocument({ data: { receiptId: p.receipts[0].id } })
                        }
                      />
                    ) : null}
                    {p.receipts?.[0]?.id ? (
                      <PdfDownloadButton
                        label={t("fees.downloadReceipt")}
                        fetchPdf={() =>
                          receiptPdfDocument({ data: { receiptId: p.receipts[0].id } })
                        }
                      />
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function BalanceCard({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-6">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p
          className={`mt-2 text-2xl font-bold tabular-nums ${
            highlight ? "text-destructive" : "text-foreground"
          }`}
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
