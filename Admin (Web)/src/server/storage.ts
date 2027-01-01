import "server-only";

// Signed URLs for private storage files (needs the service role key)

const OBJECT_URL_RE =
  /^\/storage\/v1\/object\/(?:sign|public|authenticated)\/([^/]+)\/(.+)$/i;

const ALLOWED_BUCKETS = new Set([
  "cultivation-photos",
  "verification-documents",
  "harvest-images",
  "catalogue-images",
  "avatars",
]);

const PLACEHOLDER_PATTERNS = [
  "your_project_ref",
  "replace-with-",
  "changeme",
];

const MIN_EXPIRES_SECONDS = 30;
const MAX_EXPIRES_SECONDS = 3600;
const DEFAULT_EXPIRES_SECONDS = 600;
const FETCH_TIMEOUT_MS = 5000;
const BATCH_SIZE = 10;

function isLocalHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  );
}

function config(): { origin: string; key: string } | null {
  const rawUrl = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!rawUrl || !key) return null;

  const combinedLower = `${rawUrl} ${key}`.toLowerCase();
  if (PLACEHOLDER_PATTERNS.some((pattern) => combinedLower.includes(pattern))) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const allowedProtocol =
    parsed.protocol === "https:" ||
    (parsed.protocol === "http:" && isLocalHost(parsed.hostname));
  if (!allowedProtocol || !parsed.hostname) {
    return null;
  }

  return { origin: parsed.origin, key };
}

function isSafeObjectPath(objectPath: string): boolean {
  if (!objectPath || objectPath.includes("\0") || objectPath.includes("\\")) {
    return false;
  }

  const segments = objectPath.split("/");
  return segments.every(
    (segment) => segment.length > 0 && segment !== "." && segment !== "..",
  );
}

function safeExternalFallback(raw: string): string | null {
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === "https:" ||
      (parsed.protocol === "http:" && isLocalHost(parsed.hostname))
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function parse(
  raw: string,
  defaultBucket: string,
  expectedOrigin: string | null,
): { bucket: string; path: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (!/^https?:\/\//i.test(trimmed)) {
    const cleanPath = trimmed.replace(/^\/+/, "");
    const [first, ...rest] = cleanPath.split("/");

    const bucket =
      rest.length > 0 && ALLOWED_BUCKETS.has(first) ? first : defaultBucket;
    const objectPath =
      rest.length > 0 && ALLOWED_BUCKETS.has(first)
        ? rest.join("/")
        : cleanPath;

    if (!ALLOWED_BUCKETS.has(bucket) || !isSafeObjectPath(objectPath)) {
      return null;
    }

    return { bucket, path: objectPath };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return null;
  }

  if (expectedOrigin && parsedUrl.origin !== expectedOrigin) {
    return null;
  }

  const match = parsedUrl.pathname.match(OBJECT_URL_RE);
  if (!match) return null;

  const bucket = match[1];
  if (!ALLOWED_BUCKETS.has(bucket)) return null;

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(match[2]);
  } catch {
    return null;
  }

  if (!isSafeObjectPath(decodedPath)) return null;

  return { bucket, path: decodedPath };
}

function clampExpiresIn(expiresIn: number): number {
  const n = Math.floor(expiresIn);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_EXPIRES_SECONDS;
  return Math.min(MAX_EXPIRES_SECONDS, Math.max(MIN_EXPIRES_SECONDS, n));
}

export async function signedUrl(
  raw: string | null | undefined,
  defaultBucket = "cultivation-photos",
  expiresIn = DEFAULT_EXPIRES_SECONDS,
): Promise<string | null> {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const cfg = config();
  const target = parse(trimmed, defaultBucket, cfg?.origin ?? null);
  if (!cfg || !target) return safeExternalFallback(trimmed);

  const safeExpiresIn = clampExpiresIn(expiresIn);

  try {
    const res = await fetch(
      `${cfg.origin}/storage/v1/object/sign/${encodeURIComponent(target.bucket)}/${target.path
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.key}`,
          apikey: cfg.key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expiresIn: safeExpiresIn }),
        cache: "no-store",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      },
    );

    if (!res.ok) return safeExternalFallback(trimmed);

    const body = (await res.json()) as {
      signedURL?: string;
      signedUrl?: string;
    };
    const signed = body.signedURL ?? body.signedUrl;
    if (!signed) return safeExternalFallback(trimmed);

    if (signed.startsWith("http")) {
      const signedParsed = new URL(signed);
      return signedParsed.origin === cfg.origin ? signedParsed.toString() : null;
    }

    const normalizedPath = signed.startsWith("/") ? signed : `/${signed}`;
    return `${cfg.origin}/storage/v1${normalizedPath}`;
  } catch {
    return safeExternalFallback(trimmed);
  }
}

export async function signedUrls(
  raws: string[],
  defaultBucket: string,
): Promise<(string | null)[]> {
  const uniqueInputs = Array.from(new Set(raws));
  const resolvedMap = new Map<string, string | null>();

  for (let i = 0; i < uniqueInputs.length; i += BATCH_SIZE) {
    const batch = uniqueInputs.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map((item) => signedUrl(item, defaultBucket)),
    );
    batch.forEach((item, index) => {
      resolvedMap.set(item, results[index]);
    });
  }

  return raws.map((item) => resolvedMap.get(item) ?? null);
}