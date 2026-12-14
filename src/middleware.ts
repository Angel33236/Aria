import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isMissingAuthSession } from "@/lib/supabase/auth-errors";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";

function copyCookies(source: NextResponse, destination: NextResponse) {
  source.cookies.getAll().forEach((cookie) => destination.cookies.set(cookie));
  return destination;
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    if (request.nextUrl.pathname.startsWith("/admin") || request.nextUrl.pathname.startsWith("/mi-cuenta")) {
      return NextResponse.redirect(new URL("/iniciar-sesion", request.url));
    }
    return response;
  }

  const supabase = createServerClient(url, key, {
    cookieOptions: supabaseCookieOptions,
    auth: {
      autoRefreshToken: false,
      persistSession: true,
      detectSessionInUrl: false,
    },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });
  const { data: { user }, error } = await supabase.auth.getUser();
  const isPrivateRoute = request.nextUrl.pathname.startsWith("/admin")
    || request.nextUrl.pathname.startsWith("/mi-cuenta");

  if (error && !isMissingAuthSession(error) && isPrivateRoute) {
    console.error("No se pudo validar la sesión de Supabase:", error.message);
    return NextResponse.json({ error: "No se pudo validar la sesión. Inténtalo de nuevo en unos instantes." }, { status: 503 });
  }

  if (isPrivateRoute && !user) {
    const loginUrl = new URL("/iniciar-sesion", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname);
    return copyCookies(response, NextResponse.redirect(loginUrl));
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
