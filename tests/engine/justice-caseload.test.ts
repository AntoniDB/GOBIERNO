import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, JusticeCaseloadState, JudicialCaseState, RegionState } from "@/lib/engine/types";
import {
  calculateCaseloadBacklog,
  calculateCaseloadConviction,
  updateJusticeCaseloads,
  calculatePrisonCapacityDemand,
  applyAntiCorruptionTaskforceProgram,
  applyFastTrackCourtsProgram,
  applyJudicialTrainingProgram,
  detectJudicialBacklogCrisis,
  applyJudicialBacklogCrisisEffects,
  detectImpunityScandal,
  calculateRegionalJusticeAccessPressure,
  applyRegionalJusticeAccessPressure,
} from "@/lib/engine/justice-caseload";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";

function crearMinisterioJusticia(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-just",
    key: "JUSTICE",
    budgetPercent: 8,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { juecesContratados: 500, prioridadCorrupcion: 50, durezaPenal: 50 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearCaseloads(overrides?: Partial<Record<JusticeCaseloadState["caseType"], Partial<JusticeCaseloadState>>>): JusticeCaseloadState[] {
  const base: Record<JusticeCaseloadState["caseType"], JusticeCaseloadState> = {
    CORRUPTION: { id: "jc1", caseType: "CORRUPTION", backlogRate: 40, convictionRate: 35 },
    CRIMINAL: { id: "jc2", caseType: "CRIMINAL", backlogRate: 40, convictionRate: 40 },
    CIVIL: { id: "jc3", caseType: "CIVIL", backlogRate: 35, convictionRate: 45 },
  };
  for (const [caseType, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[caseType as JusticeCaseloadState["caseType"]], patch);
  }
  return Object.values(base);
}

function crearCaso(overrides?: Partial<JudicialCaseState>): JudicialCaseState {
  return {
    id: "case-1",
    defendantOfficialId: "off-1",
    caseType: "CORRUPTION",
    currentPhase: "INVESTIGATION",
    monthsInPhase: 1,
    evidenceStrength: 50,
    prosecutorId: null,
    judgeId: null,
    verdict: null,
    sentenceMonths: null,
    ...overrides,
  };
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
    crimeRate: 30,
    foodSecurity: 60,
    educationLevel: 50,
    inflation: 5,
    lifeExpectancy: 68,
    ministries: [crearMinisterioJusticia()],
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
    educationLevels: [],
    economicSectors: [],
    securityCategories: [],
    defenseBranches: [],
    justiceCaseloads: crearCaseloads(),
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

describe("calculateCaseloadBacklog", () => {
  it("mas dotacion efectiva (prioridadCorrupcion alta) baja el backlog de CORRUPTION", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioJusticia({ subDecisions: { prioridadCorrupcion: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioJusticia({ subDecisions: { prioridadCorrupcion: 95 } })] });
    expect(calculateCaseloadBacklog(stateAlta, "CORRUPTION")).toBeLessThan(calculateCaseloadBacklog(stateBaja, "CORRUPTION"));
  });

  it("prioridadCorrupcion alta sube el backlog de CRIMINAL (compiten por la misma dotacion)", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioJusticia({ subDecisions: { prioridadCorrupcion: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioJusticia({ subDecisions: { prioridadCorrupcion: 95 } })] });
    expect(calculateCaseloadBacklog(stateAlta, "CRIMINAL")).toBeGreaterThan(calculateCaseloadBacklog(stateBaja, "CRIMINAL"));
  });

  it("mas casos activos reales de un tipo sube su backlog", () => {
    const pocos = crearEstadoBase({ judicialCases: [crearCaso()] });
    const muchos = crearEstadoBase({ judicialCases: Array.from({ length: 10 }, (_, i) => crearCaso({ id: `case-${i}` })) });
    expect(calculateCaseloadBacklog(muchos, "CORRUPTION")).toBeGreaterThan(calculateCaseloadBacklog(pocos, "CORRUPTION"));
  });

  it("casos CLOSED no cuentan para el backlog", () => {
    const abiertos = crearEstadoBase({ judicialCases: Array.from({ length: 5 }, (_, i) => crearCaso({ id: `case-${i}`, currentPhase: "INVESTIGATION" })) });
    const cerrados = crearEstadoBase({ judicialCases: Array.from({ length: 5 }, (_, i) => crearCaso({ id: `case-${i}`, currentPhase: "CLOSED" })) });
    expect(calculateCaseloadBacklog(cerrados, "CORRUPTION")).toBeLessThan(calculateCaseloadBacklog(abiertos, "CORRUPTION"));
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ judicialCases: Array.from({ length: 200 }, (_, i) => crearCaso({ id: `case-${i}` })) });
    expect(calculateCaseloadBacklog(state, "CORRUPTION")).toBeLessThanOrEqual(100);
  });
});

