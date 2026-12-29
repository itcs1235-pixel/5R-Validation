/**
 * Helper tes integrasi (butuh PostgreSQL sungguhan). Dilewati otomatis bila DATABASE_URL_TEST kosong, sehingga `npm test` biasa tetap jalan.
 * Persiapan: DATABASE_URL_TEST=postgresql://... npx prisma db push   (jalankan terhadap DB uji, JANGAN DB produksi)
 *            DATABASE_URL_TEST=postgresql://... npm run test:integration
 * Setiap tes MENGOSONGKAN seluruh tabel di DB uji.
 */
import { PrismaClient } from "@prisma/client";

// Tes bot tidak boleh bergantung pada hari dijalankan: semua hari aktif, libur hanya dari tabel hari_libur
process.env.BOT_HARI_AKTIF ??= "0,1,2,3,4,5,6";
export const hasDb = !!process.env.DATABASE_URL_TEST;
export const skip = hasDb ? false : "DATABASE_URL_TEST kosong (tes integrasi dilewati)";
export const queries = { n: 0 };

type Hook = { $on: (e: "query", cb: () => void) => void };

export async function setup(): Promise<PrismaClient> {
  const url = process.env.DATABASE_URL_TEST!;
  const log = [{ emit: "event", level: "query" }];
  let client: PrismaClient;
  if (process.env.PRISMA_TEST_ADAPTER === "pg") {
    // Hanya untuk lingkungan tanpa engine Rust (Prisma 6 client engine + driver adapter). Kode aplikasi tidak berubah.
    const mod = "@prisma/adapter-pg";
    const { PrismaPg } = await import(mod);
    client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }), log } as never);
  } else {
    client = new PrismaClient({ datasources: { db: { url } }, log } as never);
  }
  (client as unknown as Hook).$on("query", () => { queries.n++; });
  // src/lib/prisma.ts memakai instance global ini -> modul aplikasi memakai koneksi uji yang sama
  (globalThis as unknown as { prisma?: PrismaClient }).prisma = client;
  return client;
}

export const reset = (p: PrismaClient) =>
  p.$executeRawUnsafe('TRUNCATE "hari_libur","tanda_anggota","validasi","keputusan_validasi","foto_bukti","jadwal_anggota","riwayat_penempatan","siklus_jadwal","tempat_piket","users" CASCADE');

export const mkUser = (p: PrismaClient, o: { nama: string; role?: "ADMIN" | "TIM5R" | "PIC" | "SISWA"; wa?: string; nis?: string; isActive?: boolean }) =>
  p.user.create({ data: { nama: o.nama, email: `${o.nama.toLowerCase().replace(/\W+/g, "")}@t.id`, passwordHash: "x", role: o.role ?? "SISWA", noWhatsapp: o.wa ?? null, nis: o.nis ?? null, isActive: o.isActive ?? true } });

export async function mkSiswa(p: PrismaClient, n: number) {
  await p.user.createMany({ data: Array.from({ length: n }, (_, i) => ({ nama: `Siswa ${i}`, email: `s${i}@t.id`, passwordHash: "x", role: "SISWA" as const, nis: `S${i}` })) });
  return p.user.findMany({ where: { role: "SISWA" }, orderBy: { nis: "asc" } });
}

export async function mkTempat(p: PrismaClient, n: number, kapasitas: number, picId?: string) {
  await p.tempatPiket.createMany({ data: Array.from({ length: n }, (_, i) => ({ namaTempat: `Tempat ${i}`, slug: `tempat-${i}`, kapasitas, picId: picId ?? null })) });
  return p.tempatPiket.findMany({ orderBy: { slug: "asc" } });
}

export const mkSiklus = (p: PrismaClient, adminId: string, nama: string, status: "DRAFT" | "ACTIVE" | "CLOSED" = "DRAFT") =>
  p.siklusJadwal.create({ data: { namaSiklus: nama, tanggalMulai: new Date("2026-11-02"), tanggalSelesai: new Date("2026-11-08"), status, dibuatOlehId: adminId } });
