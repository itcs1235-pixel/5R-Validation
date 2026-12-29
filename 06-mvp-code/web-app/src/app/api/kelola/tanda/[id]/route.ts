import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { requireUser } from "@/lib/rbac";
import * as svc from "@/lib/services/kelola-jadwal.service";

export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  await requireUser("TIM5R", "ADMIN");
  await svc.hapusTanda((await params).id);
  return NextResponse.json({ ok: true });
});
