import { ListSkeleton } from "@/components/common/DataState";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { startExamAttempt } from "@/lib/mfa.functions";
import {
  openExamAttempt,
  logExamViolation,
  submitExamAttempt,
  voidExamAttempt,
  clearExamFlags,
} from "@/lib/exams.functions";
import { releaseAssessmentGrades } from "@/lib/grading.functions";
import { useProctor } from "@/hooks/useProctor";
import type { ViolationKind } from "@/lib/exam-integrity";
import { MfaChallenge } from "@/components/auth/MfaChallenge";
import {
  Plus,
  Trash2,
  ClipboardList,
  ShieldCheck,
  Timer,
  AlertTriangle,
  Layers,
} from "lucide-react";
import { useLocaleName } from "@/lib/sis";
import { useAccessibleCourses, useStudentId } from "@/lib/lms";
import {
  CourseGateMessage,
  CourseSelect,
  useAutoSelectSingleCourse,
} from "@/components/common/CourseGate";
import { usePagination, paginationMeta } from "@/hooks/usePagination";
import { Pagination } from "@/components/common/Pagination";

import { RouteError, RouteNotFound } from "@/components/common/RouteError";

export const Route = createFileRoute("/_authenticated/exams")({
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: ExamsPage,
});

type QType = "mcq_single" | "mcq_multi" | "true_false" | "short_answer" | "essay";
type QDiff = "easy" | "medium" | "hard";
type Question = {
  id: string;
  course_id: string;
  type: QType;
  difficulty: QDiff;
  prompt: string;
  choices: string[] | null;
  correct_answer: unknown;
  points: number;
};
type Exam = {
  id: string;
  course_id: string;
  term_id: string;
  title_ar: string;
  title_en: string | null;
  duration_minutes: number;
  starts_at: string | null;
  ends_at: string | null;
  is_published: boolean;
  requires_mfa: boolean;
  require_fullscreen: boolean;
  enforce_lock: boolean;
  violation_threshold: number;
  shuffle_questions: boolean;
  grades_released: boolean;
};
type ExamSection = {
  id: string;
  exam_id: string;
  title_ar: string;
  position: number;
  draw_count: number | null;
  difficulty: QDiff | null;
  points_per_question: number | null;
  shuffle: boolean;
};
type Attempt = {
  id: string;
  exam_id: string;
  student_id: string;
  started_at: string;
  submitted_at: string | null;
  mfa_verified: boolean;
  answers: Record<string, unknown> | null;
  locked: boolean;
  locked_reason: string | null;
  voided: boolean;
};
type Term = { id: string; name_ar: string; name_en: string | null; is_active: boolean };

