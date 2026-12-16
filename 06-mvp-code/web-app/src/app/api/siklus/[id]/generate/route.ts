import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { requireUser } from "@/lib/rbac";
import { generateJadwal } from "@/lib/scheduler";

// Boleh dipanggil ulang selama siklus masih DRAFT (acak ulang). Kegagalan -> 409/404 yang jelas via route().
export const POST = route<{ id: string }>(async (_req, { params }) => {
  await requireUser("ADMIN");
  const { id } = await params;
  const { totalSiswa, totalSlot, warnings } = await generateJadwal(id);
  return NextResponse.json({ siklusId: id, totalSiswa, totalSlot, warnings });
});
