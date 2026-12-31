import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, SocialProgramCoverageState } from "@/lib/engine/types";
import {
  calculateGroupCoverage,
  calculateGroupEffectiveness,
  updateSocialProgramCoverages,
  calculatePovertyWithSocialPrograms,
  calculateEngineersDemand,
  applyChildWelfareProgram,
  applyElderlyPensionProgram,
  applyWomenEmpowermentProgram,
  detectWelfareFraudScandal,
  applyWelfareFraudScandalEffects,
  detectMarginalizedGroupProtest,
  applyMarginalizedGroupProtestEffects,
} from "@/lib/engine/social-development";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";

function crearMinisterioDesarrolloSocial(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-ds",
    key: "SOCIAL_DEVELOPMENT",
    budgetPercent: 12,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { focalizacion: 50, prioridadNinos: 25, prioridadAdultosMayores: 25, prioridadMujeres: 25 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearCoberturas(overrides?: Partial<Record<SocialProgramCoverageState["group"], Partial<SocialProgramCoverageState>>>): SocialProgramCoverageState[] {
  const base: Record<SocialProgramCoverageState["group"], SocialProgramCoverageState> = {
    CHILDREN: { id: "sp1", group: "CHILDREN", coverageRate: 30, effectivenessRate: 35 },
    ELDERLY: { id: "sp2", group: "ELDERLY", coverageRate: 30, effectivenessRate: 35 },
    WOMEN: { id: "sp3", group: "WOMEN", coverageRate: 30, effectivenessRate: 35 },
  };
  for (const [group, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[group as SocialProgramCoverageState["group"]], patch);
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
    crimeRate: 30,
    foodSecurity: 60,
    educationLevel: 50,
    inflation: 5,
    lifeExpectancy: 68,
    ministries: [crearMinisterioDesarrolloSocial()],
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
    justiceCaseloads: [],
    agricultureSectors: [],
    socialProgramCoverages: crearCoberturas(),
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

describe("calculateGroupCoverage", () => {
  it("mas prioridad del grupo sube su coverageRate", () => {
    const stateBajo = crearEstadoBase({ ministries: [crearMinisterioDesarrolloSocial({ subDecisions: { prioridadNinos: 5 } })] });
    const stateAlto = crearEstadoBase({ ministries: [crearMinisterioDesarrolloSocial({ subDecisions: { prioridadNinos: 95 } })] });
    expect(calculateGroupCoverage(stateAlto, "CHILDREN")).toBeGreaterThan(calculateGroupCoverage(stateBajo, "CHILDREN"));
  });

  it("mas universalidad (focalizacion alta) sube coverageRate", () => {
    const stateFocalizado = crearEstadoBase({ ministries: [crearMinisterioDesarrolloSocial({ subDecisions: { focalizacion: 5 } })] });
    const stateUniversal = crearEstadoBase({ ministries: [crearMinisterioDesarrolloSocial({ subDecisions: { focalizacion: 95 } })] });
    expect(calculateGroupCoverage(stateUniversal, "CHILDREN")).toBeGreaterThan(calculateGroupCoverage(stateFocalizado, "CHILDREN"));
  });

  it("una penalidad (crisis activa) reduce la cobertura calculada", () => {
    const state = crearEstadoBase();
    expect(calculateGroupCoverage(state, "CHILDREN", 1000)).toBe(0);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioDesarrolloSocial({ efficiency: 100, subDecisions: { prioridadNinos: 100, focalizacion: 100 } })] });
    expect(calculateGroupCoverage(state, "CHILDREN")).toBeLessThanOrEqual(100);
  });
});

describe("calculateGroupEffectiveness", () => {
  it("mas focalizacion (universalidad baja) sube effectivenessRate", () => {
    const stateUniversal = crearEstadoBase({ ministries: [crearMinisterioDesarrolloSocial({ subDecisions: { focalizacion: 95 } })] });
    const stateFocalizado = crearEstadoBase({ ministries: [crearMinisterioDesarrolloSocial({ subDecisions: { focalizacion: 5 } })] });
    expect(calculateGroupEffectiveness(stateFocalizado, "CHILDREN")).toBeGreaterThan(calculateGroupEffectiveness(stateUniversal, "CHILDREN"));
  });

  it("una penalidad (crisis activa) reduce la efectividad calculada", () => {
    const state = crearEstadoBase();
    expect(calculateGroupEffectiveness(state, "CHILDREN", 1000)).toBe(0);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioDesarrolloSocial({ efficiency: 100, subDecisions: { focalizacion: 0 } })] });
    expect(calculateGroupEffectiveness(state, "CHILDREN")).toBeLessThanOrEqual(100);
  });
});

