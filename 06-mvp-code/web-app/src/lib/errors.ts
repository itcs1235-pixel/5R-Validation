/** Error yang aman ditampilkan ke klien (pesan sudah ramah pengguna). Dipisah agar mudah diuji tanpa dependensi Next. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}
