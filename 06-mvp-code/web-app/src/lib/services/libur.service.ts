import { prisma } from "@/lib/prisma";
import { HttpError } from "@/lib/errors";
import { adalahLibur, tanggalValid, tanggalWIB } from "@/lib/libur";

/** Status libur hari ini (WIB): akhir pekan di luar hari aktif, atau tanggal yang didaftarkan Admin. */
export async function statusLibur(now: Date = new Date()): Promise<{ libur: boolean; keterangan: string | null }> {
  const ymd = tanggalWIB(now);
  const row = await prisma.hariLibur.findUnique({ where: { tanggal: ymd } });
  if (row) return { libur: true, keterangan: row.keterangan };
  return adalahLibur(ymd, new Set()) ? { libur: true, keterangan: "Akhir pekan" } : { libur: false, keterangan: null };
}

export async function daftarLiburMendatang() {
  return prisma.hariLibur.findMany({ where: { tanggal: { gte: tanggalWIB() } }, orderBy: { tanggal: "asc" }, take: 15 });
}

export async function tambahLibur(tanggal: string, keterangan: string | null) {
  if (!tanggalValid(tanggal)) throw new HttpError(400, "Tanggal tidak valid. Format: YYYY-MM-DD, contoh 2026-12-25");
  return prisma.hariLibur.upsert({ where: { tanggal }, update: { keterangan }, create: { tanggal, keterangan } });
}

export async function hapusLibur(tanggal: string) {
  const r = await prisma.hariLibur.deleteMany({ where: { tanggal } });
  if (!r.count) throw new HttpError(404, "Tanggal itu tidak ada di daftar libur");
}
