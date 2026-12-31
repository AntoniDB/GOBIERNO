import { describe, it, expect } from "vitest";
import { generateOfficials } from "@/lib/game-factory";

// Nota de alcance: game-factory.ts no tenia suite de tests antes de esta
// sesion (F4.2) — no se agrega retroactivamente una cobertura completa del
// archivo aqui, seria un scope-creep no pedido. Este archivo cubre
// puntualmente lo que F4.2/F4.4/F4.6/F4.8/F4.10/F4.12/F4.14 agregaron
// (los MINISTRY_DIRECTOR de los 7 ministerios de Fase 3), porque un error
// de indice ahi rompe silenciosamente el vinculo ministryId que hace
// seed-game.ts (ese archivo es `@ts-nocheck` y llama a Prisma, no es
// testeable directo sin DB).
describe("generateOfficials — directores del Ministerio de Economía (F4.2)", () => {
  it("agrega exactamente 44 officials en total (42 previos + 2 directores nuevos de Agricultura)", () => {
    const officials = generateOfficials(10);
    expect(officials).toHaveLength(44);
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

describe("generateOfficials — directores del Ministerio de Seguridad (F4.4)", () => {
  it("indices 27-29 son MINISTRY_DIRECTOR con especialidad de seguridad", () => {
    const officials = generateOfficials(10);
    const especialidadesEsperadas = ["seguridad_violencia", "seguridad_patrimonial", "seguridad_narcotrafico"];
    for (let i = 0; i < 3; i++) {
      const director = officials[27 + i];
      expect(director.role).toBe("MINISTRY_DIRECTOR");
      expect(director.specialty).toBe(especialidadesEsperadas[i]);
    }
  });

  it("no altera los indices de Economia (24-26) ni los previos", () => {
    const officials = generateOfficials(10);
    expect(officials[24].specialty).toBe("economia_fiscal");
    expect(officials[26].specialty).toBe("economia_monetaria");
  });

  it("corrupcion de los directores de Seguridad escala con baseCorruption", () => {
    const bajo = generateOfficials(1);
    const alto = generateOfficials(90);
    expect(alto[27].corruption).toBeGreaterThan(bajo[27].corruption);
  });
});

describe("generateOfficials — directores del Ministerio de Educación (F4.6)", () => {
  it("indices 30-32 son MINISTRY_DIRECTOR con especialidad de educación", () => {
    const officials = generateOfficials(10);
    const especialidadesEsperadas = ["educacion_primaria", "educacion_secundaria", "educacion_terciaria"];
    for (let i = 0; i < 3; i++) {
      const director = officials[30 + i];
      expect(director.role).toBe("MINISTRY_DIRECTOR");
      expect(director.specialty).toBe(especialidadesEsperadas[i]);
    }
  });

  it("no altera los indices de Seguridad (27-29) ni los previos", () => {
    const officials = generateOfficials(10);
    expect(officials[27].specialty).toBe("seguridad_violencia");
    expect(officials[29].specialty).toBe("seguridad_narcotrafico");
  });

  it("corrupcion de los directores de Educacion escala con baseCorruption", () => {
    const bajo = generateOfficials(1);
    const alto = generateOfficials(90);
    expect(alto[30].corruption).toBeGreaterThan(bajo[30].corruption);
  });
});

describe("generateOfficials — directores del Ministerio de Defensa (F4.8)", () => {
  it("indices 33-35 son MINISTRY_DIRECTOR con especialidad de defensa", () => {
    const officials = generateOfficials(10);
    const especialidadesEsperadas = ["defensa_ejercito", "defensa_naval", "defensa_aerea"];
    for (let i = 0; i < 3; i++) {
      const director = officials[33 + i];
      expect(director.role).toBe("MINISTRY_DIRECTOR");
      expect(director.specialty).toBe(especialidadesEsperadas[i]);
    }
  });

  it("no altera los indices de Educacion (30-32) ni los previos", () => {
    const officials = generateOfficials(10);
    expect(officials[30].specialty).toBe("educacion_primaria");
    expect(officials[32].specialty).toBe("educacion_terciaria");
  });

  it("corrupcion de los directores de Defensa escala con baseCorruption", () => {
    const bajo = generateOfficials(1);
    const alto = generateOfficials(90);
    expect(alto[33].corruption).toBeGreaterThan(bajo[33].corruption);
  });
});

describe("generateOfficials — directores del Ministerio de Desarrollo Social (F4.10)", () => {
  it("indices 36-38 son MINISTRY_DIRECTOR con especialidad de desarrollo social", () => {
    const officials = generateOfficials(10);
    const especialidadesEsperadas = ["desarrollo_ninez", "desarrollo_adultosmayores", "desarrollo_mujeres"];
    for (let i = 0; i < 3; i++) {
      const director = officials[36 + i];
      expect(director.role).toBe("MINISTRY_DIRECTOR");
      expect(director.specialty).toBe(especialidadesEsperadas[i]);
    }
  });

  it("no altera los indices de Defensa (33-35) ni los previos", () => {
    const officials = generateOfficials(10);
    expect(officials[33].specialty).toBe("defensa_ejercito");
    expect(officials[35].specialty).toBe("defensa_aerea");
  });

  it("corrupcion de los directores de Desarrollo Social escala con baseCorruption", () => {
    const bajo = generateOfficials(1);
    const alto = generateOfficials(90);
    expect(alto[36].corruption).toBeGreaterThan(bajo[36].corruption);
  });
});

describe("generateOfficials — directores del Ministerio de Justicia (F4.12)", () => {
  it("indices 39-41 son MINISTRY_DIRECTOR con especialidad de justicia", () => {
    const officials = generateOfficials(10);
    const especialidadesEsperadas = ["justicia_corrupcion", "justicia_penal", "justicia_civil"];
    for (let i = 0; i < 3; i++) {
      const director = officials[39 + i];
      expect(director.role).toBe("MINISTRY_DIRECTOR");
      expect(director.specialty).toBe(especialidadesEsperadas[i]);
    }
  });

  it("no altera los indices de Desarrollo Social (36-38) ni los previos", () => {
    const officials = generateOfficials(10);
    expect(officials[36].specialty).toBe("desarrollo_ninez");
    expect(officials[38].specialty).toBe("desarrollo_mujeres");
  });

  it("corrupcion de los directores de Justicia escala con baseCorruption", () => {
    const bajo = generateOfficials(1);
    const alto = generateOfficials(90);
    expect(alto[39].corruption).toBeGreaterThan(bajo[39].corruption);
  });
});

describe("generateOfficials — directores del Ministerio de Agricultura (F4.14)", () => {
  it("indices 42-43 son MINISTRY_DIRECTOR con especialidad de agricultura (SOLO 2, no 3)", () => {
    const officials = generateOfficials(10);
    const especialidadesEsperadas = ["agricultura_pequenoproductor", "agricultura_agroindustria"];
    for (let i = 0; i < 2; i++) {
      const director = officials[42 + i];
      expect(director.role).toBe("MINISTRY_DIRECTOR");
      expect(director.specialty).toBe(especialidadesEsperadas[i]);
    }
  });

  it("no hay un tercer director de Agricultura en el indice 44", () => {
    const officials = generateOfficials(10);
    expect(officials[44]).toBeUndefined();
  });

  it("no altera los indices de Justicia (39-41) ni los previos", () => {
    const officials = generateOfficials(10);
    expect(officials[39].specialty).toBe("justicia_corrupcion");
    expect(officials[41].specialty).toBe("justicia_civil");
  });

  it("corrupcion de los directores de Agricultura escala con baseCorruption", () => {
    const bajo = generateOfficials(1);
    const alto = generateOfficials(90);
    expect(alto[42].corruption).toBeGreaterThan(bajo[42].corruption);
  });
});
