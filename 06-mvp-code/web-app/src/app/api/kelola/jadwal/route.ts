import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { requireUser } from "@/lib/rbac";
import * as svc from "@/lib/services/kelola-jadwal.service";

export const GET = route(async () => {
  await requireUser("TIM5R", "ADMIN");
  return NextResponse.json(await svc.listKelola());
});