describe("updateSocialProgramCoverages", () => {
  it("devuelve los 3 grupos siempre, incluso sin catalogo previo", () => {
    const state = crearEstadoBase({ socialProgramCoverages: [] });
    const coverages = updateSocialProgramCoverages(state);
    expect(coverages).toHaveLength(3);
    expect(coverages.map((c) => c.group).sort()).toEqual(["CHILDREN", "ELDERLY", "WOMEN"]);
  });

  it("preserva el id existente de cada grupo", () => {
    const state = crearEstadoBase();
    const coverages = updateSocialProgramCoverages(state);
    expect(coverages.find((c) => c.group === "CHILDREN")?.id).toBe("sp1");
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalCoverage = state.socialProgramCoverages[0].coverageRate;
    updateSocialProgramCoverages(state);
    expect(state.socialProgramCoverages[0].coverageRate).toBe(originalCoverage);
  });

  // Regresion: mismo bug que los 6 ministerios anteriores (ver
  // EDUCATION_CATALOG_DRIFT_RATE en balance.ts) — coverageRate/
  // effectivenessRate deben CONVERGER hacia el objetivo de formula.
  it("un bono de programa aplicado antes de updateSocialProgramCoverages persiste (no lo borra el recalculo)", () => {
    const sinPrograma = crearEstadoBase();
    const resultadoSinPrograma = updateSocialProgramCoverages(sinPrograma);
    const childrenSinPrograma = resultadoSinPrograma.find((c) => c.group === "CHILDREN")!.coverageRate;

    const conPrograma = crearEstadoBase();
    applyChildWelfareProgram(conPrograma); // simula PASO 4c
    const resultadoConPrograma = updateSocialProgramCoverages(conPrograma); // simula PASO 8
    const childrenConPrograma = resultadoConPrograma.find((c) => c.group === "CHILDREN")!.coverageRate;

    expect(childrenConPrograma).toBeGreaterThan(childrenSinPrograma);
  });
});

describe("calculatePovertyWithSocialPrograms", () => {
  it("mas cobertura×efectividad baja la pobreza respecto al legacy", () => {
    const stateBajo = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 5, effectivenessRate: 5 }, ELDERLY: { coverageRate: 5, effectivenessRate: 5 }, WOMEN: { coverageRate: 5, effectivenessRate: 5 } }) });
    const stateAlto = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 90, effectivenessRate: 90 }, ELDERLY: { coverageRate: 90, effectivenessRate: 90 }, WOMEN: { coverageRate: 90, effectivenessRate: 90 } }) });
    expect(calculatePovertyWithSocialPrograms(stateAlto)).toBeLessThan(calculatePovertyWithSocialPrograms(stateBajo));
  });

  it("sin catalogo, coincide con la pobreza legacy", () => {
    const state = crearEstadoBase({ socialProgramCoverages: [] });
    expect(calculatePovertyWithSocialPrograms(state)).toBeGreaterThan(0);
  });

  it("acepta un array de coberturas explicito (para snapshot.ts)", () => {
    const state = crearEstadoBase({ socialProgramCoverages: [] });
    const freshCoverages = crearCoberturas({ CHILDREN: { coverageRate: 80, effectivenessRate: 80 } });
    expect(calculatePovertyWithSocialPrograms(state, freshCoverages)).toBeGreaterThanOrEqual(0);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ povertyRate: 100, socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 0, effectivenessRate: 0 } }) });
    expect(calculatePovertyWithSocialPrograms(state)).toBeLessThanOrEqual(100);
  });
});

describe("calculateEngineersDemand", () => {
  it("mas cobertura total sube la demanda de engineers", () => {
    const stateBajo = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 5 }, ELDERLY: { coverageRate: 5 }, WOMEN: { coverageRate: 5 } }) });
    const stateAlto = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 90 }, ELDERLY: { coverageRate: 90 }, WOMEN: { coverageRate: 90 } }) });
    expect(calculateEngineersDemand(stateAlto)).toBeGreaterThan(calculateEngineersDemand(stateBajo));
  });

  it("sin ministerio de Desarrollo Social, demanda es 0", () => {
    expect(calculateEngineersDemand(crearEstadoBase({ ministries: [] }))).toBe(0);
  });
});

