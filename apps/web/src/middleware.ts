import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";

const PROTECTED_PREFIXES = ["/app", "/onboarding", "/admin", "/mfa"] as const;
const AUTH_PAGES = ["/sign-in", "/sign-up"] as const;

function buildCsp(nonce: string): string {
  let supabaseHost = "";
  try {
    supabaseHost = new URL(publicEnv.supabaseUrl).host;
  } catch {
    supabaseHost = "";
  }

  return [
    "default-src 'self'",
    // Next.js applies the nonce to its own scripts and the inline bootstrap.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${supabaseHost ? ` https://${supabaseHost} wss://${supabaseHost}` : ""}`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
}

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function middleware(request: NextRequest) {
  // Development uses eval and websockets the strict policy would block. The
  // policy is enforced on production builds, including `next start` locally.
  const nonce =
    process.env.NODE_ENV === "production"
      ? Buffer.from(crypto.randomUUID()).toString("base64")
      : "";
  if (nonce) request.headers.set("x-nonce", nonce);

  // NEXT_PUBLIC_* values are inlined at build time. If the build ran before the
  // environment was configured they are empty, and throwing here would 500 every
  // route including the marketing site. Degrade instead of taking the site down.
  if (!publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) {
    const pathname = request.nextUrl.pathname;
    if (matchesPrefix(pathname, PROTECTED_PREFIXES)) {
      return NextResponse.redirect(new URL("/sign-in", request.url));
    }
    const response = NextResponse.next({ request });
    if (nonce) response.headers.set("Content-Security-Policy", buildCsp(nonce));
    return response;
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // IMPORTANT: getUser() validates the JWT with the Auth server. Do not replace
  // this with getSession(), which trusts the cookie without verification.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  if (!user && matchesPrefix(pathname, PROTECTED_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = "";
    if (matchesPrefix(pathname, ["/app", "/admin"])) {
      url.searchParams.set("next", pathname);
    }
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }
    return redirect;
  }

  if (user && matchesPrefix(pathname, ["/app", "/admin", "/onboarding"])) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(
      session?.access_token,
    );
    response.headers.set(
      "x-mfa-debug",
      `session=${session ? "yes" : "no"};current=${assurance?.currentLevel ?? "?"};next=${assurance?.nextLevel ?? "?"}`,
    );

    if (assurance?.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
      const url = request.nextUrl.clone();
      url.pathname = "/mfa";
      url.search = "";
      url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
      const redirect = NextResponse.redirect(url);
      for (const cookie of response.cookies.getAll()) {
        redirect.cookies.set(cookie);
      }
      return redirect;
    }
  }

  if (user && matchesPrefix(pathname, AUTH_PAGES)) {
    const redirect = NextResponse.redirect(new URL("/app", request.url));
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }
    return redirect;
  }

  if (nonce) {
    response.headers.set("Content-Security-Policy", buildCsp(nonce));
  }
  return response;
}

export const config = {
  matcher: [
    /*
     * Run on everything except static assets and image optimisation. Auth pages
     * are included so signed-in users are redirected away from them.
     */
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|robots.txt|sitemap.xml|brand/|.*\\.(?:svg|png|jpg|jpeg|webp|avif|woff2?)$).*)",
  ],
};
