import { NextResponse } from "next/server";

const protectedUserPaths = [
  "/dashboard",
  "/routine",
  "/progress",
  "/profile",
  "/capture",
  "/what-if",
  "/history",
  "/onboarding",
  "/welcome",
  "/share",
  "/leaderboard",
  "/products",
  "/reports",
];

const authPaths = [
  "/sign-in",
  "/sign-up",
  "/start",
];

function buildCsp(nonce) {
  // Dev-mode React/Turbopack HMR uses eval() for debugging (stack remapping,
  // fast refresh); production React never calls eval(), so this is dev-only.
  const scriptSrc = process.env.NODE_ENV === "production"
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`
    : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`;

  return [
    "default-src 'self'",
    scriptSrc,
    // Without this, worker-src falls back to script-src, whose 'strict-dynamic'
    // ignores 'self' per the CSP3 spec — that would silently block
    // navigator.serviceWorker.register() (public/service-worker.js).
    "worker-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    // lh3.googleusercontent.com serves the profile photo Google OAuth
    // accounts sign in with (user.photoURL) — without it here, every <img>
    // rendering a Google avatar is silently blocked by the browser.
    "img-src 'self' https://res.cloudinary.com https://yce-us.s3-accelerate.amazonaws.com https://lh3.googleusercontent.com data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://api.cloudinary.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Prod only: on a plain-http LAN dev URL this rewrites every CSS/JS request
    // to https:// and the page loads as bare HTML with no styles.
    ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export async function proxy(request) {
  const { pathname } = request.nextUrl;
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);

  const withCsp = (response) => {
    response.headers.set("Content-Security-Policy", csp);
    return response;
  };

  // Protect Admin routes
  if (pathname.startsWith("/admin") && !pathname.startsWith("/admin/login")) {
    const adminSession = request.cookies.get("admin-session")?.value || request.cookies.get("admin_session")?.value;
    if (!adminSession) {
      const loginUrl = new URL("/admin/login", request.url);
      return withCsp(NextResponse.redirect(loginUrl));
    }
  }

  // Protect User routes
  const isProtectedUserPath = protectedUserPaths.some((p) => pathname.startsWith(p));
  const sessionCookieNames = [
    "authjs.session-token",
    "__Secure-authjs.session-token",
    "next-auth.session-token",
    "__Secure-next-auth.session-token",
  ];
  const session = request.cookies
    .getAll()
    .find(
      (c) =>
        sessionCookieNames.some((n) => c.name === n || c.name.startsWith(`${n}.`)) &&
        Boolean(c.value)
    )?.value;

  if (isProtectedUserPath) {
    if (!session) {
      const signInUrl = new URL("/sign-in", request.url);
      signInUrl.searchParams.set("redirect", pathname);
      return withCsp(NextResponse.redirect(signInUrl));
    }
  }

  // If already logged in, redirect away from auth pages to dashboard
  const isAuthPath = authPaths.some((p) => pathname === p || pathname.startsWith(p + "/"));
  // The marketing home page is for visitors; signed-in users land on their
  // dashboard (an expired cookie still gets bounced to sign-in from there).
  if ((isAuthPath || pathname === "/") && session) {
    return withCsp(NextResponse.redirect(new URL("/dashboard", request.url)));
  }

  return withCsp(NextResponse.next({ request: { headers: requestHeaders } }));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};
