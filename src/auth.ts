import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { readAuthSecret } from "@/lib/auth-secret";
import { clientIp, createRateLimiter, normalizeEmail } from "@/lib/rate-limit";

// Intentos de inicio de sesión: por correo (frena adivinar una clave) y por IP (frena probar muchos
// correos). Límite en memoria de un solo proceso: ver lib/rate-limit.ts.
const loginByEmail = createRateLimiter({ max: 8, windowMs: 15 * 60 * 1000 });
const loginByIp = createRateLimiter({ max: 40, windowMs: 15 * 60 * 1000 });

export const { handlers, signIn, signOut, auth } = NextAuth({
  // Mismo secreto que el proxy (AUTH_SECRET o NEXTAUTH_SECRET)
  secret: readAuthSecret(),
  providers: [
    Credentials({
      name: "Credenciales",
      credentials: {
        email: { label: "Correo", type: "email" },
        password: { label: "Contraseña", type: "password" },
      },
      async authorize(credentials, request) {
        if (!credentials?.email || !credentials?.password) return null;

        const email = normalizeEmail(credentials.email as string);
        const password = credentials.password as string;

        // Demasiados intentos: se responde igual que una clave incorrecta (sin pistas)
        const ipOk = loginByIp.consume(clientIp(request.headers)).allowed;
        const emailOk = loginByEmail.consume(email).allowed;
        if (!ipOk || !emailOk) return null;

        // Sin distinguir mayúsculas (las cuentas antiguas pueden estar guardadas con mayúsculas)
        const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
        if (!user) return null;

        const isValid = await bcrypt.compare(password, user.passwordHash);
        if (!isValid) return null;

        loginByEmail.reset(email);

        return { id: user.id, email: user.email };
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = token.id as string;
      }
      return session;
    },
  },
});
