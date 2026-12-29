import { NextResponse } from "next/server";
import { route, readJson } from "@/lib/http";
import { requireUser } from "@/lib/rbac";
import * as svc from "@/lib/services/kelola-jadwal.service";
import { reqString } from "@/lib/validate";

// PATCH /api/kelola/jadwal/:id { tempatId } -> pindahkan anggota ke area lain
export const PATCH = route<{ id: string }>(async (req, { params }) => {
  await requireUser("TIM5R", "ADMIN");
  const { id } = await params;
  const b = await readJson(req);
  await svc.pindahAnggota(id, reqString(b.tempatId, "tempatId", 60));
  return NextResponse.json({ ok: true });
});