describe("calculateCaseloadConviction", () => {
  it("mas durezaPenal sube convictionRate en CORRUPTION/CRIMINAL", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioJusticia({ subDecisions: { durezaPenal: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioJusticia({ subDecisions: { durezaPenal: 95 } })] });
    expect(calculateCaseloadConviction(stateAlta, "CRIMINAL")).toBeGreaterThan(calculateCaseloadConviction(stateBaja, "CRIMINAL"));
  });

  it("durezaPenal no afecta convictionRate de CIVIL (no es penal)", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioJusticia({ subDecisions: { durezaPenal: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioJusticia({ subDecisions: { durezaPenal: 95 } })] });
    expect(calculateCaseloadConviction(stateAlta, "CIVIL")).toBeCloseTo(calculateCaseloadConviction(stateBaja, "CIVIL"), 5);
  });

  it("una penalidad (crisis activa) reduce la tasa de condena calculada", () => {
    const state = crearEstadoBase();
    expect(calculateCaseloadConviction(state, "CORRUPTION", 1000)).toBe(0);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioJusticia({ efficiency: 100, subDecisions: { durezaPenal: 100 } })] });
    expect(calculateCaseloadConviction(state, "CRIMINAL")).toBeLessThanOrEqual(100);
  });
});

describe("updateJusticeCaseloads", () => {
  it("devuelve los 3 tipos siempre, incluso sin catalogo previo", () => {
    const state = crearEstadoBase({ justiceCaseloads: [] });
    const caseloads = updateJusticeCaseloads(state);
    expect(caseloads).toHaveLength(3);
    expect(caseloads.map((c) => c.caseType).sort()).toEqual(["CIVIL", "CORRUPTION", "CRIMINAL"]);
  });

  it("preserva el id existente de cada tipo", () => {
    const state = crearEstadoBase();
    const caseloads = updateJusticeCaseloads(state);
    expect(caseloads.find((c) => c.caseType === "CORRUPTION")?.id).toBe("jc1");
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalBacklog = state.justiceCaseloads[0].backlogRate;
    updateJusticeCaseloads(state);
    expect(state.justiceCaseloads[0].backlogRate).toBe(originalBacklog);
  });

  // Regresion: mismo bug que Educacion/Economia/Seguridad/Defensa (ver
  // EDUCATION_CATALOG_DRIFT_RATE en balance.ts) — backlogRate/convictionRate
  // deben CONVERGER hacia el objetivo de formula, no saltar de golpe.
  it("un bono de programa aplicado antes de updateJusticeCaseloads persiste (no lo borra el recalculo)", () => {
    const sinPrograma = crearEstadoBase();
    const resultadoSinPrograma = updateJusticeCaseloads(sinPrograma);
    const corrupcionSinPrograma = resultadoSinPrograma.find((c) => c.caseType === "CORRUPTION")!.backlogRate;

    const conPrograma = crearEstadoBase();
    applyAntiCorruptionTaskforceProgram(conPrograma); // simula PASO 4c
    const resultadoConPrograma = updateJusticeCaseloads(conPrograma); // simula PASO 8/PASO 9
    const corrupcionConPrograma = resultadoConPrograma.find((c) => c.caseType === "CORRUPTION")!.backlogRate;

    expect(corrupcionConPrograma).toBeLessThan(corrupcionSinPrograma);
  });
});

describe("calculatePrisonCapacityDemand", () => {
  it("mas backlog×condena en CORRUPTION/CRIMINAL sube la demanda de prison_capacity", () => {
    const stateBajo = crearEstadoBase({ justiceCaseloads: crearCaseloads({ CORRUPTION: { backlogRate: 10, convictionRate: 10 }, CRIMINAL: { backlogRate: 10, convictionRate: 10 } }) });
    const stateAlto = crearEstadoBase({ justiceCaseloads: crearCaseloads({ CORRUPTION: { backlogRate: 90, convictionRate: 90 }, CRIMINAL: { backlogRate: 90, convictionRate: 90 } }) });
    expect(calculatePrisonCapacityDemand(stateAlto)).toBeGreaterThan(calculatePrisonCapacityDemand(stateBajo));
  });

  it("sin ministerio de Justicia, demanda es 0", () => {
    expect(calculatePrisonCapacityDemand(crearEstadoBase({ ministries: [] }))).toBe(0);
  });
});

