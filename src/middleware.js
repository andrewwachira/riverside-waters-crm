import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import authConfig from "@/auth/config";

// Next.js only runs middleware from src/middleware.js (the old src/auth/middleware.js
// was never picked up, so nothing was protected on the server).
const { auth } = NextAuth(authConfig);

// API routes that must work without an admin session
const PUBLIC_API = [
  "/api/auth",                     // Auth.js sign-in / sign-out / session
  "/api/cron",                     // Vercel cron, checks CRON_SECRET itself
  "/api/queue-processor",          // Vercel cron, checks CRON_SECRET itself
  "/api/uploadthing",              // UploadThing callbacks come from their servers; uploads check the session in core.js
  "/api/system/getLoginDefaults",  // read by the sign-up page before anyone is signed in
];

// Pages a signed-in admin has no reason to see
const GUEST_ONLY = ["/accounts/signIn", "/accounts/signUp"];

const matches = (pathname, prefix) => pathname === prefix || pathname.startsWith(prefix + "/");

export default auth((req) => {
  const { pathname, search, origin } = req.nextUrl;
  const signedIn = !!req.auth?.user;

  if (pathname.startsWith("/api")) {
    if (PUBLIC_API.some((p) => matches(pathname, p))) return NextResponse.next();
    if (!signedIn) {
      return NextResponse.json({ error: "Admin Login required" }, { status: 401 });
    }
    return NextResponse.next();
  }

  if (matches(pathname, "/dashboard") && !signedIn) {
    const url = new URL("/accounts/signIn", origin);
    url.searchParams.set("callbackUrl", pathname + search); // come back here after signing in
    return NextResponse.redirect(url);
  }

  if (signedIn && GUEST_ONLY.includes(pathname)) {
    // The sign-in page reloads itself after logging in, so honour the page the admin
    // was originally sent from (dashboard paths only, never another site)
    const callbackUrl = req.nextUrl.searchParams.get("callbackUrl");
    const target = callbackUrl && /^\/dashboard(\/|\?|$)/.test(callbackUrl) ? callbackUrl : "/dashboard";
    return NextResponse.redirect(new URL(target, origin));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/dashboard/:path*", "/accounts/:path*", "/api/:path*"],
};
