/**
 * The single integration surface between the UI and the in-project assistant
 * backend (`/api/rag/*`). No component may call fetch/axios against it directly.
 */
import { supabase } from "@/integrations/supabase/client";
import { ChatMessageInput, detectInjection } from "@/lib/rag.schemas";
import {
  RagApiError,
  type RagClient,
  type RagConversation,
  type RagDocument,
  type RagMessage,
  type StreamChatOptions,
  type StreamChatResult,
  type UploadDocumentOptions,
} from "./ragApi.types";

export * from "./ragApi.types";

/**
 * All traffic goes through the same-origin Worker route: retrieval, model keys
 * and the knowledge base never reach the browser.
 */
const BASE_URL = "/api/rag";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function url(path: string) {
  return `${BASE_URL}${path}`;
}

/** Normalizes every non-2xx body into the single RagApiError shape. */
async function toError(res: Response): Promise<RagApiError> {
  let code = `http_${res.status}`;
  let message = res.statusText || "Request failed";
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string } };
    if (body?.error?.code) code = body.error.code;
    if (body?.error?.message) message = body.error.message;
  } catch {
    /* non-JSON error body */
  }
  return new RagApiError(code, message, res.status);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url(path), {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body && !(init.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...(await authHeaders()),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch (e) {
    throw new RagApiError("network_error", e instanceof Error ? e.message : "Network error");
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Reads the Server-Sent Events stream from POST /chat. fetch (not EventSource)
 * because the request needs an Authorization header and a POST body.
 */
async function streamChat({
  conversationId,
  message,
  locale,
  onToken,
  signal,
}: StreamChatOptions): Promise<StreamChatResult> {
  // Pre-flight screen. The Worker enforces the same rules server-side; this
  // copy only spares the user a round trip.
  const parsed = ChatMessageInput.safeParse({ conversationId, message, locale });
  if (!parsed.success) {
    throw new RagApiError("invalid_input", "The message is empty or too long");
  }
  if (detectInjection(parsed.data.message).blocked) {
    throw new RagApiError("invalid_input", "This message was rejected by the safety filter");
  }

  let res: Response;
  try {
    res = await fetch(url("/chat"), {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...(await authHeaders()),
      },
      body: JSON.stringify({ conversation_id: conversationId ?? null, message, locale }),
    });
  } catch (e) {
    if (signal?.aborted) throw new RagApiError("aborted", "Stream aborted");
    throw new RagApiError("network_error", e instanceof Error ? e.message : "Network error");
  }
  if (!res.ok) throw await toError(res);
  if (!res.body) throw new RagApiError("empty_stream", "The server returned no stream body");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: StreamChatResult = { conversationId: conversationId ?? "", sources: [] };
  let sawDone = false;

  const handleEvent = (raw: string) => {
    const dataLines = raw
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim());
    if (dataLines.length === 0) return;
    const payload = dataLines.join("\n");
    if (payload === "[DONE]") {
      sawDone = true;
      return;
    }
    let evt: {
      token?: string;
      delta?: string;
      conversation_id?: string;
      done?: boolean;
      sources?: StreamChatResult["sources"];
      error?: { code?: string; message?: string };
    };
    try {
      evt = JSON.parse(payload);
    } catch {
      // A backend emitting bare text tokens still works.
      onToken(payload);
      return;
    }
    if (evt.error) {
      throw new RagApiError(evt.error.code ?? "stream_error", evt.error.message ?? "Stream error");
    }
    if (evt.conversation_id) result.conversationId = evt.conversation_id;
    const token = evt.token ?? evt.delta;
    if (token) onToken(token);
    if (evt.done) {
      sawDone = true;
      result = { ...result, sources: evt.sources ?? [] };
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sep: number;
      while ((sep = buffer.search(/\r?\n\r?\n/)) !== -1) {
        const chunk = buffer.slice(0, sep);
        buffer = buffer.slice(sep + (buffer[sep] === "\r" ? 4 : 2));
        handleEvent(chunk);
      }
    }
    if (buffer.trim()) handleEvent(buffer);
  } catch (e) {
    if (signal?.aborted) throw new RagApiError("aborted", "Stream aborted");
    if (e instanceof RagApiError) throw e;
    throw new RagApiError("stream_failed", e instanceof Error ? e.message : "Stream failed");
  }

  if (!sawDone) throw new RagApiError("stream_incomplete", "The reply stream ended unexpectedly");
  return result;
}

function uploadDocument({
  file,
  title,
  tags,
  onProgress,
  signal,
}: UploadDocumentOptions): Promise<RagDocument> {
  return new Promise<RagDocument>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new RagApiError("aborted", "Upload cancelled"));
      return;
    }
    void (async () => {
      let xhr: XMLHttpRequest | null = null;
      const onAbort = () => xhr?.abort();
      const cleanup = () => signal?.removeEventListener("abort", onAbort);
      try {
        const form = new FormData();
        form.append("file", file);
        if (title) form.append("title", title);
        if (tags?.length) form.append("tags", tags.join(","));

        const headers = await authHeaders();
        if (signal?.aborted) {
          reject(new RagApiError("aborted", "Upload cancelled"));
          return;
        }

        // XHR rather than fetch: it is the only browser API that reports upload progress.
        xhr = new XMLHttpRequest();
        xhr.timeout = 60_000;
        xhr.open("POST", url("/knowledge-base/documents"));
        for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onerror = () => {
          cleanup();
          reject(new RagApiError("network_error", "Upload failed"));
        };
        xhr.ontimeout = () => {
          cleanup();
          reject(new RagApiError("timeout", "Upload timed out"));
        };
        xhr.onabort = () => {
          cleanup();
          reject(new RagApiError("aborted", "Upload cancelled"));
        };
        xhr.onload = () => {
          cleanup();
          if (xhr!.status >= 200 && xhr!.status < 300) {
            try {
              resolve(JSON.parse(xhr!.responseText) as RagDocument);
            } catch {
              reject(new RagApiError("bad_response", "Malformed upload response", xhr!.status));
            }
            return;
          }
          let code = `http_${xhr!.status}`;
          let message = "Upload failed";
          try {
            const body = JSON.parse(xhr!.responseText) as {
              error?: { code?: string; message?: string };
            };
            code = body?.error?.code ?? code;
            message = body?.error?.message ?? message;
          } catch {
            /* non-JSON error body */
          }
          reject(new RagApiError(code, message, xhr!.status));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        xhr.send(form);
      } catch (err) {
        cleanup();
        reject(
          err instanceof RagApiError
            ? err
            : new RagApiError("upload_error", err instanceof Error ? err.message : "Upload failed"),
        );
      }
    })();
  });
}

const httpRagClient: RagClient = {
  listConversations: () => request<RagConversation[]>("/conversations"),
  getConversation: (id) => request<RagMessage[]>(`/conversations/${encodeURIComponent(id)}`),
  streamChat,
  listDocuments: () => request<RagDocument[]>("/knowledge-base/documents"),
  uploadDocument,
  deleteDocument: async (id) => {
    await request(`/knowledge-base/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  getDocumentStatus: (id) => request(`/knowledge-base/documents/${encodeURIComponent(id)}/status`),
  reindexDocument: async (id) => {
    await request(`/knowledge-base/documents/${encodeURIComponent(id)}/reindex`, {
      method: "POST",
    });
  },
};

export const ragApi: RagClient = httpRagClient;

/** Maps any thrown value onto a user-facing message. */
export function ragErrorMessage(e: unknown): string {
  if (e instanceof RagApiError) return e.message;
  return e instanceof Error ? e.message : "Unknown error";
}
