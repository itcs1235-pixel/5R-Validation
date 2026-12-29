// Impor daftar mahasiswa (Excel "5R JUMAT") dan area piket (PDF "Jadwal Piket") sebagai data awal.
// Idempoten (upsert). Semua nomor WhatsApp = nomor dummy 08123456789. Dijalankan bila SEED_DATA=true.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { slugify } from "../src/lib/slug";
import { normalizePhone } from "../src/lib/phone";

const prisma = new PrismaClient();
const DUMMY_WA = normalizePhone("08123456789")!; // 628123456789
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(__dirname, "data", f), "utf8"));

async function main() {
  if (process.env.SEED_DATA !== "true") { console.log("seed-data: SEED_DATA!=true, dilewati"); return; }
  // kata sandi awal mahasiswa: dari SEED_PASSWORD, bila kosong acak (akun baru wajib direset admin)
  const pass = process.env.SEED_PASSWORD || crypto.randomBytes(18).toString("base64url");
  const passwordHash = await bcrypt.hash(pass, 10);

  const mhs: { tingkat: number; kelas: string; kode: string; noAbsen: number; nama: string }[] = read("mahasiswa.json");
  let n = 0;
  for (const m of mhs) {
    const email = `${m.kode.toLowerCase()}${String(m.noAbsen).padStart(2, "0")}@mahasiswa.5r.local`;
    await prisma.user.upsert({
      where: { email },
      update: { nama: m.nama, kelas: m.kelas, tingkat: m.tingkat, noAbsen: m.noAbsen }, // nomor WA yang sudah diubah admin tidak ditimpa
      create: { nama: m.nama, email, passwordHash, role: "SISWA", kelas: m.kelas, tingkat: m.tingkat, noAbsen: m.noAbsen, noWhatsapp: DUMMY_WA },
    });
    n++;
  }
  const areas: { nama: string; kapasitas: number; picDosen?: string }[] = read("area.json");
  for (const a of areas) {
    const slug = slugify(a.nama);
    await prisma.tempatPiket.upsert({
      where: { slug },
      update: { namaTempat: a.nama, kapasitas: a.kapasitas, picDosen: a.picDosen ?? null },
      create: { namaTempat: a.nama, slug, kapasitas: a.kapasitas, picDosen: a.picDosen ?? null },
    });
  }
  console.log(`seed-data: ${n} mahasiswa, ${areas.length} area${process.env.SEED_PASSWORD ? "" : " (kata sandi mahasiswa acak; set SEED_PASSWORD bila perlu login)"}`);
}
main().catch((e) => { console.error("seed-data gagal:", e.message); }).finally(() => prisma.$disconnect());
