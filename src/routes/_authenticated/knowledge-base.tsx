import { ListSkeleton } from "@/components/common/DataState";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  TriangleAlert,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import {
  ragApi,
  ragErrorMessage,
  type RagDocument,
  type RagDocumentStatus,
} from "@/services/ragApi";
import { RouteError, RouteNotFound } from "@/components/common/RouteError";

export const Route = createFileRoute("/_authenticated/knowledge-base")({
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: KnowledgeBasePage,
  head: () => ({
    meta: [
      { title: "Knowledge Base — PIU Assistant sources" },
      {
        name: "description",
        content:
          "Upload, monitor and remove the documents that ground the Passion International University AI assistant's answers.",
      },
      { property: "og:title", content: "Knowledge Base — PIU Assistant sources" },
      {
        property: "og:description",
        content: "Manage the documents that ground the PIU AI assistant.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const ACCEPT = ".txt,.md,.markdown,.csv,.json,.html,.xml";
const MAX_BYTES = 20 * 1024 * 1024;

function KnowledgeBasePage() {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const allowed =
    hasRole("staff") || hasRole("super_admin") || hasRole("teacher") || hasRole("trainer");

  if (!allowed) {
    return (
      <>
        <PageHeader title={t("kb.title")} />
        <EmptyState title={t("analytics.restricted")} />
      </>
    );
  }

  return (
    <>
      <PageHeader title={t("kb.title")} description={t("kb.subtitle")} />
      <Tabs defaultValue="files" className="mt-4">
        <TabsList>
          <TabsTrigger value="files">{t("kb.tabFiles")}</TabsTrigger>
          <TabsTrigger value="text">{t("kb.tabText")}</TabsTrigger>
        </TabsList>
        <TabsContent value="files" className="mt-4">
          <FileUploadPanel />
        </TabsContent>
        <TabsContent value="text" className="mt-4">
          <TextPanel />
        </TabsContent>
      </Tabs>
      <DocumentsTable />
    </>
  );
}

type UploadJob = {
  id: string;
  name: string;
  percent: number;
  status: "uploading" | "done" | "error";
  error?: string;
};

function useUpload() {
  const queryClient = useQueryClient();
  const [jobs, setJobs] = useState<UploadJob[]>([]);

  const patch = (id: string, next: Partial<UploadJob>) =>
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...next } : j)));

  async function upload(file: File, title?: string, tags?: string[]) {
    const id = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setJobs((prev) => [...prev, { id, name: file.name, percent: 0, status: "uploading" }]);
    try {
      await ragApi.uploadDocument({
        file,
        title,
        tags,
        onProgress: (percent) => patch(id, { percent }),
      });
      patch(id, { percent: 100, status: "done" });
      void queryClient.invalidateQueries({ queryKey: ["rag", "documents"] });
    } catch (e) {
      patch(id, { status: "error", error: ragErrorMessage(e) });
      throw e;
    }
  }

  return { jobs, upload, clearJobs: () => setJobs([]) };
}

function FileUploadPanel() {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const { jobs, upload, clearJobs } = useUpload();
  const [busy, setBusy] = useState(false);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    for (const file of Array.from(files)) {
      if (file.size > MAX_BYTES) {
        toast.error(t("upload.tooLarge"));
        continue;
      }
      try {
        await upload(file);
      } catch (e) {
        toast.error(ragErrorMessage(e));
      }
    }
    setBusy(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <div
          className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border p-8 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void handleFiles(e.dataTransfer.files);
          }}
        >
          <Upload className="mb-3 h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">{t("kb.dropHere")}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t("kb.accepted")}</p>
          <Button
            className="mt-4"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? (
              <Loader2 className="me-2 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="me-2 h-4 w-4" />
            )}
            {t("kb.choose")}
          </Button>
        </div>

        {jobs.length > 0 ? (
          <div className="space-y-2">
            {jobs.map((j) => (
              <div key={j.id} className="rounded-md border border-border px-3 py-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate">{j.name}</span>
                  <span
                    className={j.status === "error" ? "text-destructive" : "text-muted-foreground"}
                  >
                    {j.status === "error" ? j.error : `${j.percent}%`}
                  </span>
                </div>
                <Progress value={j.percent} className="mt-2 h-1.5" />
              </div>
            ))}
            <Button variant="ghost" size="sm" onClick={clearJobs}>
              {t("kb.clearList")}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function TextPanel() {
  const { t } = useTranslation();
  const { upload } = useUpload();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const text = body.trim();
    if (!text) return;
    setBusy(true);
    try {
      // Raw text rides the same ingestion endpoint as a generated .txt file.
      const name = `${(title.trim() || "pasted-note").replace(/[^\w.-]+/g, "_")}.txt`;
      const file = new File([text], name, { type: "text/plain" });
      await upload(file, title.trim() || undefined);
      toast.success(t("kb.queued"));
      setTitle("");
      setBody("");
    } catch (e) {
      toast.error(ragErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("kb.textTitle")}
        />
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t("kb.textBody")}
          rows={10}
        />
        <Button onClick={() => void submit()} disabled={busy || !body.trim()}>
          {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
          {t("kb.ingest")}
        </Button>
      </CardContent>
    </Card>
  );
}

const STATUS_META: Record<
  RagDocumentStatus,
  { variant: "secondary" | "outline" | "default" | "destructive"; icon: typeof Clock }
> = {
  queued: { variant: "outline", icon: Clock },
  processing: { variant: "secondary", icon: Loader2 },
  indexed: { variant: "default", icon: CheckCircle2 },
  failed: { variant: "destructive", icon: TriangleAlert },
};

function DocumentsTable() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const docs = useQuery({
    queryKey: ["rag", "documents"],
    queryFn: () => ragApi.listDocuments(),
  });

  const pending = (docs.data ?? []).some((d) => d.status === "queued" || d.status === "processing");

  // Poll only while something is still being ingested.
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: ["rag", "documents"] });
    }, 3000);
    return () => clearInterval(id);
  }, [pending, queryClient]);

  const remove = useMutation({
    mutationFn: (id: string) => ragApi.deleteDocument(id),
    onSuccess: () => {
      toast.success(t("kb.deleted"));
      void queryClient.invalidateQueries({ queryKey: ["rag", "documents"] });
    },
    onError: (e) => toast.error(ragErrorMessage(e)),
  });

  const reindex = useMutation({
    mutationFn: (id: string) => ragApi.reindexDocument(id),
    onSuccess: () => {
      toast.success(t("kb.queued"));
      void queryClient.invalidateQueries({ queryKey: ["rag", "documents"] });
    },
    onError: (e) => toast.error(ragErrorMessage(e)),
  });

  return (
    <Card className="mt-6">
      <CardContent className="p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">{t("kb.documents")}</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void docs.refetch()}
            disabled={docs.isFetching}
          >
            <RefreshCw className={docs.isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
          </Button>
        </div>
        {docs.isLoading ? (
          <div className="p-4">
            <ListSkeleton rows={3} />
          </div>
        ) : docs.isError ? (
          <p className="p-4 text-sm text-destructive">{ragErrorMessage(docs.error)}</p>
        ) : (docs.data ?? []).length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{t("kb.noDocuments")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("kb.colName")}</TableHead>
                <TableHead>{t("kb.colStatus")}</TableHead>
                <TableHead>{t("kb.colUploaded")}</TableHead>
                <TableHead className="text-end">{t("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(docs.data ?? []).map((d) => (
                <DocRow
                  key={d.id}
                  doc={d}
                  onDelete={() => remove.mutate(d.id)}
                  onReindex={() => reindex.mutate(d.id)}
                  busy={remove.isPending || reindex.isPending}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function DocRow({
  doc,
  onDelete,
  onReindex,
  busy,
}: {
  doc: RagDocument;
  onDelete: () => void;
  onReindex: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const meta = STATUS_META[doc.status];
  const Icon = meta.icon;

  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{doc.title || doc.filename}</p>
            {doc.title ? (
              <p className="truncate text-xs text-muted-foreground">{doc.filename}</p>
            ) : null}
          </div>
        </div>
      </TableCell>
      <TableCell>
        <Badge variant={meta.variant} className="gap-1">
          <Icon className={doc.status === "processing" ? "h-3 w-3 animate-spin" : "h-3 w-3"} />
          {t(`kb.status.${doc.status}`)}
        </Badge>
        {doc.status === "failed" && doc.error ? (
          <p className="mt-1 max-w-[16rem] text-xs text-destructive">{doc.error}</p>
        ) : null}
      </TableCell>
      <TableCell className="text-xs text-muted-foreground">
        {new Date(doc.uploaded_at).toLocaleString()}
      </TableCell>
      <TableCell className="text-end">
        <Button variant="ghost" size="icon" disabled={busy} onClick={onReindex}>
          <RefreshCw className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          disabled={busy}
          onClick={onDelete}
          aria-label={t("common.delete")}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </TableCell>
    </TableRow>
  );
}
