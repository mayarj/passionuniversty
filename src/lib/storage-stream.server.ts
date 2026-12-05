/**
 * Streams a private storage object through the app after the caller's access
 * was checked on THIS request. The storage link used to fetch the bytes is
 * created here, used once and never leaves the server, so losing access takes
 * effect on the very next request (no bearer link survives in a client).
 */
type Signer = {
  storage: {
    from(bucket: string): {
      createSignedUrl(
        path: string,
        expiresIn: number,
      ): Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
    };
  };
};

const PASS_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"];

export async function streamStorageObject(opts: {
  signer: Signer;
  bucket: string;
  path: string;
  request: Request;
  fileName: string;
  inline: boolean;
  contentType?: string | null;
}): Promise<Response> {
  const { data, error } = await opts.signer.storage.from(opts.bucket).createSignedUrl(opts.path, 20);
  if (error || !data?.signedUrl) {
    const notFound = /not found|404|no such/i.test(error?.message ?? "");
    return new Response(notFound ? "Not found" : "Forbidden", { status: notFound ? 404 : 403 });
  }
  const range = opts.request.headers.get("range");
  const upstream = await fetch(data.signedUrl, { headers: range ? { range } : {} });
  if (!upstream.ok && upstream.status !== 206) {
    return new Response("File unavailable", { status: upstream.status === 404 ? 404 : 502 });
  }
  const headers = new Headers();
  for (const h of PASS_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (opts.contentType) headers.set("content-type", opts.contentType);
  if (!headers.has("accept-ranges")) headers.set("accept-ranges", "bytes");
  const safeName = encodeURIComponent(opts.fileName);
  headers.set("content-disposition", `${opts.inline ? "inline" : "attachment"}; filename*=UTF-8''${safeName}`);
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  return new Response(upstream.body, { status: upstream.status, headers });
}
