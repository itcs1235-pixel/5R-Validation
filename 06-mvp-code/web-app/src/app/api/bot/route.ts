import { NextResponse } from "next/server";
import crypto from "crypto";
import { route, readJson } from "@/lib/http";
import { HttpError } from "@/lib/errors";
import { log } from "@/lib/log";
import { handleBot, type BotIn } from "@/lib/bot/handlers";

function keyOk(got: string | null): boolean {
  const want = process.env.BOT_API_KEY ?? "";
  if (!want || !got) return false;
  const a = crypto.createHash("sha256").update(got).digest();
  const b = crypto.createHash("sha256").update(want).digest();
  return crypto.timingSafeEqual(a, b); // hash dulu -> panjang sama, tidak bocor lewat timing
}

// Endpoint khusus gateway WhatsApp. Logika + RBAC ada di handleBot.
export const POST = route(async (req) => {
  if (!keyOk(req.headers.get("x-bot-key"))) {
    log.warn("bot: x-bot-key salah/kosong");
    throw new HttpError(401, "unauthorized");
  }
  const b = (await readJson(req, 8 * 1024 * 1024)) as unknown as BotIn; // foto base64 sampai ±7 MB
  const teks = [b?.from, b?.text, b?.image, b?.mime, b?.caption, b?.button];
  if (typeof b?.from !== "string" || teks.some((v) => v !== undefined && typeof v !== "string")) throw new HttpError(400, "payload tidak valid");
  return NextResponse.json(await handleBot(b));
});
