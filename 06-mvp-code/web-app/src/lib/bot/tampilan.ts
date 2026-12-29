/**
 * Tampilan pesan bot (murni, tanpa database) agar mudah diuji: menu per peran, laporan keseluruhan, bar progres.
 * Logika, RBAC, dan akses data tetap di handlers.ts.
 */
import { LABEL_STATUS, type StatusValidasi } from "../status";
import { waktuWatermark } from "../dates";

export type Role = "ADMIN" | "TIM5R" | "PIC" | "SISWA";
export type Tombol = { id: string; text: string };

/** Cegah teks buatan pengguna merusak format WhatsApp (*tebal*, _miring_, ~coret~, `kode`). */
export const wa = (s: string) => s.replace(/([*_~`])/g, "\u200b$1");

export const IKON: Record<StatusValidasi, string> = { BELUM: "○", MENUNGGU: "⏳", DISETUJUI: "✅", DITOLAK: "❌", TIDAK_DIKERJAKAN: "⛔" };

/** Nama siklus tersimpan "Minggu <tgl>" (awal pekan, bukan hari Minggu): tampilkan tak ambigu. */
export const labelSiklus = (n: string) => n.replace(/^Minggu /, "Pekan mulai ");

export const TOMBOL_MENU: Tombol = { id: "m:menu", text: "🏠 Menu" };
export const TOMBOL_YA_BATAL: Tombol[] = [{ id: "m:ya", text: "✅ Ya, lanjutkan" }, { id: "m:batal", text: "Batal" }];

/** Label tombol quick-reply maksimal 20 karakter; dipotong per karakter (aman untuk emoji). */
export function potong(s: string, n = 20): string {
  const a = [...s];
  return a.length <= n ? s : a.slice(0, n - 1).join("") + "…";
}

// ---------- Menu ----------
const PERAN: Record<Role, string> = { ADMIN: "Admin (Dosen)", TIM5R: "Tim 5R", PIC: "PIC Area", SISWA: "Mahasiswa" };
const TIPS: Record<Role, string> = {
  SISWA: "📸 Lapor piket: cukup kirim foto area yang sudah bersih.",
  PIC: "📸 Lapor piket: kirim foto dengan caption kode area.",
  TIM5R: "👆 Laporan baru masuk langsung dengan tombol Disetujui / Ditolak.",
  ADMIN: "Kirim pengumuman, ketik:\n/siaran isi pesan",
};

export function teksMenu(role: Role, nama: string, info: string | null): string {
  return `👋 Halo, *${wa(nama)}*!\n${PERAN[role]}\n` + (info ? `\n${info}\n` : "") + `\n${TIPS[role]}\n\nSilakan pilih menu di bawah.`;
}

export function tombolMenu(role: Role): Tombol[] {
  const umum: Tombol[] = [{ id: "m:tempat", text: "📍 Daftar Area" }, { id: "m:bantuan", text: "❓ Bantuan" }];
  switch (role) {
    case "TIM5R": return [{ id: "m:antrean", text: "⏳ Antrean Validasi" }, { id: "m:rekap", text: "📊 Laporan Area" }, ...umum];
    case "ADMIN": return [{ id: "m:rekap", text: "📊 Lihat Laporan" }, { id: "m:kjadwal", text: "🗓️ Jadwal" }, { id: "m:tempat", text: "📍 Kelola Area" }, { id: "m:lainnya", text: "⚙️ Lainnya" }, { id: "m:bantuan", text: "❓ Bantuan" }];
    default: return [{ id: "m:jadwal", text: "📅 Jadwal Saya" }, { id: "m:status", text: "📋 Status Area Saya" }, { id: "m:lapor", text: "📸 Cara Lapor" }, ...umum];
  }
}

// ---------- Laporan keseluruhan ----------
export type AreaRingkas = {
  namaTempat: string;
  status: StatusValidasi;
  anggota: string[];
  foto: { pelapor: string; waktuAmbil: Date } | null;
  catatanValidator: string | null;
};

// Yang butuh perhatian ditampilkan lebih dulu
const URUT_AREA: StatusValidasi[] = ["DITOLAK", "MENUNGGU", "TIDAK_DIKERJAKAN", "BELUM", "DISETUJUI"];
const URUT_RINGKASAN: StatusValidasi[] = ["DISETUJUI", "MENUNGGU", "DITOLAK", "BELUM", "TIDAK_DIKERJAKAN"];

function barisArea(t: AreaRingkas): string {
  let detail: string = LABEL_STATUS[t.status];
  if (t.status === "MENUNGGU" && t.foto) detail += `\n${wa(t.foto.pelapor)}, ${waktuWatermark(t.foto.waktuAmbil)}`;
  else if (t.status === "DITOLAK" && t.catatanValidator) detail += `\n“${wa(potong(t.catatanValidator, 60))}”`;
  else if (t.status === "BELUM" || t.status === "TIDAK_DIKERJAKAN") detail += ` · ${t.anggota.length} orang`;
  return `${IKON[t.status]} *${wa(t.namaTempat)}*\n${detail}`;
}

const PER_HALAMAN = 8; // laporan per halaman
const halaman = (jumlah: number, diminta: number, per = PER_HALAMAN) => {
  const total = Math.max(1, Math.ceil(jumlah / per));
  return { total, hal: Math.min(total, Math.max(1, diminta || 1)) };
};

export function tombolHalaman(menu: string, jumlah: number, diminta: number, per = PER_HALAMAN): Tombol[] {
  const { total, hal } = halaman(jumlah, diminta, per);
  return [
    ...(hal < total ? [{ id: `m:${menu}:${hal + 1}`, text: "➡️ Berikutnya" }] : []),
    ...(hal > 1 ? [{ id: `m:${menu}:${hal - 1}`, text: "⬅️ Sebelumnya" }] : []),
    TOMBOL_MENU,
  ];
}

export function teksRekap(namaSiklus: string, tempat: AreaRingkas[], diminta = 1): string {
  const hitung = Object.fromEntries(URUT_RINGKASAN.map((x) => [x, 0])) as Record<StatusValidasi, number>;
  for (const t of tempat) hitung[t.status]++;
  const total = tempat.length;
  const persen = total ? Math.round((hitung.DISETUJUI / total) * 100) : 0;
  const ringkasan = URUT_RINGKASAN.filter((x) => x === "DISETUJUI" || hitung[x] > 0).map((x) => `${IKON[x]} ${LABEL_STATUS[x]}: ${hitung[x]}`);
  const area = [...tempat].sort((a, b) => URUT_AREA.indexOf(a.status) - URUT_AREA.indexOf(b.status) || a.namaTempat.localeCompare(b.namaTempat)).map(barisArea);
  const { total: jml, hal } = halaman(total, diminta);
  return `📊 *Laporan Area*\n${wa(labelSiklus(namaSiklus))}\n\nTingkat disetujui: ${persen}% (${hitung.DISETUJUI} dari ${total} area)\n${ringkasan.join("\n")}\n\n*Halaman ${hal} dari ${jml}*\n\n${area.slice((hal - 1) * PER_HALAMAN, hal * PER_HALAMAN).join("\n\n")}`;
}

// ---------- Daftar area ----------
export type AreaDaftar = { id: string; namaTempat: string; slug: string; kapasitas: number; pic: { nama: string } | null };
const PER_AREA = 5; // satu tombol per area

export function teksTempat(semua: AreaDaftar[], diminta = 1, admin = false): { reply: string; buttons: Tombol[] } {
  const { total, hal } = halaman(semua.length, diminta, PER_AREA);
  const awal = (hal - 1) * PER_AREA, ini = semua.slice(awal, awal + PER_AREA);
  const baris = ini.map((a, i) => `${awal + i + 1}. *${wa(a.namaTempat)}* · ${a.kapasitas} orang` + (a.pic ? `\nPIC: ${wa(a.pic.nama)}` : ""));
  return {
    reply: `📍 *Daftar Area Piket*\nHalaman ${hal} dari ${total}\n\n${baris.join("\n")}\n\nTekan nama area untuk melihat anggota dan status.`,
    buttons: [...ini.map((a) => ({ id: `a:${a.id}`, text: potong(`📍 ${a.namaTempat}`) })), ...(admin && hal === 1 ? [{ id: "p:tambah", text: "➕ Tambah Area" }] : []), ...tombolHalaman("tempat", semua.length, diminta, PER_AREA)],
  };
}
