import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, EducationLevelState } from "@/lib/engine/types";
import {
  calculateLevelQuality,
  calculateEnrollmentRate,
  calculateDropoutRate,
  calculateCompletionRate,
  calculateTeacherFactor,
  updateEducationLevels,
  calculateAggregateEducationLevel,
  calculateTeacherProduction,
  calculateTeacherDemand,
  calculateEngineerProduction,
  applyScholarshipProgram,
  applyLiteracyCampaign,
  applyTeacherTrainingProgram,
  detectTeacherStrike,
  applyTeacherStrikeEffects,
  detectBrainDrain,
  applyBrainDrainEffects,
} from "@/lib/engine/education";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";

function crearMinisterioEducacion(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-edu",
    key: "EDUCATION",
    budgetPercent: 16,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { primaria: 33, secundaria: 33, superior: 34, enfoqueSTEM: 50, becas: false },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearNiveles(overrides?: Partial<Record<EducationLevelState["level"], Partial<EducationLevelState>>>): EducationLevelState[] {
  const base: Record<EducationLevelState["level"], EducationLevelState> = {
    PRIMARY: { id: "e1", level: "PRIMARY", enrollmentRate: 70, dropoutRate: 12, completionRate: 60, qualityIndex: 50 },
    SECONDARY: { id: "e2", level: "SECONDARY", enrollmentRate: 65, dropoutRate: 15, completionRate: 55, qualityIndex: 50 },
    TERTIARY: { id: "e3", level: "TERTIARY", enrollmentRate: 40, dropoutRate: 20, completionRate: 32, qualityIndex: 50 },
  };
  for (const [level, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[level as EducationLevelState["level"]], patch);
  }
  return Object.values(base);
}

function crearEstadoBase(overrides?: Partial<GameState>): GameState {
  return {
    countryName: "Test",
    currentYear: 2024,
    currentMonth: 1,
    treasury: 1_000_000_000,
    population: 10_000_000,
    seed: "test",
    gdp: 30_000_000_000,
    povertyRate: 25,
    unemploymentRate: 8,
    sickRate: 5,
    crimeRate: 15,
    foodSecurity: 60,
    educationLevel: 50,
    inflation: 5,
    lifeExpectancy: 68,
    ministries: [crearMinisterioEducacion()],
    officials: [],
    parties: [],
    senators: [],
    activeLaws: [],
    judicialCases: [],
    organisms: [],
    socialClasses: [],
    regimeMetrics: {
      powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60,
      politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60,
    },
    media: [],
    events: [],
    longRunningDecisions: [],
    programs: [],
    resourceStocks: [],
    regions: [],
    diseases: [],
    diseasePrevalences: [],
    diseaseMortality: 0,
    consecutiveLowApprovalMonths: 0,
    healthEfficiencyStreak: 0,
    consecutiveSaturationMonths: {},
    sanctionsMultiplier: 1,
    tradeGoods: [],
    tradeFlows: [],
    tradeBalance: 0,
    totalImports: 0,
    totalExports: 0,
    pendingDecisions: [],
    educationLevels: crearNiveles(),
    economicSectors: [],
    securityCategories: [],
    defenseBranches: [],
    justiceCaseloads: [],
    agricultureSectors: [],
    socialProgramCoverages: [],
    infrastructures: [],
    countries: [],
    populationSegments: [],
    treaties: [],
    laborSegments: [],
    scienceFields: [],
    pollutionSources: [],
    ...overrides,
  };
}

describe("calculateLevelQuality", () => {
  it("con reparto balanceado (33/33/34) los 3 niveles tienen calidad similar", () => {
    const state = crearEstadoBase();
    const qPrimary = calculateLevelQuality(state, "PRIMARY", 1.0);
    const qSecondary = calculateLevelQuality(state, "SECONDARY", 1.0);
    const qTertiary = calculateLevelQuality(state, "TERTIARY", 1.0);
    expect(Math.abs(qPrimary - qSecondary)).toBeLessThan(1);
    expect(Math.abs(qTertiary - qPrimary)).toBeLessThan(2); // 34 vs 33, leve diferencia
  });

  it("sobreinvertir en un nivel sube su calidad y baja la de los demas", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioEducacion({ subDecisions: { primaria: 80, secundaria: 10, superior: 10 } })],
    });
    const qPrimary = calculateLevelQuality(state, "PRIMARY", 1.0);
    const qSecondary = calculateLevelQuality(state, "SECONDARY", 1.0);
    expect(qPrimary).toBeGreaterThan(qSecondary);
  });

  it("teacherFactor bajo (escasez) reduce la calidad de todos los niveles", () => {
    const state = crearEstadoBase();
    const qConEscasez = calculateLevelQuality(state, "PRIMARY", 0.5);
    const qSinEscasez = calculateLevelQuality(state, "PRIMARY", 1.0);
    expect(qConEscasez).toBeLessThan(qSinEscasez);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioEducacion({ efficiency: 100, budgetPercent: 100, subDecisions: { superior: 100 } })],
    });
    const q = calculateLevelQuality(state, "TERTIARY", 1.0);
    expect(q).toBeLessThanOrEqual(100);
    expect(q).toBeGreaterThanOrEqual(0);
  });
});

