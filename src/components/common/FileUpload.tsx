import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Paperclip, X, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  uploadFile,
  resolveFileUrl,
  displayFileName,
  isStorageRef,
  isAllowedUploadType,
  MAX_UPLOAD_BYTES,
} from "@/lib/storage";

interface Props {
  bucket: string;
  folder: string;
  value: string;
  onChange: (value: string) => void;
  accept?: string;
  /** Also allow pasting an external URL (kept for legacy links). */
  allowUrl?: boolean;
  label?: string;
}

export function FileUpload({
  bucket,
  folder,
  value,
  onChange,
  accept,
  allowUrl = true,
  label,
}: Props) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error(t("upload.tooLarge"));
      return;
    }
    if (file.type && !isAllowedUploadType(file.type)) {
      toast.error(t("upload.badType"));
      return;
    }
    setBusy(true);
    try {
      const ref = await uploadFile(bucket, file, folder);
      onChange(ref);
      toast.success(t("upload.done"));
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "FILE_TOO_LARGE") toast.error(t("upload.tooLarge"));
      else if (code === "FILE_TYPE_NOT_ALLOWED") toast.error(t("upload.badType"));
      else if (code === "UPLOAD_RATE_LIMITED") toast.error(t("upload.rateLimited"));
      else if (code === "UPLOAD_NOT_PERMITTED") toast.error(t("upload.notPermitted"));
      else toast.error(t("upload.failed"));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      {value ? (
        <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
          <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="flex-1 truncate">{displayFileName(value)}</span>
          <FileLink value={value} compact />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={() => onChange("")}
            aria-label={t("common.cancel")}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? (
              <Loader2 className="me-2 h-4 w-4 animate-spin" />
            ) : (
              <Paperclip className="me-2 h-4 w-4" />
            )}
            {label ?? t("upload.choose")}
          </Button>
          {allowUrl && (
            <Input
              placeholder={t("upload.orUrl")}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v) onChange(v);
              }}
              className="h-9 flex-1"
            />
          )}
        </div>
      )}
    </div>
  );
}

/** Renders a link that resolves storage references into signed URLs on demand. */
export function FileLink({
  value,
  compact,
  children,
}: {
  value: string;
  compact?: boolean;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ["file-url", value],
    enabled: !!value,
    staleTime: 45 * 60 * 1000,
    queryFn: () => resolveFileUrl(value),
  });

  if (!value) return null;
  const rawHref = data ?? (isStorageRef(value) ? undefined : value);
  const href = (() => {
    if (!rawHref) return undefined;
    try {
      const p = new URL(rawHref, "https://www.piu-syr.education").protocol;
      return p === "https:" || p === "http:" || p === "blob:" ? rawHref : undefined;
    } catch {
      return undefined;
    }
  })();

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={
        compact
          ? "text-muted-foreground hover:text-primary"
          : "inline-flex items-center gap-1 text-sm text-primary underline"
      }
      aria-disabled={!href}
    >
      {compact ? <ExternalLink className="h-3.5 w-3.5" /> : (children ?? t("upload.open"))}
    </a>
  );
}