describe("programas operativos de Justicia", () => {
  it("applyAntiCorruptionTaskforceProgram baja backlogRate de CORRUPTION hacia un minimo", () => {
    const state = crearEstadoBase();
    const before = state.justiceCaseloads.find((c) => c.caseType === "CORRUPTION")!.backlogRate;
    applyAntiCorruptionTaskforceProgram(state);
    const after = state.justiceCaseloads.find((c) => c.caseType === "CORRUPTION")!.backlogRate;
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThanOrEqual(BALANCE.ANTI_CORRUPTION_TASKFORCE_BACKLOG_MIN);
  });

  it("applyFastTrackCourtsProgram baja backlogRate de CRIMINAL hacia un minimo", () => {
    const state = crearEstadoBase();
    const before = state.justiceCaseloads.find((c) => c.caseType === "CRIMINAL")!.backlogRate;
    applyFastTrackCourtsProgram(state);
    const after = state.justiceCaseloads.find((c) => c.caseType === "CRIMINAL")!.backlogRate;
    expect(after).toBeLessThan(before);
  });

  it("applyJudicialTrainingProgram sube convictionRate en los 3 tipos hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.justiceCaseloads.map((c) => c.convictionRate);
    applyJudicialTrainingProgram(state);
    const after = state.justiceCaseloads.map((c) => c.convictionRate);
    for (let i = 0; i < before.length; i++) expect(after[i]).toBeGreaterThan(before[i]);
  });

  it("los programas no exceden sus limites tras aplicarse repetidamente", () => {
    const state = crearEstadoBase();
    for (let i = 0; i < 50; i++) applyAntiCorruptionTaskforceProgram(state);
    expect(state.justiceCaseloads.find((c) => c.caseType === "CORRUPTION")!.backlogRate).toBeGreaterThanOrEqual(
      BALANCE.ANTI_CORRUPTION_TASKFORCE_BACKLOG_MIN,
    );
  });
});

describe("detectJudicialBacklogCrisis / applyJudicialBacklogCrisisEffects", () => {
  it("no dispara con eficiencia ministerial alta", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioJusticia({ efficiency: 100, budgetPercent: 30 })],
      justiceCaseloads: crearCaseloads({ CORRUPTION: { backlogRate: 90 } }),
    });
    expect(detectJudicialBacklogCrisis(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con backlog bajo, aunque la eficiencia sea baja", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioJusticia({ efficiency: 5, budgetPercent: 2 })],
      justiceCaseloads: crearCaseloads({ CORRUPTION: { backlogRate: 5 }, CRIMINAL: { backlogRate: 5 }, CIVIL: { backlogRate: 5 } }),
    });
    expect(detectJudicialBacklogCrisis(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con eficiencia baja y backlog critico (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioJusticia({ efficiency: 5, budgetPercent: 2 })],
        justiceCaseloads: crearCaseloads({ CORRUPTION: { backlogRate: 90 } }),
      });
      if (detectJudicialBacklogCrisis(state, createRNG(`backlog-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("applyJudicialBacklogCrisisEffects decrementa remainingMonths y resuelve al llegar a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "backlog-1", type: "JUDICIAL_BACKLOG_CRISIS", severity: 70, year: state.currentYear, month: state.currentMonth,
      description: "mora", effectsApplied: { caseType: "CORRUPTION", convictionPenalty: 15, durationMonths: 1, remainingMonths: 1 }, resolvedAt: null,
    });
    applyJudicialBacklogCrisisEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("detectImpunityScandal", () => {
  it("no dispara con independencia judicial alta", () => {
    const state = crearEstadoBase({
      regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 90, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60 },
      justiceCaseloads: crearCaseloads({ CORRUPTION: { convictionRate: 5 } }),
    });
    expect(detectImpunityScandal(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con convictionRate de CORRUPTION alta, aunque la independencia sea baja", () => {
    const state = crearEstadoBase({
      regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 10, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60 },
      justiceCaseloads: crearCaseloads({ CORRUPTION: { convictionRate: 90 } }),
    });
    expect(detectImpunityScandal(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con independencia baja y convictionRate de CORRUPTION baja (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({
        regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 10, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60 },
        justiceCaseloads: crearCaseloads({ CORRUPTION: { convictionRate: 5 } }),
      });
      if (detectImpunityScandal(state, createRNG(`impunity-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, penaliza judicialIndependence de inmediato", () => {
    let ev = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({
        regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 10, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60 },
        justiceCaseloads: crearCaseloads({ CORRUPTION: { convictionRate: 5 } }),
      });
      const before = state.regimeMetrics.judicialIndependence;
      const result = detectImpunityScandal(state, createRNG(`impunity2-${i}`));
      if (result.length > 0) {
        expect(state.regimeMetrics.judicialIndependence).toBeLessThan(before);
        ev = result[0];
      }
    }
    expect(ev).not.toBeNull();
  });
});

