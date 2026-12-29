import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { loginLimiter } from "@/lib/rate-limit";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import { log, maskEmail } from "./log";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Email & Password",
      credentials: { email: { label: "Email", type: "email" }, password: { label: "Password", type: "password" } },
      async authorize(creds) {
        const email = creds?.email?.toLowerCase().trim();
        if (!email || !creds?.password) return null;
        if (loginLimiter.hit(email) !== "ok") { log.warn("login dibatasi", { email: maskEmail(email) }); return null; }
        const user = await prisma.user.findUnique({ where: { email } });
        const ok = user ? await bcrypt.compare(creds.password, user.passwordHash) : false;
        if (!user || !user.isActive || !ok) {
          log.warn("login gagal", { email: maskEmail(email) });
          return null;
        }
        log.info("login berhasil", { userId: user.id, role: user.role });
        return { id: user.id, name: user.nama, email: user.email, role: user.role } as never;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) { token.id = (user as { id: string }).id; token.role = (user as { role?: string }).role; }
      return token;
    },
    async session({ session, token }) {
      Object.assign(session.user ?? {}, { id: token.id, role: token.role });
      return session;
    },
  },
};