describe("programas operativos de Desarrollo Social", () => {
  it("applyChildWelfareProgram sube coverageRate de CHILDREN hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.socialProgramCoverages.find((c) => c.group === "CHILDREN")!.coverageRate;
    applyChildWelfareProgram(state);
    const after = state.socialProgramCoverages.find((c) => c.group === "CHILDREN")!.coverageRate;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThanOrEqual(BALANCE.CHILD_WELFARE_COVERAGE_MAX);
  });

  it("applyElderlyPensionProgram sube coverageRate de ELDERLY hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.socialProgramCoverages.find((c) => c.group === "ELDERLY")!.coverageRate;
    applyElderlyPensionProgram(state);
    const after = state.socialProgramCoverages.find((c) => c.group === "ELDERLY")!.coverageRate;
    expect(after).toBeGreaterThan(before);
  });

  it("applyWomenEmpowermentProgram sube coverageRate de WOMEN hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.socialProgramCoverages.find((c) => c.group === "WOMEN")!.coverageRate;
    applyWomenEmpowermentProgram(state);
    const after = state.socialProgramCoverages.find((c) => c.group === "WOMEN")!.coverageRate;
    expect(after).toBeGreaterThan(before);
  });

  it("los programas no exceden sus limites tras aplicarse repetidamente", () => {
    const state = crearEstadoBase();
    for (let i = 0; i < 50; i++) applyChildWelfareProgram(state);
    expect(state.socialProgramCoverages.find((c) => c.group === "CHILDREN")!.coverageRate).toBeLessThanOrEqual(
      BALANCE.CHILD_WELFARE_COVERAGE_MAX,
    );
  });
});

describe("detectWelfareFraudScandal / applyWelfareFraudScandalEffects", () => {
  it("no dispara con corrupcion interna baja", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioDesarrolloSocial({ internalCorruption: 5 })],
      socialProgramCoverages: crearCoberturas({ CHILDREN: { effectivenessRate: 5 } }),
    });
    expect(detectWelfareFraudScandal(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con efectividad promedio alta, aunque la corrupcion sea alta", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioDesarrolloSocial({ internalCorruption: 90 })],
      socialProgramCoverages: crearCoberturas({ CHILDREN: { effectivenessRate: 90 }, ELDERLY: { effectivenessRate: 90 }, WOMEN: { effectivenessRate: 90 } }),
    });
    expect(detectWelfareFraudScandal(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con corrupcion alta y efectividad baja (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioDesarrolloSocial({ internalCorruption: 90 })],
        socialProgramCoverages: crearCoberturas({ CHILDREN: { effectivenessRate: 5 }, ELDERLY: { effectivenessRate: 5 }, WOMEN: { effectivenessRate: 5 } }),
      });
      if (detectWelfareFraudScandal(state, createRNG(`fraud-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, penaliza transparencia de inmediato", () => {
    let ev = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioDesarrolloSocial({ internalCorruption: 90 })],
        socialProgramCoverages: crearCoberturas({ CHILDREN: { effectivenessRate: 5 }, ELDERLY: { effectivenessRate: 5 }, WOMEN: { effectivenessRate: 5 } }),
      });
      const before = state.regimeMetrics.transparency;
      const result = detectWelfareFraudScandal(state, createRNG(`fraud2-${i}`));
      if (result.length > 0) {
        expect(state.regimeMetrics.transparency).toBeLessThan(before);
        ev = result[0];
      }
    }
    expect(ev).not.toBeNull();
  });

  it("applyWelfareFraudScandalEffects decrementa remainingMonths y resuelve al llegar a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "fraud-1", type: "WELFARE_FRAUD_SCANDAL", severity: 60, year: state.currentYear, month: state.currentMonth,
      description: "fraude", effectsApplied: { coveragePenalty: 12, durationMonths: 1, remainingMonths: 1 }, resolvedAt: null,
    });
    applyWelfareFraudScandalEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("detectMarginalizedGroupProtest / applyMarginalizedGroupProtestEffects", () => {
  it("no dispara con pobreza baja", () => {
    const state = crearEstadoBase({ povertyRate: 10, socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 5 } }) });
    expect(detectMarginalizedGroupProtest(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con cobertura alta en todos los grupos, aunque la pobreza sea alta", () => {
    const state = crearEstadoBase({
      povertyRate: 60,
      socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 90 }, ELDERLY: { coverageRate: 90 }, WOMEN: { coverageRate: 90 } }),
    });
    expect(detectMarginalizedGroupProtest(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con pobreza alta y cobertura critica en un grupo (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({ povertyRate: 60, socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 5 } }) });
      if (detectMarginalizedGroupProtest(state, createRNG(`protest-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("applyMarginalizedGroupProtestEffects decrementa remainingMonths y resuelve al llegar a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "protest-1", type: "MARGINALIZED_GROUP_PROTEST", severity: 70, year: state.currentYear, month: state.currentMonth,
      description: "protesta", effectsApplied: { group: "CHILDREN", effectivenessPenalty: 12, durationMonths: 1, remainingMonths: 1 }, resolvedAt: null,
    });
    applyMarginalizedGroupProtestEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});
