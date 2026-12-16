import { NextResponse } from "next/server";
import { route, readJson } from "@/lib/http";
import { HttpError } from "@/lib/errors";
import { requireUser } from "@/lib/rbac";
import { closeSiklus, publishSiklus } from "@/lib/services/siklus.service";

// PATCH /api/siklus/:id { status: "ACTIVE" | "CLOSED" }  (DRAFT -> ACTIVE menutup siklus ACTIVE lama, atomik)
export const PATCH = route<{ id: string }>(async (req, { params }) => {
  await requireUser("ADMIN");
  const { id } = await params;
  const { status } = await readJson(req);
  if (status === "ACTIVE") await publishSiklus(id);
  else if (status === "CLOSED") await closeSiklus(id);
  else throw new HttpError(400, "status harus ACTIVE atau CLOSED");
  return NextResponse.json({ ok: true });
});
