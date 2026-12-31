// ─── Límite de intentos (login y registro) ────────────────────────────────────
// Ventana deslizante en memoria: guarda las marcas de tiempo de los últimos intentos de cada
// clave y rechaza cuando hay `max` dentro de `windowMs`. Es puro salvo por el reloj, que se
// inyecta para poder probarlo.
//
// Límite conocido: vive en la memoria de UN proceso. Sirve para un solo servidor Node (el
// despliegue previsto: un VPS con `next start`); con varias instancias cada una cuenta aparte, y
// un reinicio borra los contadores. Si algún día hay varias instancias, mover el contador a la base.

export interface RateLimitResult {
  allowed: boolean;
  /** Milisegundos hasta que se libera un intento (0 si está permitido). */
  retryAfterMs: number;
}

export interface RateLimiter {
  /** Cuenta un intento para la clave y dice si está permitido. */
  consume(key: string): RateLimitResult;
  /** Olvida los intentos de la clave (p. ej. tras un inicio de sesión correcto). */
  reset(key: string): void;
}

/** Tope de claves guardadas a la vez: frena el crecimiento de memoria con claves inventadas. */
const MAX_KEYS = 10_000;

export function createRateLimiter(options: { max: number; windowMs: number; now?: () => number }): RateLimiter {
  const { max, windowMs } = options;
  const now = options.now ?? Date.now;
  const attempts = new Map<string, number[]>();

  function prune(t: number): void {
    for (const [key, marks] of attempts) {
      if (marks.length === 0 || t - marks[marks.length - 1] >= windowMs) attempts.delete(key);
    }
  }

  return {
    consume(key) {
      const t = now();
      if (attempts.size >= MAX_KEYS) prune(t);
      const recent = (attempts.get(key) ?? []).filter((mark) => t - mark < windowMs);
      if (recent.length >= max) {
        attempts.set(key, recent);
        // Un intento más se libera cuando sale de la ventana el más antiguo
        return { allowed: false, retryAfterMs: Math.max(0, recent[0] + windowMs - t) };
      }
      recent.push(t);
      attempts.set(key, recent);
      return { allowed: true, retryAfterMs: 0 };
    },
    reset(key) {
      attempts.delete(key);
    },
  };
}

/** IP del cliente según el proxy inverso (Caddy/nginx ponen `X-Forwarded-For`); "desconocida" si no hay. */
export function clientIp(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "desconocida";
}

/** Correo normalizado para comparar y limitar: sin espacios y en minúsculas. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
