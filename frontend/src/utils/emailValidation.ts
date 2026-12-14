/**
 * Strict real-email validation utilities for Auth flows (Register & Login).
 * Enforces RFC-style syntax, blocks known disposable/fake/reserved domains and typos,
 * and verifies domain mail-deliverability via DNS-over-HTTPS (MX / A records).
 */

const EMAIL_SYNTAX_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const TLD_REGEX = /^[a-zA-Z]{2,24}$/;

const COMMON_DOMAIN_TYPOS: Record<string, string> = {
  'gmal.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yahoo.co': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'hotmal.com': 'hotmail.com',
  'hotnail.com': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'icloud.co': 'icloud.com',
  'icloud.con': 'icloud.com',
  'protonmal.com': 'protonmail.com',
};

const BLOCKED_EMAIL_DOMAINS = new Set<string>([
  // Reserved & dummy test domains
  'example.com',
  'example.org',
  'example.net',
  'example.edu',
  'test.com',
  'test.org',
  'test.net',
  'fake.com',
  'fakeemail.com',
  'fakemail.com',
  'invalid.com',
  'localhost',
  'domain.com',
  'email.com',
  'mail.com',
  'noemail.com',
  'none.com',
  'asdf.com',
  'qwerty.com',
  'abc.com',
  'xyz.com',
  // Common disposable / temporary inbox providers
  'mailinator.com',
  'mailinator.net',
  'mailinator.org',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  'tempail.com',
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  'guerrillamail.com',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'sharklasers.com',
  'grr.la',
  'pokemail.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'trashmail.com',
  'trashmail.de',
  'trashmail.net',
  'throwawaymail.com',
  'getnada.com',
  'nada.email',
  'fakeinbox.com',
  'dispostable.com',
  'maildrop.cc',
  'mintemail.com',
  'mytemp.email',
  'mohmal.com',
  'emailondeck.com',
  'burnermail.io',
  'mailsac.com',
  'harakirimail.com',
  'mailnesia.com',
  'inboxkitten.com',
  'tempr.email',
  'discard.email',
  'spamgourmet.com',
  'spambog.com',
  'moakt.com',
  'fakemailgenerator.com',
  'crazymailing.com',
  'dropmail.me',
  'anonaddy.me',
  'mailcatch.com',
  'TempEMail.net'.toLowerCase(),
]);

const DNS_TIMEOUT_MS = 3500;
const DNS_CACHE_TTL_MS = 10 * 60 * 1000;

interface DnsCacheEntry {
  deliverable: boolean;
  error?: string;
  checkedAt: number;
}

const dnsCache = new Map<string, DnsCacheEntry>();

export interface EmailValidationResult {
  valid: boolean;
  normalizedEmail: string;
  error?: string;
}

function isBlockedDomain(domain: string): boolean {
  if (BLOCKED_EMAIL_DOMAINS.has(domain)) {
    return true;
  }
  for (const blocked of BLOCKED_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) {
      return true;
    }
  }
  return false;
}

/**
 * Synchronous check for strict email syntax, typos, and disposable/fake domains.
 */
export function validateEmailSyntaxAndDomain(rawEmail: string): EmailValidationResult {
  const normalizedEmail = rawEmail.trim().toLowerCase();

  if (!normalizedEmail) {
    return {
      valid: false,
      normalizedEmail,
      error: 'Email address is required.',
    };
  }

  if (/\s/.test(normalizedEmail)) {
    return {
      valid: false,
      normalizedEmail,
      error: 'Email address cannot contain spaces.',
    };
  }

  const atIndex = normalizedEmail.indexOf('@');
  if (atIndex <= 0 || atIndex !== normalizedEmail.lastIndexOf('@')) {
    return {
      valid: false,
      normalizedEmail,
      error: 'Please enter a valid real email address.',
    };
  }

  const localPart = normalizedEmail.slice(0, atIndex);
  const domain = normalizedEmail.slice(atIndex + 1);

  if (
    localPart.length > 64 ||
    domain.length > 253 ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..') ||
    domain.includes('..') ||
    !EMAIL_SYNTAX_REGEX.test(normalizedEmail)
  ) {
    return {
      valid: false,
      normalizedEmail,
      error: 'Please enter a valid email address (e.g. name@gmail.com).',
    };
  }

  const domainParts = domain.split('.');
  const tld = domainParts[domainParts.length - 1];
  if (!tld || !TLD_REGEX.test(tld)) {
    return {
      valid: false,
      normalizedEmail,
      error: 'Please enter an email with a valid domain extension (e.g. .com).',
    };
  }

  const suggestedDomain = COMMON_DOMAIN_TYPOS[domain];
  if (suggestedDomain) {
    return {
      valid: false,
      normalizedEmail,
      error: `Invalid email domain. Did you mean ${localPart}@${suggestedDomain}?`,
    };
  }

  if (isBlockedDomain(domain)) {
    return {
      valid: false,
      normalizedEmail,
      error: 'Temporary, disposable, or fake email addresses are not allowed. Please use a real email.',
    };
  }

  return {
    valid: true,
    normalizedEmail,
  };
}

