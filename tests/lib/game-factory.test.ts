import { describe, it, expect } from "vitest";
import { generateOfficials } from "@/lib/game-factory";

// Nota de alcance: game-factory.ts no tenia suite de tests antes de esta
// sesion (F4.1) — no se agrega retroactivamente una cobertura completa del
// archivo aqui, seria un scope-creep no pedido. Este archivo cubre
// puntualmente lo que F4.1 agrego (los 3 MINISTRY_DIRECTOR de Economia en
// indices 24-26), porque un error de indice ahi rompe silenciosamente el
// vinculo ministryId que hace seed-game.ts (ese archivo es `@ts-nocheck` y
// llama a Prisma, no es testeable directo sin DB).
describe("generateOfficials — directores del Ministerio de Economía (F4.1)", () => {
  it("agrega exactamente 27 officials en total (24 previos + 3 directores nuevos)", () => {
    const officials = generateOfficials(10);
    expect(officials).toHaveLength(27);
  });

  it("indices 24-26 son MINISTRY_DIRECTOR con especialidad de economía", () => {
    const officials = generateOfficials(10);
    const especialidadesEsperadas = ["economia_fiscal", "economia_comercio", "economia_monetaria"];
    for (let i = 0; i < 3; i++) {
      const director = officials[24 + i];
      expect(director.role).toBe("MINISTRY_DIRECTOR");
      expect(director.specialty).toBe(especialidadesEsperadas[i]);
    }
  });

  it("no altera los indices previos (0-23) usados por seed-game.ts", () => {
    const officials = generateOfficials(10);
    // 0-7 MINISTER, 8-10 JUDGE, 11-13 PROSECUTOR, 14 GENERAL,
    // 15-17 MINISTRY_DIRECTOR (Salud), 18-23 MINISTER (Infraestructura + F5.3)
    expect(officials[0].role).toBe("MINISTER");
    expect(officials[7].role).toBe("MINISTER");
    expect(officials[8].role).toBe("JUDGE");
    expect(officials[10].role).toBe("JUDGE");
    expect(officials[11].role).toBe("PROSECUTOR");
    expect(officials[13].role).toBe("PROSECUTOR");
    expect(officials[14].role).toBe("GENERAL");
    expect(officials[15].role).toBe("MINISTRY_DIRECTOR");
    expect(officials[15].specialty).toBe("health_hospitals");
    expect(officials[17].role).toBe("MINISTRY_DIRECTOR");
    expect(officials[18].role).toBe("MINISTER");
    expect(officials[23].role).toBe("MINISTER");
  });

  it("corrupcion de los directores de Economia escala con baseCorruption (mismo patron que Salud)", () => {
    const bajo = generateOfficials(1);
    const alto = generateOfficials(90);
    expect(alto[24].corruption).toBeGreaterThan(bajo[24].corruption);
  });
});