describe("calculateEnrollmentRate / calculateDropoutRate / calculateCompletionRate", () => {
  it("mas calidad sube matricula y baja desercion", () => {
    expect(calculateEnrollmentRate(80, 25)).toBeGreaterThan(calculateEnrollmentRate(20, 25));
    expect(calculateDropoutRate(80, 25)).toBeLessThan(calculateDropoutRate(20, 25));
  });

  it("mas pobreza baja matricula y sube desercion", () => {
    expect(calculateEnrollmentRate(50, 60)).toBeLessThan(calculateEnrollmentRate(50, 10));
    expect(calculateDropoutRate(50, 60)).toBeGreaterThan(calculateDropoutRate(50, 10));
  });

  it("completionRate nunca supera a enrollmentRate", () => {
    const enrollment = calculateEnrollmentRate(50, 30);
    const dropout = calculateDropoutRate(50, 30);
    expect(calculateCompletionRate(enrollment, dropout)).toBeLessThanOrEqual(enrollment);
  });

  it("las 3 funciones clampan a [0, 100]", () => {
    expect(calculateEnrollmentRate(-1000, 1000)).toBe(0);
    expect(calculateEnrollmentRate(1000, -1000)).toBe(100);
    expect(calculateDropoutRate(1000, -1000)).toBe(0);
  });
});

describe("calculateTeacherFactor", () => {
  it("sin demanda de docentes (sin educationLevels) devuelve 1.0", () => {
    const state = crearEstadoBase({ educationLevels: [] });
    expect(calculateTeacherFactor(state)).toBe(1.0);
  });

  it("sin stock registrado asume abastecido (1.0) para no penalizar antes del primer backfill", () => {
    const state = crearEstadoBase({ resourceStocks: [] });
    expect(calculateTeacherFactor(state)).toBe(1.0);
  });

  it("con deficit de stock, el factor cae proporcionalmente con piso 0.5", () => {
    const state = crearEstadoBase();
    const demand = calculateTeacherDemand(state);
    const state2 = crearEstadoBase({
      resourceStocks: [{ id: "rs1", resourceType: "teachers", quantity: demand * 0.3 }],
    });
    const factor = calculateTeacherFactor(state2);
    expect(factor).toBeCloseTo(0.5, 5); // 0.3 tocaria el piso 0.5
  });

  it("con superavit de stock, el factor es 1.0 (sin bonus en este recurso)", () => {
    const state = crearEstadoBase();
    const demand = calculateTeacherDemand(state);
    const state2 = crearEstadoBase({
      resourceStocks: [{ id: "rs1", resourceType: "teachers", quantity: demand * 2 }],
    });
    expect(calculateTeacherFactor(state2)).toBe(1.0);
  });
});

