import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash("password123", 10); // GANTI di produksi
  await prisma.user.upsert({ where: { email: "admin@sekolah.id" }, update: {},
    create: { nama: "Admin Piket", email: "admin@sekolah.id", passwordHash: hash, role: "ADMIN", noWhatsapp: "6281111111111" } });
  await prisma.user.upsert({ where: { email: "tim5r@sekolah.id" }, update: {},
    create: { nama: "Tim 5R (Pataka)", nis: "T001", email: "tim5r@sekolah.id", passwordHash: hash, role: "TIM5R", noWhatsapp: "6283333333333" } });
  const pic = await prisma.user.upsert({ where: { email: "pic1@sekolah.id" }, update: {},
    create: { nama: "Budi (PIC)", nis: "P001", email: "pic1@sekolah.id", passwordHash: hash, role: "PIC", noWhatsapp: "6282222222222" } });
  for (let i = 1; i <= 8; i++) {
    await prisma.user.upsert({ where: { email: `siswa${i}@sekolah.id` }, update: {},
      create: { nama: `Siswa ${i}`, nis: `S00${i}`, email: `siswa${i}@sekolah.id`, passwordHash: hash, role: "SISWA", kelas: "XI-RPL-1" } });
  }
  for (const [nama, slug, kap] of [["Kantin", "kantin", 3], ["Lab Komputer", "lab-komputer", 3], ["Perpustakaan", "perpustakaan", 3]] as const) {
    await prisma.tempatPiket.upsert({ where: { slug }, update: {}, create: { namaTempat: nama, slug, kapasitas: kap, picId: pic.id } });
  }
}
main().finally(() => prisma.$disconnect());
