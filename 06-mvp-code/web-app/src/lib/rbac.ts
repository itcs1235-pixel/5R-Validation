import { getServerSession } from "next-auth";
import { authOptions } from "./auth";
import { prisma } from "./prisma";
import { HttpError } from "./http";

export const ROLES = ["ADMIN", "TIM5R", "PIC", "SISWA"] as const;
export type Role = (typeof ROLES)[number];
export type SessionUser = { id: string; role: Role; nama: string };

/**
 * Ambil user dari session lalu VERIFIKASI ULANG ke DB (role + isActive terbaru).
 * Tanpa ini, user yang dinonaktifkan / diturunkan rolenya tetap punya akses sampai JWT kedaluwarsa (8 jam).
 */
export async function requireUser(...roles: Role[]): Promise<SessionUser> {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) throw new HttpError(401, "Belum login");
  const u = await prisma.user.findUnique({ where: { id }, select: { id: true, nama: true, role: true, isActive: true } });
  if (!u || !u.isActive) throw new HttpError(401, "Akun tidak aktif");
  if (roles.length && !roles.includes(u.role)) throw new HttpError(403, "Tidak punya akses");
  return { id: u.id, nama: u.nama, role: u.role };
}
