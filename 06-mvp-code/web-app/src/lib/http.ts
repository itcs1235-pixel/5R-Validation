import { NextResponse } from "next/server";
import crypto from "crypto";
import { log } from "./log";

import { HttpError } from "./errors";
export { HttpError };

/** Baca body JSON dengan batas ukuran, cek content-type (pertahanan CSRF berlapis), dan error 4xx yang jelas. */
export async function readJson<T extends Record<string, unknown> = Record<string, unknown>>(req: Request, maxBytes = 64 * 1024): Promise<T> {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) throw new HttpError(415, "Content-Type harus application/json");
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new HttpError(413, "Body terlalu besar");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Body terlalu besar");
  try {
    const v = JSON.parse(text);
    if (v === null || typeof v !== "object" || Array.isArray(v)) throw new Error("bukan objek");
    return v as T;
  } catch {
    throw new HttpError(400, "JSON tidak valid");
  }
}

/** Petakan error Prisma yang umum ke status HTTP yang benar (sebelumnya semua jadi 404/500). */
function fromPrisma(e: unknown): HttpError | null {
  const code = (e as { code?: string })?.code;
  if (code === "P2002") return new HttpError(409, "Data duplikat (email, NIS, nomor WhatsApp, atau kode sudah dipakai)");
  if (code === "P2003") return new HttpError(400, "Referensi data tidak valid");
  if (code === "P2025") return new HttpError(404, "Data tidak ditemukan");
  return null;
}

export function toResponse(e: unknown, ctx: Record<string, unknown> = {}): NextResponse {
  const he = e instanceof HttpError ? e : fromPrisma(e);
  if (he) return NextResponse.json({ error: he.message }, { status: he.status });
  const reqId = crypto.randomUUID().slice(0, 8);
  log.error("unhandled error", e, { reqId, ...ctx });
  return NextResponse.json({ error: "Terjadi kesalahan server", reqId }, { status: 500 });
}

type Ctx<P> = { params: Promise<P> };

/** Pembungkus route: satu tempat untuk try/catch, pemetaan error, dan logging (menghapus boilerplate di tiap handler). */
export function route<P = Record<string, never>>(fn: (req: Request, ctx: Ctx<P>) => Promise<Response>) {
  return async (req: Request, ctx: Ctx<P>): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      return toResponse(e, { method: req.method, path: new URL(req.url).pathname });
    }
  };
}
