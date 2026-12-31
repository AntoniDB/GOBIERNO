import { describe, it, expect } from "vitest";
import { clientIp, createRateLimiter, normalizeEmail } from "@/lib/rate-limit";

describe("límite de intentos", () => {
  it("permite hasta `max` intentos y rechaza el siguiente con el tiempo de espera", () => {
    let t = 1000;
    const limiter = createRateLimiter({ max: 3, windowMs: 60_000, now: () => t });
    expect(limiter.consume("a").allowed).toBe(true);
    t += 10_000;
    expect(limiter.consume("a").allowed).toBe(true);
    t += 10_000;
    expect(limiter.consume("a").allowed).toBe(true);
    t += 10_000;
    const blocked = limiter.consume("a");
    expect(blocked.allowed).toBe(false);
    // el primer intento (t=1000) sale de la ventana en t=61000; ahora es t=31000
    expect(blocked.retryAfterMs).toBe(30_000);
  });

  it("los intentos rechazados no alargan el bloqueo y la ventana se libera con el tiempo", () => {
    let t = 0;
    const limiter = createRateLimiter({ max: 2, windowMs: 1000, now: () => t });
    limiter.consume("a");
    limiter.consume("a");
    for (let i = 0; i < 20; i++) limiter.consume("a"); // insistir no cuenta
    t = 1000;
    expect(limiter.consume("a").allowed).toBe(true);
  });

  it("cada clave cuenta aparte y reset la limpia", () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000, now: () => 0 });
    expect(limiter.consume("a").allowed).toBe(true);
    expect(limiter.consume("a").allowed).toBe(false);
    expect(limiter.consume("b").allowed).toBe(true);
    limiter.reset("a");
    expect(limiter.consume("a").allowed).toBe(true);
  });

  it("no acumula claves sin límite", () => {
    let t = 0;
    const limiter = createRateLimiter({ max: 1, windowMs: 1000, now: () => t });
    for (let i = 0; i < 10_000; i++) limiter.consume(`k${i}`);
    t = 5000; // todas caducaron
    expect(limiter.consume("nueva").allowed).toBe(true);
  });
});

describe("IP y correo", () => {
  it("toma la primera IP de X-Forwarded-For, luego X-Real-IP", () => {
    const h = (m: Record<string, string>) => ({ get: (n: string) => m[n] ?? null });
    expect(clientIp(h({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientIp(h({ "x-real-ip": "5.6.7.8" }))).toBe("5.6.7.8");
    expect(clientIp(h({}))).toBe("desconocida");
  });
  it("normaliza el correo", () => {
    expect(normalizeEmail("  Ana@Correo.COM ")).toBe("ana@correo.com");
  });
});
