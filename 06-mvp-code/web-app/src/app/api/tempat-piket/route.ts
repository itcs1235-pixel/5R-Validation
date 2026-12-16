import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { route, readJson } from "@/lib/http";
import { requireUser } from "@/lib/rbac";
import { optString, reqString } from "@/lib/validate";
import { createTempat, parseKapasitas } from "@/lib/services/tempat.service";

export const GET = route(async () => {
  await requireUser(); // semua user login
  return NextResponse.json(
    await prisma.tempatPiket.findMany({
      where: { isActive: true },
      select: { id: true, namaTempat: true, slug: true, kapasitas: true, deskripsi: true, pic: { select: { id: true, nama: true } } },
      orderBy: { namaTempat: "asc" },
    })
  );
});

export const POST = route(async (req) => {
  await requireUser("ADMIN");
  const b = await readJson(req);
  const t = await createTempat({
    nama: reqString(b.namaTempat, "namaTempat", 100),
    kapasitas: parseKapasitas(b.kapasitas ?? 2),
    deskripsi: optString(b.deskripsi, "deskripsi", 300),
    picId: optString(b.picId, "picId", 40),
  });
  return NextResponse.json(t, { status: 201 });
});