interface DnsJsonResponse {
  Status?: number;
  Answer?: {
    type?: number;
    data?: string;
  }[];
}

async function fetchDnsRecord(domain: string, type: 'MX' | 'A'): Promise<DnsJsonResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DNS_TIMEOUT_MS);

  try {
    const response = await fetch(
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`,
      {
        method: 'GET',
        headers: { Accept: 'application/dns-json' },
        signal: controller.signal,
      }
    );
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as DnsJsonResponse;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies via DNS-over-HTTPS that the email domain actually exists and can receive email.
 * Gracefully falls back when DNS lookup is unreachable/offline.
 */
async function verifyDomainCanReceiveEmail(domain: string): Promise<{ deliverable: boolean; error?: string }> {
  const now = Date.now();
  const cached = dnsCache.get(domain);
  if (cached && now - cached.checkedAt < DNS_CACHE_TTL_MS) {
    return { deliverable: cached.deliverable, error: cached.error };
  }

  const mxResult = await fetchDnsRecord(domain, 'MX');
  if (!mxResult) {
    // DNS endpoint unreachable (offline or blocked) — don't falsely lock out valid users
    return { deliverable: true };
  }

  if (mxResult.Status === 3) {
    const entry: DnsCacheEntry = {
      deliverable: false,
      error: 'This email domain does not exist. Please enter a real email address.',
      checkedAt: now,
    };
    dnsCache.set(domain, entry);
    return { deliverable: false, error: entry.error };
  }

  const mxAnswers = Array.isArray(mxResult.Answer)
    ? mxResult.Answer.filter((ans) => ans.type === 15)
    : [];

  if (mxAnswers.length > 0) {
    // RFC 7505 Null MX ("0 .") explicitly signals the domain accepts no mail
    const hasOnlyNullMx = mxAnswers.every((ans) => {
      const value = (ans.data || '').trim();
      return value === '0 .' || value === '.';
    });

    if (hasOnlyNullMx) {
      const entry: DnsCacheEntry = {
        deliverable: false,
        error: 'This email domain cannot receive emails. Please enter a real email address.',
        checkedAt: now,
      };
      dnsCache.set(domain, entry);
      return { deliverable: false, error: entry.error };
    }

    dnsCache.set(domain, { deliverable: true, checkedAt: now });
    return { deliverable: true };
  }

  // Per RFC 5321, domains without MX records may fall back to an A record
  const aResult = await fetchDnsRecord(domain, 'A');
  if (!aResult) {
    return { deliverable: true };
  }

  const aAnswers = Array.isArray(aResult.Answer)
    ? aResult.Answer.filter((ans) => ans.type === 1)
    : [];

  if (aResult.Status === 0 && aAnswers.length > 0) {
    dnsCache.set(domain, { deliverable: true, checkedAt: now });
    return { deliverable: true };
  }

  const entry: DnsCacheEntry = {
    deliverable: false,
    error: 'No valid mail server found for this email domain. Please use a real email address.',
    checkedAt: now,
  };
  dnsCache.set(domain, entry);
  return { deliverable: false, error: entry.error };
}

/**
 * Full real-email validation: syntax + typo + disposable blocklist + live DNS MX/A verification.
 */
export async function validateRealEmail(rawEmail: string): Promise<EmailValidationResult> {
  const syntaxCheck = validateEmailSyntaxAndDomain(rawEmail);
  if (!syntaxCheck.valid) {
    return syntaxCheck;
  }

  const domain = syntaxCheck.normalizedEmail.split('@')[1];
  const dnsCheck = await verifyDomainCanReceiveEmail(domain);

  if (!dnsCheck.deliverable) {
    return {
      valid: false,
      normalizedEmail: syntaxCheck.normalizedEmail,
      error: dnsCheck.error || 'Please enter a valid real email address.',
    };
  }

  return syntaxCheck;
}
