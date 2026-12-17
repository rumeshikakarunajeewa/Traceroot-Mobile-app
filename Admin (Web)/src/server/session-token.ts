import { SignJWT, jwtVerify } from "jose";

// The cookie only holds the session id. The session row is checked on every request.

export const SESSION_COOKIE = "tr_admin_session";

export interface SessionClaims {
  sid: string;
  sub: string;
  role: string;
}

function secret(): Uint8Array {
  const value = process.env.ADMIN_JWT_SECRET;
  if (!value || value.length < 32) {
    throw new Error("ADMIN_JWT_SECRET must be set to at least 32 characters.");
  }
  return new TextEncoder().encode(value);
}

export function sessionHours(): number {
  const hours = Number(process.env.ADMIN_SESSION_HOURS ?? 12);
  return Number.isFinite(hours) && hours > 0 && hours <= 168 ? hours : 12;
}

export async function signSessionToken(claims: SessionClaims, expiresAt: Date): Promise<string> {
  return new SignJWT({ sid: claims.sid, role: claims.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setIssuer("traceroot-admin")
    .setAudience("traceroot-admin")
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(secret());
}

export async function verifySessionToken(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), {
      issuer: "traceroot-admin",
      audience: "traceroot-admin",
      algorithms: ["HS256"],
    });
    if (typeof payload.sid !== "string" || typeof payload.sub !== "string") return null;
    return { sid: payload.sid, sub: payload.sub, role: String(payload.role ?? "viewer") };
  } catch {
    return null;
  }
}
