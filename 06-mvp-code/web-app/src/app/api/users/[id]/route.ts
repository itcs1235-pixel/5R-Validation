import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { route, readJson } from "@/lib/http";
import { HttpError } from "@/lib/errors";
import { requireUser, ROLES, type Role } from "@/lib/rbac";
import { normalizePhone } from "@/lib/phone";
import { optString, reqString } from "@/lib/validate";
import { log } from "@/lib/log";

export const PATCH = route<{ id: string }>(async (req, { params }) => {
  const admin = await requireUser("ADMIN");
  const { id } = await params;
  const b = await readJson(req);
  const data: Record<string, unknown> = {};
  if (b.nama !== undefined) data.nama = reqString(b.nama, "nama", 100);
  if (b.kelas !== undefined) data.kelas = optString(b.kelas, "kelas", 30);
  if (b.role !== undefined) {
    if (!ROLES.includes(b.role as Role)) throw new HttpError(400, "role tidak valid");
    data.role = b.role;
  }
  if (b.isActive !== undefined) {
    if (typeof b.isActive !== "boolean") throw new HttpError(400, "isActive harus boolean");
    data.isActive = b.isActive;
  }
  if (b.noWhatsapp !== undefined) {
    const raw = optString(b.noWhatsapp, "noWhatsapp", 30);
    const wa = raw ? normalizePhone(raw) : null;
    if (raw && !wa) throw new HttpError(400, "Nomor WhatsApp tidak valid");
    data.noWhatsapp = wa;
  }
  if (b.password !== undefined) {
    const p = reqString(b.password, "password", 200);
    if (p.length < 8) throw new HttpError(400, "password minimal 8 karakter");
    data.passwordHash = await bcrypt.hash(p, 10);
  }

  const u = await prisma.user.update({ where: { id }, data, select: { id: true, nama: true, role: true, noWhatsapp: true, isActive: true } });
  log.info("user diubah", { target: id, by: admin.id, fields: Object.keys(data).filter((k) => k !== "passwordHash") });
  return NextResponse.json(u);
});
