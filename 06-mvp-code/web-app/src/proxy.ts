import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

// Lapisan 1 (cepat, dari JWT): proteksi halaman. Lapisan 2 yang SEBENARNYA mengamankan data:
// setiap API memanggil requireUser() yang memverifikasi ulang role/isActive ke database.
export default withAuth(
  function proxy(req) {
    const role = req.nextauth.token?.role as string | undefined;
    const p = req.nextUrl.pathname;
    if (p.startsWith("/admin") && role !== "ADMIN") return NextResponse.redirect(new URL("/login", req.url));
    if (p.startsWith("/tim5r") && role !== "TIM5R" && role !== "ADMIN") return NextResponse.redirect(new URL("/login", req.url));
  },
  { pages: { signIn: "/login" }, callbacks: { authorized: ({ token }) => !!token } }
);

export const config = { matcher: ["/admin/:path*", "/tim5r/:path*"] };
