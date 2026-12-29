import { NextResponse } from "next/server";
import { route, readJson } from "@/lib/http";
import { requireUser } from "@/lib/rbac";
import * as svc from "@/lib/services/kelola-jadwal.service";
import { optString, reqString } from "@/lib/validate";

export const POST = route(async (req) => {
  const u = await requireUser("TIM5R", "ADMIN");
  const b = await readJson(req);
  return NextResponse.json(await svc.tambahTanda(u, reqString(b.userId, "userId", 60), reqString(b.label, "label", 60), optString(b.catatan, "catatan", 200)));
});
