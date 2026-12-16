import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { getJadwalAktif } from "@/lib/services/siklus.service";

// Publik (Siswa/Umum): jadwal siklus berjalan + status validasi.
// Catatan privasi: nama dan kelas siswa terlihat publik; ubah ke wajib-login bila sekolah menghendaki.
export const GET = route(async () => NextResponse.json(await getJadwalAktif()));
