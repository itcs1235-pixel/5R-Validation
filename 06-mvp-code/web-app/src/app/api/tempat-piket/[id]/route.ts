import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { route, readJson } from "@/lib/http";
import { HttpError } from "@/lib/errors";
import { requireUser } from "@/lib/rbac";
import { optString, reqString } from "@/lib/validate";
import { parseKapasitas } from "@/lib/services/tempat.service";

type P = { id: string };

export const PATCH = route<P>(async (req, { params }) => {
  await requireUser("ADMIN");
  const { id } = await params;
  const b = await readJson(req);
  const data: Record<string, unknown> = {};
  if (b.namaTempat !== undefined) data.namaTempat = reqString(b.namaTempat, "namaTempat", 100);
  if (b.kapasitas !== undefined) data.kapasitas = parseKapasitas(b.kapasitas);
  if (b.deskripsi !== undefined) data.deskripsi = optString(b.deskripsi, "deskripsi", 300);
  if (b.jenis !== undefined) data.jenis = optString(b.jenis, "jenis", 20);
  if (b.batasArea !== undefined) data.batasArea = optString(b.batasArea, "batasArea", 300);
  if (b.standarBersih !== undefined) data.standarBersih = optString(b.standarBersih, "standarBersih", 300);
  if (b.picId !== undefined) {
    data.picId = optString(b.picId, "picId", 40); // FK salah -> P2003 -> 400 lewat route()
  }
  if (b.isActive !== undefined) {
    if (typeof b.isActive !== "boolean") throw new HttpError(400, "isActive harus boolean");
    data.isActive = b.isActive;
  }
  return NextResponse.json(await prisma.tempatPiket.update({ where: { id }, data })); // P2025 -> 404 oleh route()
});

// Soft delete: histori jadwal dan validasi tetap utuh
export const DELETE = route<P>(async (_req, { params }) => {
  await requireUser("ADMIN");
  const { id } = await params;
  await prisma.tempatPiket.update({ where: { id }, data: { isActive: false } });
  return NextResponse.json({ ok: true });
});
