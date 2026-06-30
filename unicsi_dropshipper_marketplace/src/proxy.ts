import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

type AppRole = "ADMIN" | "RESELLER" | "KEY_ACCOUNT_MANAGER";

const ROLE_HOME: Record<AppRole, string> = {
  ADMIN: "/admin/dashboard",
  RESELLER: "/marketplace",
  KEY_ACCOUNT_MANAGER: "/kam/dashboard",
};

const ROLE_PREFIX: Record<AppRole, string> = {
  ADMIN: "/admin",
  RESELLER: "/marketplace",
  KEY_ACCOUNT_MANAGER: "/kam",
};

const DEV_MODE =
  process.env.NEXT_ENV === "DEVELOPMENT" || process.env.NODE_ENV !== "production";

const normalizePathname = (pathname: string) => {
  if (pathname.startsWith("/admin/admin/")) {
    return pathname.replace("/admin/admin/", "/admin/");
  }
  if (pathname === "/admin/admin") {
    return "/admin";
  }
  if (pathname.startsWith("/marketplace/marketplace/")) {
    return pathname.replace("/marketplace/marketplace/", "/marketplace/");
  }
  if (pathname === "/marketplace/marketplace") {
    return "/marketplace";
  }
  if (pathname.startsWith("/kam/kam/")) {
    return pathname.replace("/kam/kam/", "/kam/");
  }
  if (pathname === "/kam/kam") {
    return "/kam";
  }
  return pathname;
};

const isDocumentNavigation = (req: NextRequest) => {
  const dest = req.headers.get("sec-fetch-dest");
  if (dest && dest !== "empty") return dest === "document";

  const accept = req.headers.get("accept") || "";
  return accept.includes("text/html");
};

const loginResponse = (req: NextRequest, pathname: string) => {
  const loginUrl = new URL("/auth/login", req.url);
  loginUrl.searchParams.set("next", pathname);

  if (isDocumentNavigation(req)) {
    return NextResponse.redirect(loginUrl);
  }

  const rewriteUrl = req.nextUrl.clone();
  rewriteUrl.pathname = "/auth/login";
  rewriteUrl.searchParams.set("next", pathname);
  return NextResponse.rewrite(rewriteUrl);
};

const decodeRoleFromCookie = (
  rawRole: string | undefined,
): AppRole | null => {
  const normalized = String(rawRole || "").trim().toUpperCase();
  if (
    normalized === "ADMIN" ||
    normalized === "RESELLER" ||
    normalized === "KEY_ACCOUNT_MANAGER"
  ) {
    return normalized;
  }
  return null;
};

const decodeRoleFromToken = async (
  accessToken: string | undefined,
): Promise<AppRole | null> => {
  if (!accessToken) return null;
  if (!process.env.JWT_ACCESS_SECRET) return null;

  try {
    const secret = new TextEncoder().encode(process.env.JWT_ACCESS_SECRET);
    const { payload } = await jwtVerify(accessToken, secret);
    const role = String(payload?.role || "").toUpperCase();
    if (role === "ADMIN" || role === "RESELLER" || role === "KEY_ACCOUNT_MANAGER") {
      return role;
    }
    return null;
  } catch {
    return null;
  }
};

const getHomeByRole = (role: AppRole | null) => (role ? ROLE_HOME[role] : null);

const getExpectedPrefix = (role: AppRole | null) => (role ? ROLE_PREFIX[role] : null);

export async function proxy(req: NextRequest) {
  const originalPath = req.nextUrl.pathname;
  const pathname = normalizePathname(originalPath);
  const accessToken = req.cookies.get("access_token")?.value;
  const hasAccessToken = Boolean(accessToken);
  const roleFromCookie = hasAccessToken
    ? decodeRoleFromCookie(req.cookies.get("user_role")?.value)
    : null;

  if (pathname !== originalPath) {
    const url = req.nextUrl.clone();
    url.pathname = pathname;
    return NextResponse.redirect(url);
  }

  let role = roleFromCookie;
  if (!role && hasAccessToken) {
    role = await decodeRoleFromToken(accessToken);
  }

  if (pathname === "/admin") {
    return NextResponse.redirect(new URL("/admin/dashboard", req.url));
  }
  if (pathname === "/kam") {
    return NextResponse.redirect(new URL("/kam/dashboard", req.url));
  }

  if (pathname === "/") {
    const home = getHomeByRole(role);
    if (home) {
      return NextResponse.redirect(new URL(home, req.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/auth")) {
    const home = getHomeByRole(role);
    if (home) {
      return NextResponse.redirect(new URL(home, req.url));
    }
    return NextResponse.next();
  }

  const isProtected =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/marketplace") ||
    pathname.startsWith("/kam");

  if (!isProtected) {
    return NextResponse.next();
  }

  if (!hasAccessToken) {
    return loginResponse(req, pathname);
  }

  if (!role) {
    if (DEV_MODE) {
      return NextResponse.next();
    }
    return loginResponse(req, pathname);
  }

  const expectedPrefix = getExpectedPrefix(role);
  if (expectedPrefix && !pathname.startsWith(expectedPrefix)) {
    if (roleFromCookie && hasAccessToken) {
      const verifiedRole = await decodeRoleFromToken(accessToken);
      const verifiedPrefix = getExpectedPrefix(verifiedRole);
      if (verifiedPrefix && pathname.startsWith(verifiedPrefix)) {
        return NextResponse.next();
      }
    }

    if (DEV_MODE) {
      return NextResponse.next();
    }
    return loginResponse(req, pathname);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/admin/:path*",
    "/marketplace/:path*",
    "/kam/:path*",
    "/auth/:path*",
  ],
};
