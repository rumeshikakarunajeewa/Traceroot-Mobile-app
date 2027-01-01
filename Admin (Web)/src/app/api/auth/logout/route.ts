import { NextResponse, type NextRequest } from "next/server";
import { logout } from "@/server/auth";
import { SESSION_COOKIE } from "@/server/session-token";

function getExpectedHost(request: NextRequest): string {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    .trim();
  const host = request.headers.get("host")?.trim();
  return forwardedHost || host || request.nextUrl.host;
}

function isAllowedOrigin(request: NextRequest): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    return false;
  }

  const expectedHost = getExpectedHost(request);
  const originHeader = request.headers.get("origin");

  if (originHeader) {
    try {
      const parsedOrigin = new URL(originHeader);
      if (expectedHost && parsedOrigin.host !== expectedHost) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      const parsedReferer = new URL(refererHeader);
      if (expectedHost && parsedReferer.host !== expectedHost) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  return true;
}

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-site logout request blocked." },
      {
        status: 403,
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  }

  try {
    await logout();
  } catch {
    // Still clear the browser cookie and redirect even if DB revocation failed.
    console.warn("[logout] Database session revocation failed.");
  }

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";

  const res = NextResponse.redirect(loginUrl, { status: 303 });
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Pragma", "no-cache");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  return res;
}