import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { route, readJson } from "@/lib/http";
import { HttpError } from "@/lib/errors";
import { requireUser, ROLES, type Role } from "@/lib/rbac";
import { normalizePhone } from "@/lib/phone";
import { optString, reqString } from "@/lib/validate";

const USER_SELECT = { id: true, nis: true, nama: true, email: true, role: true, kelas: true, tingkat: true, noAbsen: true, noWhatsapp: true, isActive: true } as const;

export const GET = route(async () => {
  await requireUser("ADMIN");
  return NextResponse.json(await prisma.user.findMany({ select: USER_SELECT, orderBy: [{ role: "asc" }, { nama: "asc" }] }));
});

export const POST = route(async (req) => {
  await requireUser("ADMIN");
  const b = await readJson(req);
  const email = reqString(b.email, "email", 150).toLowerCase();
  const password = reqString(b.password, "password", 200);
  if (password.length < 8) throw new HttpError(400, "password minimal 8 karakter");
  const role = (b.role ?? "SISWA") as Role;
  if (!ROLES.includes(role)) throw new HttpError(400, "role tidak valid");
  const waRaw = optString(b.noWhatsapp, "noWhatsapp", 30);
  const wa = waRaw ? normalizePhone(waRaw) : null;
  if (waRaw && !wa) throw new HttpError(400, "Nomor WhatsApp tidak valid");

  const u = await prisma.user.create({
    data: { nama: reqString(b.nama, "nama", 100), email, passwordHash: await bcrypt.hash(password, 10), role, nis: optString(b.nis, "nis", 30), kelas: optString(b.kelas, "kelas", 30), noWhatsapp: wa },
    select: USER_SELECT,
  });
  return NextResponse.json(u, { status: 201 }); // P2002 (email/NIS/WA duplikat) -> 409 oleh route()
});
