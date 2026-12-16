import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Jadwal 5R Sekolah" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className="bg-slate-50 text-slate-900">
        <nav className="bg-emerald-700 text-white px-6 py-3 flex gap-6 text-sm font-medium">
          <a href="/jadwal">Jadwal</a>
          <a href="/tim5r/validasi">Validasi 5R</a>
          <a href="/admin/tempat-piket">Tempat</a>
          <a href="/admin/anggota">Anggota</a>
          <a href="/login" className="ml-auto">Login</a>
        </nav>
        <main className="max-w-5xl mx-auto p-6">{children}</main>
      </body>
    </html>
  );
}
