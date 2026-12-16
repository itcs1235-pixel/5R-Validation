import type { TempatPiket } from "@prisma/client";
import { prisma } from "../prisma";
import { HttpError } from "../errors";
import { slugify } from "../slug";
import { parseKapasitas } from "../validate";
export { parseKapasitas };

export type TempatMatch = { one?: TempatPiket; many?: TempatPiket[] };

/** Slug unik tanpa race: coba, bila bentrok (P2002) naikkan sufiks. Sebelumnya cek-lalu-buat (rawan balapan). */
export async function createTempat(i: { nama: string; kapasitas: number; deskripsi?: string | null; picId?: string | null }) {
  const base = slugify(i.nama) || "tempat";
  for (let n = 1; n <= 20; n++) {
    try {
      return await prisma.tempatPiket.create({
        data: { namaTempat: i.nama, slug: n === 1 ? base : `${base}-${n}`, kapasitas: i.kapasitas, deskripsi: i.deskripsi ?? null, picId: i.picId ?? null },
      });
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e;
    }
  }
  throw new HttpError(409, "Gagal membuat kode tempat yang unik");
}

/** Cari tempat: cocok persis lewat indeks unik dulu; baru pencarian sebagian (tanpa memuat semua tempat). */
export async function findTempat(q: string): Promise<TempatMatch> {
  const s = slugify(q).slice(0, 60); // hanya [a-z0-9-] -> aman dipakai di `contains`
  if (!s) return {};
  const exact = await prisma.tempatPiket.findFirst({ where: { slug: s, isActive: true } });
  if (exact) return { one: exact };
  const part = await prisma.tempatPiket.findMany({ where: { isActive: true, slug: { contains: s } }, orderBy: { slug: "asc" }, take: 10 });
  if (part.length === 1) return { one: part[0] };
  return part.length ? { many: part } : {};
}
