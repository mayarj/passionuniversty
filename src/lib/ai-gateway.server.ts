/**
 * Lovable AI Gateway access. Server-only: the key never reaches the browser.
 *
 * Two calls are needed for retrieval-augmented answers — embeddings for both
 * ingestion and the question, and a streaming chat completion for the answer.
 */
import { logError } from "@/lib/log.server";

const GATEWAY = "https://ai.gateway.lovable.dev/v1";

/** 1536-dimension model: matches the `vector(1536)` column and indexes well. */
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;
export const CHAT_MODEL = "google/gemini-2.5-flash";

function apiKey(): string {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("ai_not_configured");
  return key;
}

/** Embeds a batch of strings, preserving input order. */
export async function embedTexts(inputs: string[]): Promise<number[][]> {
  if (inputs.length === 0) return [];
  const res = await fetch(`${GATEWAY}/embeddings`, {
    method: "POST",
    signal: AbortSignal.timeout(30_000),
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: EMBEDDING_MODEL, input: inputs }),
  });
  if (!res.ok) {
    const detail = await res.text();
    logError({
      event: "ai_gateway.embeddings_failed",
      errorCode: String(res.status),
      detail: detail.slice(0, 500),
    });
    throw new Error("embedding_failed");
  }
  const body = (await res.json()) as {
    data?: { embedding: number[]; index?: number }[];
  };
  const rows = body.data ?? [];
  if (rows.length !== inputs.length) throw new Error("embedding_failed");
  return rows
    .map((r, i) => ({ index: r.index ?? i, embedding: r.embedding }))
    .sort((a, b) => a.index - b.index)
    .map((r) => r.embedding);
}

export async function embedOne(input: string): Promise<number[]> {
  const [vector] = await embedTexts([input]);
  if (!vector) throw new Error("embedding_failed");
  return vector;
}

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * Streams a chat completion, yielding plain text deltas. Errors surface as
 * thrown values so the caller can emit an SSE error event.
 */
export async function* streamChatCompletion(
  messages: ChatTurn[],
  signal?: AbortSignal,
): AsyncGenerator<string> {
  const timeout = AbortSignal.timeout(60_000);
  const combinedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const res = await fetch(`${GATEWAY}/chat/completions`, {
    method: "POST",
    signal: combinedSignal,
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: CHAT_MODEL, messages, stream: true, temperature: 0.2 }),
  });

  if (res.status === 429) throw new Error("rate_limited");
  if (res.status === 402) throw new Error("credits_exhausted");
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    logError({
      event: "ai_gateway.chat_failed",
      errorCode: String(res.status),
      detail: detail.slice(0, 500),
    });
    throw new Error("upstream_failed");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep: number;
    while ((sep = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const frame = buffer.slice(0, sep);
      buffer = buffer.slice(sep + (buffer[sep] === "\r" ? 4 : 2));
      for (const line of frame.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: { delta?: { content?: string } }[];
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          /* keep-alive or partial frame */
        }
      }
    }
  }
}
