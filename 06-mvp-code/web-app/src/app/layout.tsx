import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Piket Harian Sekolah" };

const menu = [["/jadwal", "Jadwal"], ["/tim5r/validasi", "Validasi"], ["/tim5r/jadwal", "Kelola Jadwal"], ["/admin/tempat-piket", "Tempat"], ["/admin/anggota", "Anggota"]];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className="min-h-screen flex flex-col">
        <header className="situs-header">
          <div className="max-w-5xl mx-auto px-6 py-5">
            <p className="text-xs uppercase tracking-[.25em] text-[#d9c59a]">Sistem Jadwal dan Validasi</p>
            <p className="text-2xl" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>Piket Harian Sekolah</p>
          </div>
        </header>
        <nav className="situs-nav" aria-label="Menu utama">
          <div className="max-w-5xl mx-auto px-3 flex flex-wrap">
            {menu.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
            <a href="/login" className="ml-auto">Masuk</a>
          </div>
        </nav>
        <main className="max-w-5xl w-full mx-auto p-6 flex-1">{children}</main>
        <footer className="situs-footer text-center text-xs text-slate-500 py-4 border-t border-[#d6d3cb]">Piket Harian · Sekolah</footer>
      </body>
    </html>
  );
}