describe("updateEducationLevels", () => {
  it("devuelve los 3 niveles siempre, incluso sin catalogo previo", () => {
    const state = crearEstadoBase({ educationLevels: [] });
    const levels = updateEducationLevels(state);
    expect(levels).toHaveLength(3);
    expect(levels.map((l) => l.level).sort()).toEqual(["PRIMARY", "SECONDARY", "TERTIARY"]);
  });

  it("preserva el id existente de cada nivel (no regenera ids en cada turno)", () => {
    const state = crearEstadoBase();
    const levels = updateEducationLevels(state);
    expect(levels.find((l) => l.level === "PRIMARY")?.id).toBe("e1");
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalQuality = state.educationLevels[0].qualityIndex;
    updateEducationLevels(state);
    expect(state.educationLevels[0].qualityIndex).toBe(originalQuality);
  });

  // Regresion: bug real detectado en sept 2026 — updateEducationLevels
  // recomputaba qualityIndex/enrollmentRate/dropoutRate de golpe desde la
  // formula, ignorando el valor previo, lo que borraba en el MISMO turno
  // cualquier bono que un programa (PASO 4c) acabara de aplicar (PASO 8
  // corre despues). Este test simula exactamente esa secuencia (PASO 4c
  // seguido de PASO 8) y falla si el bono del programa no persiste.
  it("un bono de programa aplicado antes de updateEducationLevels persiste (no lo borra el recalculo)", () => {
    const sinPrograma = crearEstadoBase();
    const resultadoSinPrograma = updateEducationLevels(sinPrograma);
    const tertiarySinPrograma = resultadoSinPrograma.find((l) => l.level === "TERTIARY")!.dropoutRate;

    const conPrograma = crearEstadoBase();
    applyScholarshipProgram(conPrograma); // simula PASO 4c
    const resultadoConPrograma = updateEducationLevels(conPrograma); // simula PASO 8
    const tertiaryConPrograma = resultadoConPrograma.find((l) => l.level === "TERTIARY")!.dropoutRate;

    expect(tertiaryConPrograma).toBeLessThan(tertiarySinPrograma);
  });

  it("TEACHER_TRAINING aplicado antes de updateEducationLevels persiste en qualityIndex", () => {
    const sinPrograma = crearEstadoBase();
    const resultadoSinPrograma = updateEducationLevels(sinPrograma);
    const primarySinPrograma = resultadoSinPrograma.find((l) => l.level === "PRIMARY")!.qualityIndex;

    const conPrograma = crearEstadoBase();
    applyTeacherTrainingProgram(conPrograma);
    const resultadoConPrograma = updateEducationLevels(conPrograma);
    const primaryConPrograma = resultadoConPrograma.find((l) => l.level === "PRIMARY")!.qualityIndex;

    expect(primaryConPrograma).toBeGreaterThan(primarySinPrograma);
  });
});

describe("calculateAggregateEducationLevel", () => {
  it("promedia los 3 niveles por igual", () => {
    const levels = crearNiveles({
      PRIMARY: { qualityIndex: 60 },
      SECONDARY: { qualityIndex: 60 },
      TERTIARY: { qualityIndex: 60 },
    });
    expect(calculateAggregateEducationLevel(levels)).toBe(60);
  });

  it("devuelve 0 si no hay niveles (partida sin catalogo aun)", () => {
    expect(calculateAggregateEducationLevel([])).toBe(0);
  });
});

