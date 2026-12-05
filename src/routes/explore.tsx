import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  GraduationCap,
  Info,
  Scale,
  XCircle,
} from "lucide-react";
import { PublicHero, PublicShell } from "@/components/public/PublicShell";
import { RouteError, RouteNotFound } from "@/components/common/RouteError";
import { EmptyState } from "@/components/common/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CAMPUSES,
  EXPLORER_BRANCHES,
  EXPLORER_CERTIFICATE_TYPES,
  STUDY_MODES,
  type CampusFilter,
  type EligibilityStatus,
  type ExplorerBranch,
  type ExplorerCertificateType,
  type ExplorerQuery,
  type StudyModeFilter,
} from "@/lib/program-explorer.schemas";
import {
  DEFAULT_EXPLORER_RULES,
  evaluateCatalog,
  type EvaluatedProgram,
} from "@/lib/program-explorer";

type SortMode = "match" | "cost_asc" | "cost_desc";

export const Route = createFileRoute("/explore")({
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: ProgramExplorerPage,
  head: () => ({
    meta: [
      { title: "Program Explorer — Passion International University" },
      {
        name: "description",
        content:
          "Explore PIU academic programs, verify admission eligibility by certificate and GPA, compare majors, and estimate tuition fees without creating an account.",
      },
      { property: "og:title", content: "Program Explorer — Passion International University" },
      {
        property: "og:description",
        content:
          "Zero-PII admission eligibility checker, program comparison, and tuition estimator.",
      },
      { property: "og:type", content: "website" },
    ],
  }),
});