function crearRegionJusticia(overrides?: Partial<RegionState>): RegionState {
  return {
    id: "region-1",
    name: "Región de Prueba",
    type: "RURAL",
    populationPercent: 50,
    povertyRate: 30,
    infrastructureLevel: 40,
    accessModifier: 0.5,
    povertyModifier: 1.0,
    healthCoverage: { primary: { facilities: 1, beds: 50, operationalCost: 100_000 }, secondary: { facilities: 0, beds: 0, operationalCost: 0 }, tertiary: { facilities: 0, beds: 0, operationalCost: 0 } },
    ...overrides,
  };
}

describe("Justicia Capa A — presión regional sobre independencia judicial (Fase 4)", () => {
  describe("calculateRegionalJusticeAccessPressure", () => {
    it("acceso promedio neutro (0.5) no penaliza", () => {
      const state = crearEstadoBase({
        regions: [
          crearRegionJusticia({ id: "r1", populationPercent: 50, accessModifier: 0.5 }),
          crearRegionJusticia({ id: "r2", populationPercent: 50, accessModifier: 0.5 }),
        ],
      });
      expect(calculateRegionalJusticeAccessPressure(state)).toBe(0);
    });

    it("mal acceso promedio (accessModifier alto) penaliza (negativo)", () => {
      const state = crearEstadoBase({
        regions: [crearRegionJusticia({ id: "r1", populationPercent: 100, accessModifier: 0.9 })],
      });
      expect(calculateRegionalJusticeAccessPressure(state)).toBeLessThan(0);
    });

    it("buen acceso promedio (accessModifier bajo) NUNCA bonifica — asimetrico a proposito", () => {
      const state = crearEstadoBase({
        regions: [crearRegionJusticia({ id: "r1", populationPercent: 100, accessModifier: 0.1 })],
      });
      expect(calculateRegionalJusticeAccessPressure(state)).toBe(0);
    });

    it("sin regiones, no hay presion", () => {
      const state = crearEstadoBase({ regions: [] });
      expect(calculateRegionalJusticeAccessPressure(state)).toBe(0);
    });

    it("acotado a -JUSTICE_REGIONAL_ACCESS_CAP", () => {
      const state = crearEstadoBase({
        regions: [crearRegionJusticia({ id: "r1", populationPercent: 100, accessModifier: 1.0 })],
      });
      expect(calculateRegionalJusticeAccessPressure(state)).toBeGreaterThanOrEqual(-BALANCE.JUSTICE_REGIONAL_ACCESS_CAP);
    });
  });

  describe("applyRegionalJusticeAccessPressure", () => {
    it("resta la presion de regimeMetrics.judicialIndependence", () => {
      const state = crearEstadoBase({
        regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60 },
        regions: [crearRegionJusticia({ id: "r1", populationPercent: 100, accessModifier: 0.9 })],
      });
      applyRegionalJusticeAccessPressure(state);
      expect(state.regimeMetrics.judicialIndependence).toBeLessThan(60);
    });

    it("sin regiones, no modifica judicialIndependence", () => {
      const state = crearEstadoBase({
        regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60 },
        regions: [],
      });
      applyRegionalJusticeAccessPressure(state);
      expect(state.regimeMetrics.judicialIndependence).toBe(60);
    });

    it("nunca baja de 0", () => {
      const state = crearEstadoBase({
        regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 2, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60 },
        regions: [crearRegionJusticia({ id: "r1", populationPercent: 100, accessModifier: 1.0 })],
      });
      applyRegionalJusticeAccessPressure(state);
      expect(state.regimeMetrics.judicialIndependence).toBeGreaterThanOrEqual(0);
    });
  });
});