describe("produccion de teachers/engineers", () => {
  it("mas presupuesto en superior produce mas teachers y engineers", () => {
    const stateBajo = crearEstadoBase({
      ministries: [crearMinisterioEducacion({ subDecisions: { superior: 10 } })],
    });
    const stateAlto = crearEstadoBase({
      ministries: [crearMinisterioEducacion({ subDecisions: { superior: 80 } })],
    });
    expect(calculateTeacherProduction(stateAlto)).toBeGreaterThan(calculateTeacherProduction(stateBajo));
    expect(calculateEngineerProduction(stateAlto)).toBeGreaterThan(calculateEngineerProduction(stateBajo));
  });

  it("enfoqueSTEM alto produce mas engineers sin afectar teachers", () => {
    const stateHumanidades = crearEstadoBase({
      ministries: [crearMinisterioEducacion({ subDecisions: { superior: 34, enfoqueSTEM: 10 } })],
    });
    const stateSTEM = crearEstadoBase({
      ministries: [crearMinisterioEducacion({ subDecisions: { superior: 34, enfoqueSTEM: 90 } })],
    });
    expect(calculateEngineerProduction(stateSTEM)).toBeGreaterThan(calculateEngineerProduction(stateHumanidades));
    expect(calculateTeacherProduction(stateSTEM)).toBe(calculateTeacherProduction(stateHumanidades));
  });

  it("sin ministerio de Educacion, produccion es 0", () => {
    const state = crearEstadoBase({ ministries: [] });
    expect(calculateTeacherProduction(state)).toBe(0);
    expect(calculateEngineerProduction(state)).toBe(0);
  });

  it("mas matricula en primaria/secundaria sube la demanda de docentes", () => {
    const stateBaja = crearEstadoBase({ educationLevels: crearNiveles({ PRIMARY: { enrollmentRate: 20 }, SECONDARY: { enrollmentRate: 20 } }) });
    const stateAlta = crearEstadoBase({ educationLevels: crearNiveles({ PRIMARY: { enrollmentRate: 95 }, SECONDARY: { enrollmentRate: 95 } }) });
    expect(calculateTeacherDemand(stateAlta)).toBeGreaterThan(calculateTeacherDemand(stateBaja));
  });
});

describe("programas operativos de Educacion", () => {
  it("applyScholarshipProgram baja dropoutRate en TERTIARY hacia un minimo", () => {
    const state = crearEstadoBase();
    const before = state.educationLevels.find((l) => l.level === "TERTIARY")!.dropoutRate;
    applyScholarshipProgram(state);
    const after = state.educationLevels.find((l) => l.level === "TERTIARY")!.dropoutRate;
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThanOrEqual(before * BALANCE.SCHOLARSHIP_DROPOUT_MIN_RATIO);
  });

  it("applyLiteracyCampaign sube enrollmentRate en PRIMARY hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.educationLevels.find((l) => l.level === "PRIMARY")!.enrollmentRate;
    applyLiteracyCampaign(state);
    const after = state.educationLevels.find((l) => l.level === "PRIMARY")!.enrollmentRate;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThanOrEqual(BALANCE.LITERACY_ENROLLMENT_MAX);
  });

  it("applyTeacherTrainingProgram sube qualityIndex en los 3 niveles", () => {
    const state = crearEstadoBase();
    const before = state.educationLevels.map((l) => l.qualityIndex);
    applyTeacherTrainingProgram(state);
    const after = state.educationLevels.map((l) => l.qualityIndex);
    for (let i = 0; i < before.length; i++) {
      expect(after[i]).toBeGreaterThan(before[i]);
    }
  });

  it("los programas no exceden sus limites tras aplicarse repetidamente", () => {
    const state = crearEstadoBase();
    for (let i = 0; i < 50; i++) applyLiteracyCampaign(state);
    const primary = state.educationLevels.find((l) => l.level === "PRIMARY")!;
    expect(primary.enrollmentRate).toBeLessThanOrEqual(BALANCE.LITERACY_ENROLLMENT_MAX);
  });
});

