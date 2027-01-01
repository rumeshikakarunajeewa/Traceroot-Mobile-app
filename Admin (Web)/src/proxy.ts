import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/server/session-token";

const MAX_NEXT_LENGTH = 512;

function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

function sanitizeNextPath(pathname: string, search: string): string | null {
  const combined = `${pathname}${search}`;
  if (!combined || combined === "/") return null;
  if (combined.length > MAX_NEXT_LENGTH) return null;
  if (
    !combined.startsWith("/") ||
    combined.startsWith("//") ||
    combined.startsWith("/\\")
  ) {
    return null;
  }
  if (pathname === "/login" || pathname.startsWith("/login/")) {
    return null;
  }
  return combined;
}

function clearInvalidCookie(
  request: NextRequest,
  response: NextResponse,
): void {
  if (request.cookies.has(SESSION_COOKIE)) {
    response.cookies.set(SESSION_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
}

// Quick cookie check only. The real session check happens in server/auth.ts.
export async function proxy(request: NextRequest) {
  const claims = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
  );
  if (claims) {
    return applySecurityHeaders(NextResponse.next());
  }

  if (request.nextUrl.pathname.startsWith("/api/")) {
    const res = NextResponse.json(
      { error: "Not signed in." },
      {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      },
    );
    clearInvalidCookie(request, res);
    return applySecurityHeaders(res);
  }

  const url = request.nextUrl.clone();
  const safeNext = sanitizeNextPath(
    request.nextUrl.pathname,
    request.nextUrl.search,
  );
  url.pathname = "/login";
  url.search = safeNext ? `?next=${encodeURIComponent(safeNext)}` : "";

  const res = NextResponse.redirect(url);
  clearInvalidCookie(request, res);
  return applySecurityHeaders(res);
}

export const config = {
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};