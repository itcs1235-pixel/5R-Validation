import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { route, readJson } from "@/lib/http";
import { requireUser } from "@/lib/rbac";
import { optString } from "@/lib/validate";
import { createSiklus } from "@/lib/services/siklus.service";

export const GET = route(async () => {
  await requireUser("ADMIN");
  return NextResponse.json(await prisma.siklusJadwal.findMany({ orderBy: { tanggalMulai: "desc" }, take: 30 }));
});

// Body opsional; default = minggu depan (Senin 00:00 - Minggu 23:59 WIB)
export const POST = route(async (req) => {
  const u = await requireUser("ADMIN");
  const b = req.headers.get("content-length") === "0" ? {} : await readJson(req).catch(() => ({} as Record<string, unknown>));
  const toDate = (v: unknown) => (typeof v === "string" ? new Date(v) : undefined);
  const s = await createSiklus(u.id, { namaSiklus: optString(b.namaSiklus, "namaSiklus", 100) ?? undefined, tanggalMulai: toDate(b.tanggalMulai), tanggalSelesai: toDate(b.tanggalSelesai) });
  return NextResponse.json(s, { status: 201 });
});
