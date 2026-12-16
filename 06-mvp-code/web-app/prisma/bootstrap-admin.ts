// Membuat akun ADMIN pertama bila belum ada satu pun akun ber-role ADMIN.
// Butuh ADMIN_EMAIL dan ADMIN_PASSWORD (env). Tidak melakukan apa pun bila sudah ada pengguna.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const pass = process.env.ADMIN_PASSWORD;
  if (!email || !pass) { console.log("bootstrap-admin: ADMIN_EMAIL/ADMIN_PASSWORD belum diisi, dilewati"); return; }
  if ((await prisma.user.count({ where: { role: "ADMIN" } })) > 0) { console.log("bootstrap-admin: sudah ada admin, dilewati"); return; }
  if (pass.length < 8) throw new Error("ADMIN_PASSWORD minimal 8 karakter");
  await prisma.user.create({ data: {
    nama: process.env.ADMIN_NAMA?.trim() || "Admin 5R", email, role: "ADMIN",
    passwordHash: await bcrypt.hash(pass, 10), noWhatsapp: process.env.ADMIN_WHATSAPP?.trim() || null,
  } });
  console.log("bootstrap-admin: akun admin dibuat:", email);
}
main().catch((e) => { console.error(e.message); }).finally(() => prisma.$disconnect());
