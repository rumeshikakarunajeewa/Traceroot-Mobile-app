import { SignJWT, jwtVerify } from "jose";

// The cookie only holds the session id. The session row is checked on every request.

export const SESSION_COOKIE = "tr_admin_session";

const ALLOWED_ROLES = new Set(["super_admin", "admin", "viewer"]);
const MAX_TOKEN_LENGTH = 4096;
const PLACEHOLDER_SECRET_PATTERNS = [
  "replace-with-",
  "changeme",
  "your-secret",
  "example-secret",
];

export interface SessionClaims {
  sid: string;
  sub: string;
  role: string;
}

function secret(): Uint8Array {
  const value = process.env.ADMIN_JWT_SECRET?.trim();
  if (!value || value.length < 32) {
    throw new Error("ADMIN_JWT_SECRET must be set to at least 32 characters.");
  }

  const lower = value.toLowerCase();
  if (PLACEHOLDER_SECRET_PATTERNS.some((pattern) => lower.includes(pattern))) {
    throw new Error(
      "ADMIN_JWT_SECRET is still using a placeholder value. Generate a real random secret.",
    );
  }

  if (new Set(value).size < 8) {
    throw new Error(
      "ADMIN_JWT_SECRET is too weak. Use a high-entropy random secret.",
    );
  }

  return new TextEncoder().encode(value);
}

function isValidClaimId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= 128
  );
}

export function sessionHours(): number {
  const hours = Number(process.env.ADMIN_SESSION_HOURS ?? 12);
  return Number.isFinite(hours) && hours > 0 && hours <= 168 ? hours : 12;
}

export async function signSessionToken(
  claims: SessionClaims,
  expiresAt: Date,
): Promise<string> {
  if (!isValidClaimId(claims.sid) || !isValidClaimId(claims.sub)) {
    throw new Error("Session claims must include valid sid and sub values.");
  }

  if (!ALLOWED_ROLES.has(claims.role)) {
    throw new Error(`Unsupported admin session role: ${claims.role}`);
  }

  if (
    !(expiresAt instanceof Date) ||
    Number.isNaN(expiresAt.getTime()) ||
    expiresAt.getTime() <= Date.now()
  ) {
    throw new Error("Session expiration must be a valid future date.");
  }

  return new SignJWT({ sid: claims.sid, role: claims.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setJti(globalThis.crypto.randomUUID())
    .setIssuer("traceroot-admin")
    .setAudience("traceroot-admin")
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(secret());
}

export async function verifySessionToken(
  token: string | undefined,
): Promise<SessionClaims | null> {
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  if (token.split(".").length !== 3) return null;

  try {
    const { payload } = await jwtVerify(token, secret(), {
      issuer: "traceroot-admin",
      audience: "traceroot-admin",
      algorithms: ["HS256"],
      clockTolerance: 5,
    });

    if (!isValidClaimId(payload.sid) || !isValidClaimId(payload.sub)) {
      return null;
    }

    if (typeof payload.role !== "string" || !ALLOWED_ROLES.has(payload.role)) {
      return null;
    }

    return {
      sid: payload.sid,
      sub: payload.sub,
      role: payload.role,
    };
  } catch {
    return null;
  }
}