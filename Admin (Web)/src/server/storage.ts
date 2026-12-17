import "server-only";

/**
 * Short-lived signed URLs for files in private Supabase Storage buckets
 * (cultivation photos, verification documents). Uses the service-role key,
 * server-side only. Without SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY the
 * stored URL is returned as-is (public buckets still work).
 */

const OBJECT_URL_RE = /\/storage\/v1\/object\/(?:sign|public|authenticated)\/([^/]+)\/([^?]+)/i;

function config() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}

function parse(raw: string, defaultBucket: string): { bucket: string; path: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed)) {
    const path = trimmed.replace(/^\/+/, "");
    const [first, ...rest] = path.split("/");
    if (rest.length && ["cultivation-photos", "verification-documents", "harvest-images", "catalogue-images", "avatars"].includes(first)) {
      return { bucket: first, path: rest.join("/") };
    }
    return { bucket: defaultBucket, path };
  }
  const m = trimmed.match(OBJECT_URL_RE);
  if (!m) return null;
  try {
    return { bucket: m[1], path: decodeURIComponent(m[2]) };
  } catch {
    return { bucket: m[1], path: m[2] };
  }
}

export async function signedUrl(
  raw: string | null | undefined,
  defaultBucket = "cultivation-photos",
  expiresIn = 600,
): Promise<string | null> {
  if (!raw) return null;
  const isHttp = /^https?:\/\//i.test(raw.trim());
  const cfg = config();
  const target = parse(raw, defaultBucket);
  if (!cfg || !target) return isHttp ? raw.trim() : null;

  try {
    const res = await fetch(
      `${cfg.url}/storage/v1/object/sign/${encodeURIComponent(target.bucket)}/${target.path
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
        body: JSON.stringify({ expiresIn }),
        cache: "no-store",
      },
    );
    if (!res.ok) return isHttp ? raw.trim() : null;
    const body = (await res.json()) as { signedURL?: string; signedUrl?: string };
    const signed = body.signedURL ?? body.signedUrl;
    if (!signed) return isHttp ? raw.trim() : null;
    return signed.startsWith("http") ? signed : `${cfg.url}/storage/v1${signed}`;
  } catch {
    return isHttp ? raw.trim() : null;
  }
}

export async function signedUrls(raws: string[], defaultBucket: string): Promise<(string | null)[]> {
  return Promise.all(raws.map((r) => signedUrl(r, defaultBucket)));
}
