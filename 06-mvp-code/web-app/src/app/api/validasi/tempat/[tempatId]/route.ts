import { NextResponse } from "next/server";
import { route, readJson } from "@/lib/http";
import { HttpError } from "@/lib/errors";
import { requireUser } from "@/lib/rbac";
import { optString } from "@/lib/validate";
import { validateTempat } from "@/lib/services/validasi.service";

// POST /api/validasi/tempat/:tempatId  { status: "DISETUJUI" | "DITOLAK", catatan? }  (catatan wajib saat DITOLAK)
// Hanya Tim 5R. Mesin status + transaksi ada di validateTempat (sama dengan jalur WhatsApp).
export const POST = route<{ tempatId: string }>(async (req, { params }) => {
  const u = await requireUser("TIM5R");
  const { tempatId } = await params;
  const b = await readJson(req);
  if (b.status !== "DISETUJUI" && b.status !== "DITOLAK") throw new HttpError(400, "status harus DISETUJUI atau DITOLAK");
  const r = await validateTempat({ actor: u, tempatId, status: b.status, catatan: optString(b.catatan, "catatan", 500) });
  return NextResponse.json({ ok: true, tempat: r.tempat.namaTempat, status: b.status, diberitahu: r.notify.length });
});
