import { describe, test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { skip, setup, reset, mkUser } from "./db";

describe("A5: requireUser memverifikasi ulang role/isActive ke database (token basi)", { skip }, () => {
  let p: PrismaClient;
  let requireUser: typeof import("../../src/lib/rbac").requireUser;
  let HttpError: typeof import("../../src/lib/errors").HttpError;
  let session: unknown = null; // apa yang 'dilihat' getServerSession (isi JWT)

  before(async () => {
    p = await setup();
    // Ganti getServerSession milik next-auth sebelum rbac dimuat (JWT disimulasikan; DB nyata)
    const key = require.resolve("next-auth");
    require.cache[key] = { id: key, filename: key, loaded: true, exports: { getServerSession: async () => session } } as never;
    ({ requireUser } = await import("../../src/lib/rbac"));
    ({ HttpError } = await import("../../src/lib/errors"));
  });
  beforeEach(() => { session = null; return reset(p); });
  after(() => p.$disconnect());

  const token = (id: string, role: string) => { session = { user: { id, role } }; };
  const status = (n: number) => (e: unknown) => e instanceof HttpError && e.status === n;

  test("admin aktif lolos; tanpa session -> 401", async () => {
    const a = await mkUser(p, { nama: "Admin", role: "ADMIN" });
    token(a.id, "ADMIN");
    assert.deepEqual(await requireUser("ADMIN"), { id: a.id, nama: "Admin", role: "ADMIN" });
    session = null;
    await assert.rejects(requireUser("ADMIN"), status(401));
  });

  test("token masih bilang ADMIN tetapi role di DB sudah diturunkan -> 403 (kontrol: token memang masih menyatakan ADMIN)", async () => {
    const a = await mkUser(p, { nama: "Mantan Admin", role: "ADMIN" });
    token(a.id, "ADMIN");
    await p.user.update({ where: { id: a.id }, data: { role: "SISWA" } });
    assert.equal((session as { user: { role: string } }).user.role, "ADMIN", "kontrol: logika lama yang memercayai token akan meloloskan");
    await assert.rejects(requireUser("ADMIN"), status(403));
  });

  test("user dinonaktifkan atau dihapus walau token masih berlaku -> 401", async () => {
    const a = await mkUser(p, { nama: "Admin", role: "ADMIN" });
    token(a.id, "ADMIN");
    await p.user.update({ where: { id: a.id }, data: { isActive: false } });
    await assert.rejects(requireUser("ADMIN"), status(401));
    await p.user.delete({ where: { id: a.id } });
    await assert.rejects(requireUser(), status(401));
  });

  test("tanpa daftar role: user aktif mana pun lolos; role salah -> 403", async () => {
    const s = await mkUser(p, { nama: "Siswa" });
    token(s.id, "SISWA");
    assert.equal((await requireUser()).role, "SISWA");
    await assert.rejects(requireUser("PIC", "ADMIN"), status(403));
  });
});
