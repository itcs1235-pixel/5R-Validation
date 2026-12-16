import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { requireUser } from "@/lib/rbac";
import { getDaftarLaporan } from "@/lib/services/laporan.service";

// Tim 5R (validator) dan Dosen (hanya membaca): semua area siklus aktif + status + foto terbaru. Antrean = status MENUNGGU.
export const GET = route(async () => {
  await requireUser("TIM5R", "ADMIN");
  return NextResponse.json(await getDaftarLaporan());
});