describe("detectTeacherStrike / applyTeacherStrikeEffects", () => {
  it("no dispara huelga si todos los niveles estan sobre el umbral", () => {
    const state = crearEstadoBase({ educationLevels: crearNiveles({ PRIMARY: { qualityIndex: 80 }, SECONDARY: { qualityIndex: 80 }, TERTIARY: { qualityIndex: 80 } }) });
    const rng = createRNG("no-strike");
    expect(detectTeacherStrike(state, rng)).toEqual([]);
  });

  it("puede disparar huelga si el peor nivel esta bajo el umbral (prob favorable)", () => {
    const state = crearEstadoBase({ educationLevels: crearNiveles({ PRIMARY: { qualityIndex: 5 } }) });
    // Semilla que produce un roll bajo (rng() < BASE_PROB) — probamos varias.
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const rng = createRNG(`strike-seed-${i}`);
      if (detectTeacherStrike(state, rng).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("applyTeacherStrikeEffects penaliza el nivel afectado y decrementa remainingMonths", () => {
    const state = crearEstadoBase();
    const primaryBefore = state.educationLevels.find((l) => l.level === "PRIMARY")!.qualityIndex;
    state.events.push({
      id: "strike-1",
      type: "TEACHER_STRIKE",
      severity: 50,
      year: state.currentYear,
      month: state.currentMonth,
      description: "huelga",
      effectsApplied: {
        level: "PRIMARY",
        qualityPenalty: BALANCE.TEACHER_STRIKE_QUALITY_PENALTY,
        durationMonths: 2,
        remainingMonths: 2,
      },
      resolvedAt: null,
    });
    applyTeacherStrikeEffects(state);
    const primaryAfter = state.educationLevels.find((l) => l.level === "PRIMARY")!.qualityIndex;
    expect(primaryAfter).toBe(Math.max(0, primaryBefore - BALANCE.TEACHER_STRIKE_QUALITY_PENALTY));
    expect((state.events[0].effectsApplied as Record<string, unknown>).remainingMonths).toBe(1);
    expect(state.events[0].resolvedAt).toBeNull();
  });

  it("applyTeacherStrikeEffects resuelve el evento cuando remainingMonths llega a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "strike-1",
      type: "TEACHER_STRIKE",
      severity: 50,
      year: state.currentYear,
      month: state.currentMonth,
      description: "huelga",
      effectsApplied: { level: "PRIMARY", qualityPenalty: 10, durationMonths: 1, remainingMonths: 1 },
      resolvedAt: null,
    });
    applyTeacherStrikeEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("detectBrainDrain / applyBrainDrainEffects", () => {
  it("no dispara con aprobacion alta", () => {
    const state = crearEstadoBase();
    const rng = createRNG("no-drain");
    expect(detectBrainDrain(state, rng, 80)).toEqual([]);
  });

  it("no dispara si no hay stock de engineers ni teachers para perder", () => {
    const state = crearEstadoBase({ resourceStocks: [] });
    const rng = createRNG("test");
    expect(detectBrainDrain(state, rng, 10)).toEqual([]);
  });

  it("puede disparar con aprobacion baja y stock disponible (prob favorable)", () => {
    const state = crearEstadoBase({
      resourceStocks: [{ id: "rs1", resourceType: "engineers", quantity: 100 }],
    });
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const rng = createRNG(`drain-seed-${i}`);
      if (detectBrainDrain(state, rng, 10).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("applyBrainDrainEffects descuenta del stock lo que emigro", () => {
    const state = crearEstadoBase({
      resourceStocks: [{ id: "rs1", resourceType: "engineers", quantity: 100 }],
    });
    state.events.push({
      id: "drain-1",
      type: "BRAIN_DRAIN",
      severity: 50,
      year: state.currentYear,
      month: state.currentMonth,
      description: "fuga",
      effectsApplied: { engineersLost: 25, teachersLost: 0 },
      resolvedAt: null,
    });
    applyBrainDrainEffects(state);
    expect(state.resourceStocks.find((s) => s.resourceType === "engineers")?.quantity).toBe(75);
  });

  it("applyBrainDrainEffects nunca deja el stock negativo", () => {
    const state = crearEstadoBase({
      resourceStocks: [{ id: "rs1", resourceType: "engineers", quantity: 10 }],
    });
    state.events.push({
      id: "drain-1",
      type: "BRAIN_DRAIN",
      severity: 50,
      year: state.currentYear,
      month: state.currentMonth,
      description: "fuga",
      effectsApplied: { engineersLost: 999, teachersLost: 0 },
      resolvedAt: null,
    });
    applyBrainDrainEffects(state);
    expect(state.resourceStocks.find((s) => s.resourceType === "engineers")?.quantity).toBe(0);
  });
});