function formatMoney(amount: number, currency: string) {
  return `${currency} ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function StatusPill({ status, label }: { status: EligibilityStatus; label: string }) {
  switch (status) {
    case "eligible":
      return (
        <Badge variant="default" className="gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{label}</span>
        </Badge>
      );
    case "conditional":
      return (
        <Badge variant="secondary" className="gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{label}</span>
        </Badge>
      );
    case "needs_review":
      return (
        <Badge variant="outline" className="gap-1.5">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{label}</span>
        </Badge>
      );
    case "ineligible":
      return (
        <Badge variant="destructive" className="gap-1.5">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{label}</span>
        </Badge>
      );
  }
}

function ProgramExplorerPage() {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language.startsWith("ar");

  const [query, setQuery] = useState<ExplorerQuery>({
    certificateType: "general_secondary",
    branch: "scientific",
    graduationYear: 2026,
    gpa: 82,
    isForeignCertificate: false,
    campus: "all",
    studyMode: "all",
    eligibleOnly: false,
    discountPercent: 0,
  });
  const [sortBy, setSortBy] = useState<SortMode>("match");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const results = useMemo(
    () => evaluateCatalog(DEFAULT_EXPLORER_RULES, query, sortBy),
    [query, sortBy],
  );

  const comparedItems = useMemo(
    () => results.filter((r) => compareIds.includes(r.rule.id)),
    [results, compareIds],
  );

  function toggleCompare(ruleId: string) {
    setCompareIds((prev) =>
      prev.includes(ruleId) ? prev.filter((id) => id !== ruleId) : [...prev, ruleId].slice(0, 4),
    );
  }

  function renderReason(item: EvaluatedProgram) {
    const first = item.reasons[0];
    if (!first) return null;
    if (first.code === "entrance_exam_required") {
      return t("explorer.reasons.entrance_exam_required", {
        exam: isAr ? first.params?.examAr : first.params?.examEn,
      });
    }
    return t(`explorer.reasons.${first.code}`, first.params ?? {});
  }

  return (
    <PublicShell>
      <PublicHero
        eyebrow={t("explorer.kicker")}
        title={t("explorer.title")}
        subtitle={t("explorer.subtitle")}
      />

      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Indicative disclaimer banner */}
        <div
          role="status"
          className="mb-6 flex items-start gap-3 rounded-lg border border-border bg-muted/50 p-4 text-sm text-foreground"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p>{t("explorer.disclaimer")}</p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Zero-PII Certificate Filter Sidebar */}
          <aside className="lg:col-span-4 xl:col-span-3">
            <Card className="lg:sticky lg:top-20">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>{t("explorer.formTitle")}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="exp-cert">{t("explorer.certificateType")}</Label>
                  <Select
                    value={query.certificateType}
                    onValueChange={(v) =>
                      setQuery((q) => ({ ...q, certificateType: v as ExplorerCertificateType }))
                    }
                  >
                    <SelectTrigger id="exp-cert">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPLORER_CERTIFICATE_TYPES.map((code) => (
                        <SelectItem key={code} value={code}>
                          {t(`explorer.certTypes.${code}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="exp-branch">{t("explorer.branch")}</Label>
                  <Select
                    value={query.branch}
                    onValueChange={(v) => setQuery((q) => ({ ...q, branch: v as ExplorerBranch }))}
                  >
                    <SelectTrigger id="exp-branch">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPLORER_BRANCHES.map((b) => (
                        <SelectItem key={b} value={b}>
                          {t(`explorer.branches.${b}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="exp-year">{t("explorer.graduationYear")}</Label>
                    <Input
                      id="exp-year"
                      type="number"
                      min={1980}
                      max={2035}
                      value={query.graduationYear}
                      onChange={(e) =>
                        setQuery((q) => ({
                          ...q,
                          graduationYear: Number(e.target.value) || 2026,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="exp-gpa">{t("explorer.gpa")}</Label>
                    <Input
                      id="exp-gpa"
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={query.gpa}
                      onChange={(e) =>
                        setQuery((q) => ({
                          ...q,
                          gpa: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="exp-campus">{t("explorer.campus")}</Label>
                  <Select
                    value={query.campus}
                    onValueChange={(v) => setQuery((q) => ({ ...q, campus: v as CampusFilter }))}
                  >
                    <SelectTrigger id="exp-campus">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CAMPUSES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {t(`explorer.campuses.${c}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="exp-mode">{t("explorer.studyMode")}</Label>
                  <Select
                    value={query.studyMode}
                    onValueChange={(v) =>
                      setQuery((q) => ({ ...q, studyMode: v as StudyModeFilter }))
                    }
                  >
                    <SelectTrigger id="exp-mode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STUDY_MODES.map((m) => (
                        <SelectItem key={m} value={m}>
                          {t(`explorer.modes.${m}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="exp-discount">{t("explorer.discount")}</Label>
                  <Input
                    id="exp-discount"
                    type="number"
                    min={0}
                    max={100}
                    step={5}
                    value={query.discountPercent}
                    onChange={(e) =>
                      setQuery((q) => ({
                        ...q,
                        discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                      }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <Label htmlFor="exp-foreign" className="text-xs font-normal">
                    {t("explorer.foreignCertificate")}
                  </Label>
                  <Switch
                    id="exp-foreign"
                    checked={query.isForeignCertificate}
                    onCheckedChange={(checked) =>
                      setQuery((q) => ({ ...q, isForeignCertificate: checked }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="exp-eligible-only" className="text-xs font-normal">
                    {t("explorer.eligibleOnly")}
                  </Label>
                  <Switch
                    id="exp-eligible-only"
                    checked={query.eligibleOnly}
                    onCheckedChange={(checked) =>
                      setQuery((q) => ({ ...q, eligibleOnly: checked }))
                    }
                  />
                </div>
              </CardContent>
            </Card>
          </aside>

          {/* Results Workspace */}
          <div className="space-y-4 lg:col-span-8 xl:col-span-9">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-foreground">
                  {t("explorer.resultsTitle")}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t("explorer.resultsCount", { count: results.length })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortMode)}>
                  <SelectTrigger className="w-44" aria-label={t("explorer.sortLabel")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="match">{t("explorer.sortMatch")}</SelectItem>
                    <SelectItem value="cost_asc">{t("explorer.sortCostAsc")}</SelectItem>
                    <SelectItem value="cost_desc">{t("explorer.sortCostDesc")}</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  disabled={comparedItems.length < 2}
                  onClick={() => setCompareOpen(true)}
                >
                  <Scale className="h-4 w-4" aria-hidden="true" />
                  <span>{t("explorer.compareBtn", { count: comparedItems.length })}</span>
                </Button>
              </div>
            </div>

            {results.length === 0 ? (
              <EmptyState title={t("explorer.emptyTitle")} description={t("explorer.emptyBody")} />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {results.map((item) => {
                  const reasonText = renderReason(item);
                  const checked = compareIds.includes(item.rule.id);
                  return (
                    <Card key={item.rule.id} className="flex flex-col justify-between">
                      <CardHeader className="space-y-2 pb-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                              <GraduationCap className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div>
                              <CardTitle className="text-base leading-snug">
                                {isAr ? item.rule.nameAr : item.rule.nameEn}
                              </CardTitle>
                              <p className="text-xs text-muted-foreground">
                                {isAr ? item.rule.facultyAr : item.rule.facultyEn}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div>
                          <StatusPill
                            status={item.status}
                            label={t(`explorer.status.${item.status}`)}
                          />
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-3 text-sm">
                        {reasonText ? (
                          <div
                            className={
                              item.status === "ineligible"
                                ? "rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive"
                                : "rounded-md border border-border bg-muted/60 p-2.5 text-xs text-foreground"
                            }
                          >
                            {reasonText}
                          </div>
                        ) : null}

                        <dl className="space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <dt className="text-muted-foreground">{t("explorer.minGpa")}</dt>
                            <dd className="font-medium">{item.rule.minGpa}%</dd>
                          </div>
                          <div className="flex items-center justify-between">
                            <dt className="text-muted-foreground">{t("explorer.creditHours")}</dt>
                            <dd className="font-medium">{item.rule.creditHours}</dd>
                          </div>
                          <div className="flex items-center justify-between">
                            <dt className="flex items-center gap-1 text-muted-foreground">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              <span>{t("explorer.duration")}</span>
                            </dt>
                            <dd className="font-medium">
                              {t("explorer.years", { count: item.rule.durationYears })}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between">
                            <dt className="text-muted-foreground">{t("explorer.feePerCredit")}</dt>
                            <dd className="font-medium">
                              {formatMoney(item.rule.feePerCredit, item.rule.currency)}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between border-t border-border pt-1.5 text-sm">
                            <dt className="font-medium text-foreground">
                              {t("explorer.estTotal")}
                            </dt>
                            <dd className="font-semibold text-primary">
                              {formatMoney(item.tuition.netTotal, item.tuition.currency)}
                            </dd>
                          </div>
                        </dl>
                      </CardContent>

                      <CardFooter className="flex items-center justify-between gap-2 border-t border-border pt-3">
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleCompare(item.rule.id)}
                          />
                          <span>{t("explorer.compare")}</span>
                        </label>
                        <Button
                          asChild
                          size="sm"
                          variant={item.status === "ineligible" ? "outline" : "default"}
                        >
                          <Link to="/apply" search={{ level: item.rule.applyLevel }}>
                            <span>{t("explorer.applyNow")}</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>
            )}

            <p className="pt-2 text-xs text-muted-foreground">{t("explorer.pricingNote")}</p>
          </div>
        </div>
      </section>

      {/* Side-by-Side Comparison Modal */}
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("explorer.compareTitle")}</DialogTitle>
          </DialogHeader>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("explorer.resultsTitle")}</TableHead>
                  {comparedItems.map((item) => (
                    <TableHead key={item.rule.id}>
                      {isAr ? item.rule.nameAr : item.rule.nameEn}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-medium">{t("explorer.minGpa")}</TableCell>
                  {comparedItems.map((item) => (
                    <TableCell key={item.rule.id}>{item.rule.minGpa}%</TableCell>
                  ))}
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">{t("explorer.creditHours")}</TableCell>
                  {comparedItems.map((item) => (
                    <TableCell key={item.rule.id}>{item.rule.creditHours}</TableCell>
                  ))}
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">{t("explorer.duration")}</TableCell>
                  {comparedItems.map((item) => (
                    <TableCell key={item.rule.id}>
                      {t("explorer.years", { count: item.rule.durationYears })}
                    </TableCell>
                  ))}
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">{t("explorer.feePerCredit")}</TableCell>
                  {comparedItems.map((item) => (
                    <TableCell key={item.rule.id}>
                      {formatMoney(item.rule.feePerCredit, item.rule.currency)}
                    </TableCell>
                  ))}
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">{t("explorer.estTotal")}</TableCell>
                  {comparedItems.map((item) => (
                    <TableCell key={item.rule.id} className="font-semibold text-primary">
                      {formatMoney(item.tuition.netTotal, item.tuition.currency)}
                    </TableCell>
                  ))}
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setCompareIds([]);
                setCompareOpen(false);
              }}
            >
              {t("explorer.clearCompare")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PublicShell>
  );
}
