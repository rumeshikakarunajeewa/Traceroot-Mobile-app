/**
 * Parses the text inside a scanned TraceRoot QR code and returns the harvest id it points to.
 *
 * Farmers generate QR codes that encode `${EXPO_PUBLIC_APP_URL}/trace/<harvestId>`
 * (see app/(farmer)/contracts/index.tsx). Accepted formats:
 *   - https://<trusted host>/trace/<uuid>
 *   - traceroot://trace/<uuid>   (app scheme deep link)
 *   - <uuid>                     (bare harvest id)
 * Anything else (other domains, non-uuid ids, random QR codes) returns null.
 *
 * Plain regex is used rather than `new URL()`, whose host/pathname support
 * in React Native has historically been incomplete.
 */

const UUID_SRC = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_RE = new RegExp(`^${UUID_SRC}$`, 'i');
const SCHEME_RE = new RegExp(`^traceroot://trace/(${UUID_SRC})/?$`, 'i');
const HTTP_RE = new RegExp(`^https?://([^/?#]+)/trace/(${UUID_SRC})/?(?:[?#].*)?$`, 'i');

function hostOf(url: string): string | null {
  const match = url.match(/^https?:\/\/([^/?#]+)/i);
  return match ? match[1].toLowerCase() : null;
}

function trustedHosts(): string[] {
  const hosts = ['traceroot.app', 'www.traceroot.app'];
  const configured = process.env.EXPO_PUBLIC_APP_URL;
  const configuredHost = configured ? hostOf(configured) : null;
  if (configuredHost) hosts.push(configuredHost);
  return hosts;
}

export function isHarvestId(value: string): boolean {
  return UUID_RE.test(value);
}

export function parseTraceQr(raw: string): { harvestId: string } | null {
  const text = raw?.trim();
  if (!text) return null;

  if (isHarvestId(text)) return { harvestId: text.toLowerCase() };

  const schemeMatch = text.match(SCHEME_RE);
  if (schemeMatch) return { harvestId: schemeMatch[1].toLowerCase() };

  const httpMatch = text.match(HTTP_RE);
  if (httpMatch && trustedHosts().includes(httpMatch[1].toLowerCase())) {
    return { harvestId: httpMatch[2].toLowerCase() };
  }

  return null;
}
