"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { clientIp, createRateLimiter, normalizeEmail } from "@/lib/rate-limit";

/** Longitud mínima de la contraseña (las cuentas anteriores con claves más cortas siguen entrando). */
const MIN_PASSWORD_LENGTH = 8;
/** bcrypt solo usa los primeros 72 bytes: más largo se truncaría en silencio. */
const MAX_PASSWORD_BYTES = 72;

// Altas por IP: frena el relleno de la base con cuentas falsas (límite en memoria, ver lib/rate-limit.ts).
const registrations = createRateLimiter({ max: 5, windowMs: 60 * 60 * 1000 });

export async function registerAction(
  rawEmail: string,
  password: string
): Promise<{ success: boolean; error?: string }> {
  if (!rawEmail || !password) {
    return { success: false, error: "Email y contraseña son obligatorios." };
  }

  const email = normalizeEmail(rawEmail);

  if (password.length < MIN_PASSWORD_LENGTH) {
    return { success: false, error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.` };
  }
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    return { success: false, error: "La contraseña es demasiado larga (máximo 72 bytes)." };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (email.length > 254 || !emailRegex.test(email)) {
    return { success: false, error: "El formato del email no es válido." };
  }

  const ip = clientIp(await headers());
  if (!registrations.consume(ip).allowed) {
    return { success: false, error: "Demasiados registros desde esta conexión. Inténtalo más tarde." };
  }

  // Sin distinguir mayúsculas: "Ana@x.com" y "ana@x.com" son la misma cuenta
  const existing = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (existing) {
    return { success: false, error: "Ya existe una cuenta con ese email." };
  }

  const passwordHash = await bcrypt.hash(password, 10);

  try {
    await prisma.user.create({ data: { email, passwordHash } });
  } catch (error) {
    // Dos altas simultáneas con el mismo correo: gana una (restricción única de la base)
    if ((error as { code?: string }).code === "P2002") {
      return { success: false, error: "Ya existe una cuenta con ese email." };
    }
    throw error;
  }

  return { success: true };
}