function ExamsPage() {
  const { t } = useTranslation();
  const { hasAnyRole, hasRole } = useAuth();
  const canManage = hasAnyRole(["teacher", "trainer", "staff", "super_admin"]);
  const isStudent = hasRole("student");
  const [courseId, setCourseId] = useState("");
  const { data: courses = [], isLoading: cLoading } = useAccessibleCourses();
  useAutoSelectSingleCourse(courses, courseId, setCourseId);

  if (cLoading)
    return (
      <div className="p-4">
        <ListSkeleton />
      </div>
    );

  return (
    <>
      <PageHeader
        title={t("nav.exams")}
        actions={<CourseSelect courses={courses} courseId={courseId} onChange={setCourseId} />}
      />
      {!courseId ? (
        <CourseGateMessage courses={courses} courseId={courseId} />
      ) : (
        <Tabs defaultValue={canManage ? "bank" : "exams"} className="mt-4">
          <TabsList>
            {canManage && <TabsTrigger value="bank">{t("exams.questionBank")}</TabsTrigger>}
            <TabsTrigger value="exams">
              {isStudent ? t("exams.myExams") : t("exams.exams")}
            </TabsTrigger>
          </TabsList>
          {canManage && (
            <TabsContent value="bank">
              <QuestionBankTab courseId={courseId} />
            </TabsContent>
          )}
          <TabsContent value="exams">
            <ExamsTab courseId={courseId} canManage={canManage} isStudent={isStudent} />
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}

/* ---------------- Question bank ---------------- */

function QuestionBankTab({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  const { page, limit, setPage, setLimit, from, to } = usePagination();

  const {
    data: bankPage,
    isLoading,
    isFetching,
  } = useQuery({
    queryKey: ["question-bank", courseId, page, limit],
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("question_bank")
        .select("*", { count: "exact" })
        .eq("course_id", courseId)
        .order("created_at", { ascending: false })
        .range(from, to);
      if (error) throw error;
      return { rows: data as Question[], total: count ?? 0 };
    },
  });
  const questions = bankPage?.rows ?? [];
  const bankMeta = paginationMeta(page, limit, bankPage?.total ?? 0);

  const create = useMutation({
    mutationFn: async (row: Omit<Question, "id">) => {
      const { error } = await db("question_bank").insert({
        ...row,
        correct_answer: row.correct_answer as never,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["question-bank", courseId] });
      qc.invalidateQueries({ queryKey: ["question-bank-picker", courseId] });
      setOpen(false);
      toast.success(t("common.save"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db("question_bank").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["question-bank", courseId] });
      qc.invalidateQueries({ queryKey: ["question-bank-picker", courseId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4 me-1" />
              {t("exams.addQuestion")}
            </Button>
          </DialogTrigger>
          <QuestionDialog
            courseId={courseId}
            onSubmit={(r) => create.mutate(r)}
            pending={create.isPending}
          />
        </Dialog>
      </div>
      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : questions.length === 0 ? (
        <EmptyState title={t("exams.noQuestions")} />
      ) : (
        <>
          {questions.map((q) => (
            <div key={q.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex flex-wrap gap-2 mb-2">
                    <Badge variant="secondary">{t(`questionType.${q.type}`)}</Badge>
                    <Badge variant="outline">{t(`difficulty.${q.difficulty}`)}</Badge>
                    <Badge>{q.points} pt</Badge>
                  </div>
                  <p className="whitespace-pre-wrap text-sm">{q.prompt}</p>
                  {q.choices && q.choices.length > 0 && (
                    <ol className="mt-2 list-decimal ps-5 text-xs text-muted-foreground">
                      {q.choices.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ol>
                  )}
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t("common.delete")}
                  disabled={del.isPending}
                  onClick={() => {
                    if (confirm(t("sis.confirmDelete"))) del.mutate(q.id);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
          <Pagination
            meta={bankMeta}
            onPageChange={setPage}
            onLimitChange={setLimit}
            isFetching={isFetching}
          />
        </>
      )}
    </div>
  );
}

function QuestionDialog({
  courseId,
  onSubmit,
  pending,
}: {
  courseId: string;
  onSubmit: (r: Omit<Question, "id">) => void;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const [type, setType] = useState<QType>("mcq_single");
  const [difficulty, setDifficulty] = useState<QDiff>("medium");
  const [prompt, setPrompt] = useState("");
  const [choicesText, setChoicesText] = useState("");
  const [correct, setCorrect] = useState("");
  const [points, setPoints] = useState("1");

  const needsChoices = type === "mcq_single" || type === "mcq_multi";

  const build = (): Omit<Question, "id"> => {
    const choices = needsChoices
      ? choicesText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
      : null;
    let correct_answer: unknown = null;
    if (type === "mcq_single") correct_answer = Number(correct.trim());
    else if (type === "mcq_multi")
      correct_answer = correct
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n));
    else if (type === "true_false") correct_answer = correct.trim().toLowerCase() === "true";
    else if (type === "short_answer") correct_answer = correct.trim();
    else correct_answer = null;
    return {
      course_id: courseId,
      type,
      difficulty,
      prompt,
      choices,
      correct_answer,
      points: Number(points),
    };
  };

  return (
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>{t("exams.addQuestion")}</DialogTitle>
      </DialogHeader>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{t("exams.type")}</Label>
            <Select value={type} onValueChange={(v) => setType(v as QType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(
                  ["mcq_single", "mcq_multi", "true_false", "short_answer", "essay"] as QType[]
                ).map((v) => (
                  <SelectItem key={v} value={v}>
                    {t(`questionType.${v}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{t("exams.difficulty")}</Label>
            <Select value={difficulty} onValueChange={(v) => setDifficulty(v as QDiff)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["easy", "medium", "hard"] as QDiff[]).map((v) => (
                  <SelectItem key={v} value={v}>
                    {t(`difficulty.${v}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div>
          <Label>{t("exams.prompt")}</Label>
          <Textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </div>
        {needsChoices && (
          <div>
            <Label>{t("exams.choices")}</Label>
            <Textarea
              rows={4}
              value={choicesText}
              onChange={(e) => setChoicesText(e.target.value)}
            />
          </div>
        )}
        {type !== "essay" && (
          <div>
            <Label>{t("exams.correctAnswer")}</Label>
            <Input value={correct} onChange={(e) => setCorrect(e.target.value)} />
            <p className="mt-1 text-xs text-muted-foreground">{t("exams.correctAnswerHint")}</p>
          </div>
        )}
        <div>
          <Label>{t("exams.points")}</Label>
          <Input type="number" min={1} value={points} onChange={(e) => setPoints(e.target.value)} />
        </div>
      </div>
      <DialogFooter>
        <Button disabled={pending || !prompt} onClick={() => onSubmit(build())}>
          {t("common.save")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/* ---------------- Exams tab ---------------- */

function ExamsTab({
  courseId,
  canManage,
  isStudent,
}: {
  courseId: string;
  canManage: boolean;
  isStudent: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { page, limit, setPage, setLimit, from, to } = usePagination();

  const {
    data: examPage,
    isLoading,
    isFetching,
  } = useQuery({
    queryKey: ["exams", courseId, page, limit],
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("exams")
        .select("*", { count: "exact" })
        .eq("course_id", courseId)
        .order("created_at", { ascending: false })
        .range(from, to);
      if (error) throw error;
      return { rows: data as Exam[], total: count ?? 0 };
    },
  });
  const exams = examPage?.rows ?? [];
  const examsMeta = paginationMeta(page, limit, examPage?.total ?? 0);

  const { data: terms = [] } = useQuery({
    queryKey: ["academic-terms"],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("academic_terms")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Term[];
    },
  });

  const create = useMutation({
    mutationFn: async (row: Omit<Exam, "id">) => {
      const { error } = await db("exams").insert(row);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exams", courseId] });
      setOpen(false);
      toast.success(t("common.save"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db("exams").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["exams", courseId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const togglePublish = useMutation({
    mutationFn: async (e: Exam) => {
      const { error } = await db("exams").update({ is_published: !e.is_published }).eq("id", e.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["exams", courseId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3">
      {canManage && (
        <div className="flex justify-end">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" disabled={terms.length === 0}>
                <Plus className="h-4 w-4 me-1" />
                {t("exams.addExam")}
              </Button>
            </DialogTrigger>
            <ExamDialog
              courseId={courseId}
              terms={terms}
              onSubmit={(r) => create.mutate(r)}
              pending={create.isPending}
            />
          </Dialog>
        </div>
      )}
      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : exams.length === 0 ? (
        <EmptyState title={t("exams.noExams")} />
      ) : (
        <>
          {exams.map((e) => (
            <ExamCard
              key={e.id}
              exam={e}
              canManage={canManage}
              isStudent={isStudent}
              onDelete={() => {
                if (confirm(t("sis.confirmDelete"))) del.mutate(e.id);
              }}
              onTogglePublish={() => togglePublish.mutate(e)}
            />
          ))}
          <Pagination
            meta={examsMeta}
            onPageChange={setPage}
            onLimitChange={setLimit}
            isFetching={isFetching}
          />
        </>
      )}
    </div>
  );
}

function ExamDialog({
  courseId,
  terms,
  onSubmit,
  pending,
}: {
  courseId: string;
  terms: Term[];
  onSubmit: (r: Omit<Exam, "id">) => void;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const pick = useLocaleName();
  const activeTerm = terms.find((x) => x.is_active) ?? terms[0];
  const [termId, setTermId] = useState(activeTerm?.id ?? "");
  const [titleAr, setTitleAr] = useState("");
  const [titleEn, setTitleEn] = useState("");
  const [duration, setDuration] = useState("60");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [requireFullscreen, setRequireFullscreen] = useState(true);
  const [enforceLock, setEnforceLock] = useState(true);
  const [threshold, setThreshold] = useState("3");
  const [shuffleQuestions, setShuffleQuestions] = useState(false);

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{t("exams.addExam")}</DialogTitle>
      </DialogHeader>
      <div className="max-h-[70vh] space-y-3 overflow-y-auto">
        <div>
          <Label>{t("sis.term")}</Label>
          <Select value={termId} onValueChange={setTermId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {terms.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {pick({ title_ar: x.name_ar, title_en: x.name_en })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>{t("sis.titleAr")}</Label>
          <Input value={titleAr} onChange={(e) => setTitleAr(e.target.value)} />
        </div>
        <div>
          <Label>{t("sis.titleEn")}</Label>
          <Input value={titleEn} onChange={(e) => setTitleEn(e.target.value)} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <Label>{t("exams.duration")}</Label>
            <Input
              type="number"
              min={5}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </div>
          <div>
            <Label>{t("exams.opensAt")}</Label>
            <Input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </div>
          <div>
            <Label>{t("exams.closesAt")}</Label>
            <Input
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-3 rounded-md border border-border p-3">
          <div className="text-sm font-medium">{t("proctor.settings")}</div>
          <p className="text-xs text-muted-foreground">{t("proctor.settingsHint")}</p>
          <div className="flex items-center gap-2">
            <Switch checked={requiresMfa} onCheckedChange={setRequiresMfa} id="mfa" />
            <Label htmlFor="mfa">{t("exams.requiresMfa")}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              checked={requireFullscreen}
              onCheckedChange={setRequireFullscreen}
              id="fullscreen"
            />
            <Label htmlFor="fullscreen">{t("proctor.requireFullscreen")}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={enforceLock} onCheckedChange={setEnforceLock} id="enforce" />
            <Label htmlFor="enforce">{t("proctor.enforceLock")}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              checked={shuffleQuestions}
              onCheckedChange={setShuffleQuestions}
              id="shuffle-exam"
            />
            <Label htmlFor="shuffle-exam">{t("exams.shuffle")}</Label>
          </div>
          <div>
            <Label>{t("proctor.threshold")}</Label>
            <Input
              type="number"
              min={1}
              max={20}
              disabled={!enforceLock}
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
            />
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button
          disabled={pending || !titleAr || !termId}
          onClick={() =>
            onSubmit({
              course_id: courseId,
              term_id: termId,
              title_ar: titleAr,
              title_en: titleEn || null,
              duration_minutes: Number(duration),
              starts_at: startsAt ? new Date(startsAt).toISOString() : null,
              ends_at: endsAt ? new Date(endsAt).toISOString() : null,
              is_published: false,
              requires_mfa: requiresMfa,
              require_fullscreen: requireFullscreen,
              enforce_lock: enforceLock,
              violation_threshold: Math.min(20, Math.max(1, Number(threshold) || 3)),
              shuffle_questions: shuffleQuestions,
              grades_released: false,
            })
          }
        >
          {t("common.save")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function ExamCard({
  exam,
  canManage,
  isStudent,
  onDelete,
  onTogglePublish,
}: {
  exam: Exam;
  canManage: boolean;
  isStudent: boolean;
  onDelete: () => void;
  onTogglePublish: () => void;
}) {
  const { t, i18n } = useTranslation();
  const pick = useLocaleName();
  const now = new Date();
  const opens = exam.starts_at ? new Date(exam.starts_at) : null;
  const closes = exam.ends_at ? new Date(exam.ends_at) : null;
  const isOpen = exam.is_published && (!opens || now >= opens) && (!closes || now <= closes);
  const notOpenYet = opens && now < opens;
  const closedNow = closes && now > closes;

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">
            {pick({ title_ar: exam.title_ar, title_en: exam.title_en })}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant={exam.is_published ? "default" : "secondary"}>
              {exam.is_published ? t("exams.published") : t("exams.draft")}
            </Badge>
            <span className="inline-flex items-center gap-1">
              <Timer className="h-3.5 w-3.5" />
              {exam.duration_minutes} min
            </span>
            {exam.requires_mfa && (
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("exams.requiresMfa")}
              </span>
            )}
            {opens && (
              <span>
                · {t("exams.opensAt")}: {opens.toLocaleString(i18n.language)}
              </span>
            )}
            {closes && (
              <span>
                · {t("exams.closesAt")}: {closes.toLocaleString(i18n.language)}
              </span>
            )}
          </div>
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onTogglePublish}>
              {exam.is_published ? t("exams.unpublish") : t("exams.publish")}
            </Button>
            <Button size="icon" variant="ghost" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
      {canManage && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ManageExamQuestions exam={exam} />
          <ManageExamSections exam={exam} />
          {exam.require_fullscreen && (
            <Badge variant="outline" className="gap-1">
              <ShieldCheck className="h-3 w-3" />
              {t("proctor.fullscreenRequired")}
            </Badge>
          )}
          <Badge variant="outline">
            {exam.enforce_lock
              ? t("proctor.lockAfter", { count: exam.violation_threshold })
              : t("proctor.flagOnly")}
          </Badge>
          {exam.shuffle_questions && <Badge variant="outline">{t("exams.shuffle")}</Badge>}
        </div>
      )}
      {canManage && <ManageAttempts exam={exam} />}
      {isStudent && (
        <StudentExamSection
          exam={exam}
          isOpen={!!isOpen}
          notOpenYet={!!notOpenYet}
          closedNow={!!closedNow}
        />
      )}
    </div>
  );
}

/* ---------------- Exam sections (assembly from the bank) ---------------- */

function ManageExamSections({ exam }: { exam: Exam }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [titleAr, setTitleAr] = useState("");
  const [drawCount, setDrawCount] = useState("");
  const [difficulty, setDifficulty] = useState<"any" | QDiff>("any");
  const [points, setPoints] = useState("");
  const [shuffle, setShuffle] = useState(true);

  const { data: sections = [] } = useQuery({
    queryKey: ["exam-sections", exam.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("exam_sections")
        .select("*")
        .eq("exam_id", exam.id)
        .order("position");
      if (error) throw error;
      return data as ExamSection[];
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await db("exam_sections").insert({
        exam_id: exam.id,
        title_ar: titleAr,
        position: sections.length,
        draw_count: drawCount ? Number(drawCount) : null,
        difficulty: difficulty === "any" ? null : difficulty,
        points_per_question: points ? Number(points) : null,
        shuffle,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exam-sections", exam.id] });
      setTitleAr("");
      setDrawCount("");
      setPoints("");
      toast.success(t("common.save"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db("exam_sections").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["exam-sections", exam.id] }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Layers className="h-4 w-4 me-1" />
          {t("exams.sections")} ({sections.length})
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("exams.sections")}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">{t("exams.sectionsHint")}</p>
        <div className="space-y-2">
          {sections.length === 0 ? (
            <EmptyState title={t("exams.noSections")} />
          ) : (
            sections.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-md border border-border p-2 text-sm"
              >
                <div>
                  <span className="font-medium">{s.title_ar}</span>
                  <span className="ms-2 text-xs text-muted-foreground">
                    {s.draw_count
                      ? t("exams.randomDraw", { count: s.draw_count })
                      : t("exams.fixedQuestions")}
                    {s.difficulty ? ` · ${t(`difficulty.${s.difficulty}`)}` : ""}
                    {s.points_per_question ? ` · ${s.points_per_question} pt` : ""}
                  </span>
                </div>
                <Button size="icon" variant="ghost" onClick={() => del.mutate(s.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 border-t border-border pt-3">
          <div className="col-span-2">
            <Label>{t("sis.titleAr")}</Label>
            <Input value={titleAr} onChange={(e) => setTitleAr(e.target.value)} />
          </div>
          <div>
            <Label>{t("exams.drawCount")}</Label>
            <Input
              type="number"
              min={1}
              placeholder={t("exams.fixedQuestions")}
              value={drawCount}
              onChange={(e) => setDrawCount(e.target.value)}
            />
          </div>
          <div>
            <Label>{t("exams.difficulty")}</Label>
            <Select value={difficulty} onValueChange={(v) => setDifficulty(v as "any" | QDiff)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">{t("exams.anyDifficulty")}</SelectItem>
                {(["easy", "medium", "hard"] as QDiff[]).map((v) => (
                  <SelectItem key={v} value={v}>
                    {t(`difficulty.${v}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{t("exams.pointsPerQuestion")}</Label>
            <Input
              type="number"
              min={1}
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            />
          </div>
          <div className="flex items-end gap-2">
            <Switch id={`shuffle-${exam.id}`} checked={shuffle} onCheckedChange={setShuffle} />
            <Label htmlFor={`shuffle-${exam.id}`}>{t("exams.shuffle")}</Label>
          </div>
        </div>
        <DialogFooter>
          <Button disabled={!titleAr || create.isPending} onClick={() => create.mutate()}>
            {t("exams.addSection")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Manage exam questions (teacher) ---------------- */

function ManageExamQuestions({ exam }: { exam: Exam }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: attached = [] } = useQuery({
    queryKey: ["exam-questions", exam.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("exam_questions")
        .select("id, question_id, display_order")
        .eq("exam_id", exam.id)
        .order("display_order");
      if (error) throw error;
      return data as { id: string; question_id: string; display_order: number }[];
    },
  });

  const { data: bank = [] } = useQuery({
    queryKey: ["question-bank-picker", exam.course_id],
    queryFn: async () => {
      // Bounded read: the picker shows the most recent questions, not the whole bank.
      const { data, error } = await supabase
        .from("question_bank")
        .select("*")
        .eq("course_id", exam.course_id)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as Question[];
    },
  });

  const attachedIds = new Set(attached.map((a) => a.question_id));

  const toggle = useMutation({
    mutationFn: async (qid: string) => {
      if (attachedIds.has(qid)) {
        const row = attached.find((a) => a.question_id === qid);
        if (!row) return;
        const { error } = await db("exam_questions").delete().eq("id", row.id);
        if (error) throw error;
      } else {
        const { error } = await db("exam_questions").insert({
          exam_id: exam.id,
          question_id: qid,
          display_order: attached.length,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["exam-questions", exam.id] }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-3">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline">
            <ClipboardList className="h-4 w-4 me-1" />
            {t("exams.attachQuestions")} ({attached.length})
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("exams.attachQuestions")}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {bank.length === 0 ? (
              <EmptyState title={t("exams.noQuestions")} />
            ) : (
              bank.map((q) => (
                <label
                  key={q.id}
                  className="flex items-start gap-3 rounded-md border border-border p-3 cursor-pointer hover:bg-muted/30"
                >
                  <Checkbox
                    checked={attachedIds.has(q.id)}
                    onCheckedChange={() => toggle.mutate(q.id)}
                  />
                  <div className="flex-1">
                    <div className="flex flex-wrap gap-2 mb-1">
                      <Badge variant="secondary" className="text-xs">
                        {t(`questionType.${q.type}`)}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {q.points} pt
                      </Badge>
                    </div>
                    <p className="text-sm">{q.prompt}</p>
                  </div>
                </label>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ---------------- Manage attempts (integrity review + release) ---------------- */

function ManageAttempts({ exam }: { exam: Exam }) {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: attempts = [] } = useQuery({
    queryKey: ["attempts", exam.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("exam_attempts")
        .select("*")
        .eq("exam_id", exam.id)
        .order("started_at");
      if (error) throw error;
      return data as Attempt[];
    },
  });

  const attemptIds = attempts.map((a) => a.id);

  const { data: results = [] } = useQuery({
    queryKey: ["results", exam.id, attemptIds.length],
    enabled: attemptIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("exam_results")
        .select("*")
        .in("attempt_id", attemptIds);
      if (error) throw error;
      return data as {
        id: string;
        attempt_id: string;
        score: number;
        max_score: number;
        finalized: boolean;
      }[];
    },
  });

  const { data: violations = [] } = useQuery({
    queryKey: ["violations", exam.id, attemptIds.length],
    enabled: attemptIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("exam_violations")
        .select("id, attempt_id, kind, severity, created_at")
        .in("attempt_id", attemptIds)
        .order("created_at");
      if (error) throw error;
      return data as {
        id: string;
        attempt_id: string;
        kind: string;
        severity: string;
        created_at: string;
      }[];
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["attempts", exam.id] });
    qc.invalidateQueries({ queryKey: ["violations", exam.id, attemptIds.length] });
  };

  const release = useMutation({
    mutationFn: async (released: boolean) =>
      await releaseAssessmentGrades({ data: { kind: "exam", id: exam.id, released } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exams", exam.course_id] });
      qc.invalidateQueries({ queryKey: ["results", exam.id, attemptIds.length] });
      toast.success(t("grading.released"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const voidAttempt = useMutation({
    mutationFn: async (attemptId: string) =>
      await voidExamAttempt({ data: { attemptId, reason: "instructor_void" } }),
    onSuccess: () => {
      invalidate();
      toast.success(t("proctor.voided"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const clearFlags = useMutation({
    mutationFn: async (attemptId: string) =>
      await clearExamFlags({ data: { attemptId, reason: "false_positive" } }),
    onSuccess: () => {
      invalidate();
      toast.success(t("proctor.flagsCleared"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-sm font-medium">
          {t("exams.attempts")} ({attempts.length})
        </div>
        <Button size="sm" variant="outline" onClick={() => release.mutate(!exam.grades_released)}>
          {exam.grades_released ? t("grading.hideGrades") : t("grading.releaseGrades")}
        </Button>
      </div>
      {attempts.length === 0 && (
        <p className="text-xs text-muted-foreground">{t("exams.noAttempts")}</p>
      )}
      {attempts.map((a) => {
        const r = results.find((x) => x.attempt_id === a.id);
        const flags = violations.filter((v) => v.attempt_id === a.id);
        return (
          <div key={a.id} className="rounded-md border border-border bg-background p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-xs">{a.student_id.slice(0, 8)}</span>
                <span className="ms-3 text-xs text-muted-foreground">
                  {a.submitted_at
                    ? new Date(a.submitted_at).toLocaleString()
                    : t("exams.inProgress")}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {a.voided && <Badge variant="destructive">{t("proctor.voided")}</Badge>}
                {flags.length > 0 && (
                  <Badge variant="destructive" className="gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    {t("proctor.flagCount", { count: flags.length })}
                  </Badge>
                )}
                {r ? (
                  <Badge>
                    {t("exams.score")}: {r.score}/{r.max_score}
                  </Badge>
                ) : (
                  <Badge variant="secondary">{t("exams.needsManualGrading")}</Badge>
                )}
                {flags.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => clearFlags.mutate(a.id)}>
                    {t("proctor.clearFlags")}
                  </Button>
                )}
                {!a.voided && (
                  <Button size="sm" variant="ghost" onClick={() => voidAttempt.mutate(a.id)}>
                    {t("proctor.void")}
                  </Button>
                )}
              </div>
            </div>
            {flags.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                {flags.map((v) => (
                  <li key={v.id}>
                    {new Date(v.created_at).toLocaleTimeString()} ·{" "}
                    {t(`proctor.kind.${v.kind}`, { defaultValue: v.kind })}
                    {v.severity === "violation" ? "" : ` (${t("proctor.warningOnly")})`}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Student taking an exam ---------------- */

function StudentExamSection({
  exam,
  isOpen,
  notOpenYet,
  closedNow,
}: {
  exam: Exam;
  isOpen: boolean;
  notOpenYet: boolean;
  closedNow: boolean;
}) {
  const { t } = useTranslation();
  const { data: studentId } = useStudentId();
  const [open, setOpen] = useState(false);

  const { data: attempt } = useQuery({
    queryKey: ["my-attempt", exam.id, studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data } = await supabase
        .from("exam_attempts")
        .select("*")
        .eq("exam_id", exam.id)
        .eq("student_id", studentId!)
        .maybeSingle();
      return (data as Attempt | null) ?? null;
    },
  });

  // Only a finalized (released) result is shown; per-question grades stay hidden
  // behind their own release flag in RLS.
  const { data: result } = useQuery({
    queryKey: ["my-result", attempt?.id],
    enabled: !!attempt?.submitted_at,
    queryFn: async () => {
      const { data } = await supabase
        .from("exam_results")
        .select("*")
        .eq("attempt_id", attempt!.id)
        .maybeSingle();
      return data as { score: number; max_score: number; finalized: boolean } | null;
    },
  });

  if (!studentId) return null;

  if (attempt?.submitted_at || attempt?.locked) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/30 p-3 text-sm">
        {attempt.locked && !attempt.submitted_at ? (
          <Badge variant="destructive">{t("proctor.lockedTitle")}</Badge>
        ) : (
          <Badge>{t("exams.attemptSubmitted")}</Badge>
        )}
        {attempt.locked_reason?.startsWith("integrity:") && (
          <Badge variant="destructive" className="gap-1">
            <AlertTriangle className="h-3 w-3" />
            {t("proctor.flagged")}
          </Badge>
        )}
        {result?.finalized ? (
          <Badge>
            {t("exams.score")}: {result.score}/{result.max_score} · {t("exams.finalized")}
          </Badge>
        ) : (
          <Badge variant="secondary">{t("exams.gradePending")}</Badge>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3">
      {notOpenYet ? (
        <Badge variant="secondary">{t("exams.notOpen")}</Badge>
      ) : closedNow ? (
        <Badge variant="destructive">{t("exams.closed")}</Badge>
      ) : !isOpen ? (
        <Badge variant="secondary">{t("exams.draft")}</Badge>
      ) : (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">{t("exams.startExam")}</Button>
          </DialogTrigger>
          {open && (
            <TakeExamDialog exam={exam} studentId={studentId} onDone={() => setOpen(false)} />
          )}
        </Dialog>
      )}
    </div>
  );
}

/* ---------------- Exam-taking dialog: server-issued paper, timer, proctor ---------------- */

function TakeExamDialog({
  exam,
  studentId,
  onDone,
}: {
  exam: Exam;
  studentId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [lockedByProctor, setLockedByProctor] = useState(false);

  // The paper is assembled and frozen server-side: random draws are decided
  // there, and no correct answer is ever sent to the browser.
  const {
    data: paper,
    error: attemptError,
    isLoading,
  } = useQuery({
    queryKey: ["exam-paper", exam.id, studentId],
    retry: false,
    queryFn: async () => await openExamAttempt({ data: { examId: exam.id, studentId } }),
  });

  const attempt = paper?.attempt ?? null;
  const settings = paper?.exam ?? null;
  const questions = paper?.questions ?? [];

  const submit = useMutation({
    mutationFn: async () => {
      if (!attempt) return;
      await submitExamAttempt({ data: { attemptId: attempt.id, answers } });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-attempt", exam.id, studentId] });
      toast.success(t("exams.attemptSubmitted"));
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const proctor = useProctor({
    active: !!attempt && !lockedByProctor && !submit.isPending && !submit.isSuccess,
    requireFullscreen: !!settings?.require_fullscreen,
    threshold: settings?.violation_threshold ?? 3,
    report: async (kind, detail) =>
      await logExamViolation({ data: { attemptId: attempt!.id, kind, detail } }),
    onLocked: () => {
      setLockedByProctor(true);
      qc.invalidateQueries({ queryKey: ["my-attempt", exam.id, studentId] });
    },
  });

  const startedAt = attempt ? new Date(attempt.started_at).getTime() : Date.now();
  const endsAt = startedAt + (settings?.duration_minutes ?? exam.duration_minutes) * 60 * 1000;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);
  const msLeft = Math.max(0, endsAt - now);
  const mins = Math.floor(msLeft / 60000);
  const secs = Math.floor((msLeft % 60000) / 1000);

  // Auto-submit when time runs out
  useEffect(() => {
    if (msLeft === 0 && attempt && !lockedByProctor && !submit.isPending && !submit.isSuccess) {
      submit.mutate();
    }
  }, [msLeft, attempt, lockedByProctor, submit]);

  // The server refuses to open the attempt when the session lacks AAL2 or the
  // previous attempt was locked; surface the step-up instead of a raw error.
  if (attemptError) {
    const reason = attemptError.message;
    if (reason.includes("mfa_required")) {
      return (
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{exam.title_ar}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("mfa.requiredForExam")}</p>
          <MfaChallenge
            onVerified={() =>
              qc.invalidateQueries({ queryKey: ["exam-paper", exam.id, studentId] })
            }
          />
        </DialogContent>
      );
    }
    return (
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{exam.title_ar}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-destructive">
          {reason.includes("attempt_locked")
            ? t("mfa.examLocked")
            : reason.includes("attempt_submitted")
              ? t("exams.attemptSubmitted")
              : reason.includes("exam_not_open")
                ? t("exams.notOpen")
                : reason.includes("exam_closed")
                  ? t("exams.closed")
                  : t("auth.error")}
        </p>
      </DialogContent>
    );
  }

  if (lockedByProctor) {
    return (
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("proctor.lockedTitle")}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-destructive">{t("proctor.lockedBody")}</p>
        <DialogFooter>
          <Button variant="outline" onClick={onDone}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    );
  }

  // An exam that demands fullscreen must refuse to run rather than pretend to
  // be protected when the browser will not grant it.
  if (settings?.require_fullscreen && proctor.fullscreenBlocked) {
    return (
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("proctor.fullscreenRequired")}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{t("proctor.fullscreenBlocked")}</p>
        <DialogFooter>
          <Button onClick={() => void proctor.requestFullscreen()}>
            {t("proctor.enterFullscreen")}
          </Button>
        </DialogFooter>
      </DialogContent>
    );
  }

  let currentSection: string | null | undefined;

  return (
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle className="flex items-center justify-between">
          <span>{exam.title_ar}</span>
          <span className="inline-flex items-center gap-1 text-sm font-mono text-primary">
            <Timer className="h-4 w-4" />
            {mins}:{secs.toString().padStart(2, "0")}
          </span>
        </DialogTitle>
      </DialogHeader>

      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">{t("exams.proctorNotice")}</p>
        {settings?.require_fullscreen && !proctor.isFullscreen && (
          <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 p-2 text-xs">
            <span>{t("proctor.fullscreenRequired")}</span>
            <Button size="sm" variant="outline" onClick={() => void proctor.requestFullscreen()}>
              {t("proctor.enterFullscreen")}
            </Button>
          </div>
        )}
        {proctor.count > 0 && (
          <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {t("proctor.warning", { count: proctor.count, total: proctor.threshold })}
              {proctor.lastKind ? ` — ${t(`proctor.kind.${proctor.lastKind}`)}` : ""}
            </span>
          </div>
        )}
      </div>

      {isLoading ? (
        <ListSkeleton rows={3} />
      ) : questions.length === 0 ? (
        <EmptyState title={t("exams.noQuestions")} />
      ) : (
        <div className="max-h-[55vh] space-y-4 overflow-y-auto py-2">
          {questions.map((q, idx) => {
            const showSection = q.section_id !== currentSection;
            currentSection = q.section_id;
            return (
              <div key={q.id}>
                {showSection && q.section_title && (
                  <h4 className="mb-2 mt-1 text-sm font-semibold text-primary">
                    {q.section_title}
                  </h4>
                )}
                <div className="rounded-md border border-border p-3">
                  <p className="mb-2 text-sm">
                    <span className="me-2 font-semibold">{idx + 1}.</span>
                    {q.prompt}{" "}
                    <Badge variant="outline" className="ms-2 text-xs">
                      {q.points} pt
                    </Badge>
                  </p>
                  <QuestionInput
                    q={q}
                    value={answers[q.id]}
                    onChange={(v) => setAnswers({ ...answers, [q.id]: v })}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
      <DialogFooter>
        <Button
          disabled={submit.isPending || !attempt}
          onClick={() => {
            if (confirm(t("exams.confirmSubmit"))) submit.mutate();
          }}
        >
          {t("exams.submitExam")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function QuestionInput({
  q,
  value,
  onChange,
}: {
  q: { id: string; type: string; choices: string[] | null };
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const { t } = useTranslation();
  const choices = useMemo(() => q.choices ?? [], [q.choices]);

  if (q.type === "mcq_single") {
    return (
      <RadioGroup
        value={value != null ? String(value) : ""}
        onValueChange={(v) => onChange(Number(v))}
      >
        {choices.map((c, i) => (
          <div key={i} className="flex items-center gap-2">
            <RadioGroupItem value={String(i)} id={`${q.id}-${i}`} />
            <Label htmlFor={`${q.id}-${i}`} className="font-normal">
              {c}
            </Label>
          </div>
        ))}
      </RadioGroup>
    );
  }
  if (q.type === "mcq_multi") {
    const arr = Array.isArray(value) ? (value as number[]) : [];
    return (
      <div className="space-y-1">
        {choices.map((c, i) => (
          <label key={i} className="flex items-center gap-2 cursor-pointer">
            <Checkbox
              checked={arr.includes(i)}
              onCheckedChange={(chk) => {
                const next = chk ? [...arr, i] : arr.filter((x) => x !== i);
                onChange(next);
              }}
            />
            <span className="text-sm">{c}</span>
          </label>
        ))}
      </div>
    );
  }
  if (q.type === "true_false") {
    return (
      <RadioGroup
        value={value === true ? "true" : value === false ? "false" : ""}
        onValueChange={(v) => onChange(v === "true")}
      >
        <div className="flex items-center gap-2">
          <RadioGroupItem value="true" id={`${q.id}-t`} />
          <Label htmlFor={`${q.id}-t`} className="font-normal">
            {t("exams.true")}
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="false" id={`${q.id}-f`} />
          <Label htmlFor={`${q.id}-f`} className="font-normal">
            {t("exams.false")}
          </Label>
        </div>
      </RadioGroup>
    );
  }
  if (q.type === "short_answer") {
    return (
      <Input
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  return (
    <Textarea
      rows={5}
      value={typeof value === "string" ? value : ""}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
