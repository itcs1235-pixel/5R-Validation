import { route } from "@/lib/http";
import { HttpError } from "@/lib/errors";
import { requireUser } from "@/lib/rbac";
import { readImage } from "@/lib/storage";

// Menyajikan foto bukti (hanya user login). Nama file divalidasi regex UUID -> tidak ada path traversal.
export const GET = route<{ name: string }>(async (_req, { params }) => {
  await requireUser();
  const { name } = await params;
  const img = await readImage(name);
  if (!img) throw new HttpError(404, "File tidak ditemukan");
  return new Response(new Uint8Array(img.buf), {
    headers: { "Content-Type": img.type, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600", "Content-Disposition": "inline" },
  });
});
