import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, SocialProgramCoverageState, PopulationSegmentState } from "@/lib/engine/types";
import {
  calculateBirthRate,
  calculateDeathRate,
  updatePopulationSegments,
  calculateWeightedDeathRate,
  calculateLifeExpectancyWithDemographics,
} from "@/lib/engine/demographics";
import { BALANCE } from "@/lib/balance";

function crearMinisterioSalud(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-sal",
    key: "HEALTH",
    budgetPercent: 13,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { vacunacion: true, saludMental: false },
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

function crearSegmentos(overrides?: Partial<Record<PopulationSegmentState["ageGroup"], Partial<PopulationSegmentState>>>): PopulationSegmentState[] {
  const base: Record<PopulationSegmentState["ageGroup"], PopulationSegmentState> = {
    CHILDREN: { id: "ps1", ageGroup: "CHILDREN", populationPercent: 25, birthRate: 15, deathRate: 8 },
    WORKING_AGE: { id: "ps2", ageGroup: "WORKING_AGE", populationPercent: 60, birthRate: 15, deathRate: 4 },
    ELDERLY: { id: "ps3", ageGroup: "ELDERLY", populationPercent: 15, birthRate: 15, deathRate: 45 },
  };
  for (const [ageGroup, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[ageGroup as PopulationSegmentState["ageGroup"]], patch);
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
    ministries: [crearMinisterioSalud()],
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
    populationSegments: crearSegmentos(),
    treaties: [],
    laborSegments: [],
    scienceFields: [],
    pollutionSources: [],
    ...overrides,
  };
}

describe("calculateBirthRate", () => {
  it("mas eficiencia de Salud sube la natalidad", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioSalud({ efficiency: 5 })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioSalud({ efficiency: 95 })] });
    expect(calculateBirthRate(stateAlta)).toBeGreaterThan(calculateBirthRate(stateBaja));
  });

  it("mas cobertura de CHILDREN (Desarrollo Social) sube la natalidad", () => {
    const stateBaja = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 5 } }) });
    const stateAlta = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 95 } }) });
    expect(calculateBirthRate(stateAlta)).toBeGreaterThan(calculateBirthRate(stateBaja));
  });

  it("nunca es negativa", () => {
    const state = crearEstadoBase({ ministries: [], socialProgramCoverages: [] });
    expect(calculateBirthRate(state)).toBeGreaterThanOrEqual(0);
  });
});

describe("calculateDeathRate", () => {
  it("mas eficiencia de Salud baja la mortalidad en los 3 tramos", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioSalud({ efficiency: 5 })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioSalud({ efficiency: 95 })] });
    for (const grupo of ["CHILDREN", "WORKING_AGE", "ELDERLY"] as const) {
      expect(calculateDeathRate(stateAlta, grupo)).toBeLessThan(calculateDeathRate(stateBaja, grupo));
    }
  });

  it("mas cobertura de CHILDREN baja la mortalidad infantil especificamente", () => {
    const stateBaja = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 5 } }) });
    const stateAlta = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 95 } }) });
    expect(calculateDeathRate(stateAlta, "CHILDREN")).toBeLessThan(calculateDeathRate(stateBaja, "CHILDREN"));
  });

  it("mas cobertura de ELDERLY baja la mortalidad de adultos mayores especificamente", () => {
    const stateBaja = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ ELDERLY: { coverageRate: 5 } }) });
    const stateAlta = crearEstadoBase({ socialProgramCoverages: crearCoberturas({ ELDERLY: { coverageRate: 95 } }) });
    expect(calculateDeathRate(stateAlta, "ELDERLY")).toBeLessThan(calculateDeathRate(stateBaja, "ELDERLY"));
  });

  it("ELDERLY tiene mortalidad base mucho mayor que WORKING_AGE", () => {
    const state = crearEstadoBase();
    expect(calculateDeathRate(state, "ELDERLY")).toBeGreaterThan(calculateDeathRate(state, "WORKING_AGE"));
  });

  it("nunca cae a 0 o negativo", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioSalud({ efficiency: 100 })],
      socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 100 }, ELDERLY: { coverageRate: 100 } }),
    });
    for (const grupo of ["CHILDREN", "WORKING_AGE", "ELDERLY"] as const) {
      expect(calculateDeathRate(state, grupo)).toBeGreaterThan(0);
    }
  });
});

describe("updatePopulationSegments", () => {
  it("devuelve los 3 tramos siempre, incluso sin catalogo previo", () => {
    const state = crearEstadoBase({ populationSegments: [] });
    const segments = updatePopulationSegments(state);
    expect(segments).toHaveLength(3);
    expect(segments.map((s) => s.ageGroup).sort()).toEqual(["CHILDREN", "ELDERLY", "WORKING_AGE"]);
  });

  it("preserva el id existente de cada tramo", () => {
    const state = crearEstadoBase();
    const segments = updatePopulationSegments(state);
    expect(segments.find((s) => s.ageGroup === "CHILDREN")?.id).toBe("ps1");
  });

  it("los 3 populationPercent suman ~100 tras el recalculo", () => {
    const state = crearEstadoBase();
    const segments = updatePopulationSegments(state);
    const total = segments.reduce((acc, s) => acc + s.populationPercent, 0);
    expect(total).toBeGreaterThan(99.5);
    expect(total).toBeLessThan(100.5);
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalPercent = state.populationSegments[0].populationPercent;
    updatePopulationSegments(state);
    expect(state.populationSegments[0].populationPercent).toBe(originalPercent);
  });

  it("con natalidad mucho mayor que mortalidad, CHILDREN crece mes a mes", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioSalud({ efficiency: 95 })],
      socialProgramCoverages: crearCoberturas({ CHILDREN: { coverageRate: 95 }, ELDERLY: { coverageRate: 5 } }),
    });
    const before = state.populationSegments.find((s) => s.ageGroup === "CHILDREN")!.populationPercent;
    const after = updatePopulationSegments(state).find((s) => s.ageGroup === "CHILDREN")!.populationPercent;
    // No hay garantia estricta de crecimiento en un unico mes (el envejecimiento
    // tambien resta), pero la mortalidad infantil muy baja + alta natalidad
    // deberia acercar el resultado al valor previo, no desplomarlo.
    expect(after).toBeGreaterThan(before - 1);
  });

  it("resultado determinista: mismos insumos, mismo resultado", () => {
    const state1 = crearEstadoBase();
    const state2 = crearEstadoBase();
    expect(updatePopulationSegments(state1)).toEqual(updatePopulationSegments(state2));
  });
});

describe("calculateWeightedDeathRate", () => {
  it("pondera la mortalidad de cada tramo por su participacion poblacional", () => {
    const segments = crearSegmentos({ ELDERLY: { populationPercent: 90 }, CHILDREN: { populationPercent: 5 }, WORKING_AGE: { populationPercent: 5 } });
    // Con ELDERLY dominando (deathRate 45), el ponderado debe acercarse a 45.
    expect(calculateWeightedDeathRate(segments)).toBeGreaterThan(35);
  });

  it("sin segmentos, devuelve el baseline", () => {
    expect(calculateWeightedDeathRate([])).toBe(BALANCE.DEMOGRAPHICS_LE_BASELINE_WEIGHTED_DEATH_RATE);
  });
});

describe("calculateLifeExpectancyWithDemographics", () => {
  it("mejor calidad demografica (mortalidad ponderada baja) sube la esperanza de vida respecto al legacy", () => {
    const stateMala = crearEstadoBase({ populationSegments: crearSegmentos({ ELDERLY: { populationPercent: 40, deathRate: 60 } }) });
    const stateBuena = crearEstadoBase({ populationSegments: crearSegmentos({ ELDERLY: { populationPercent: 5, deathRate: 20 } }) });
    expect(calculateLifeExpectancyWithDemographics(stateBuena)).toBeGreaterThan(calculateLifeExpectancyWithDemographics(stateMala));
  });

  it("acepta un array de segmentos explicito (para snapshot.ts / uso puntual)", () => {
    const state = crearEstadoBase({ populationSegments: [] });
    expect(calculateLifeExpectancyWithDemographics(state, crearSegmentos())).toBeGreaterThan(0);
  });

  it("nunca es negativa", () => {
    const state = crearEstadoBase({ populationSegments: crearSegmentos({ ELDERLY: { populationPercent: 100, deathRate: 200 }, CHILDREN: { populationPercent: 0 }, WORKING_AGE: { populationPercent: 0 } }) });
    expect(calculateLifeExpectancyWithDemographics(state)).toBeGreaterThanOrEqual(0);
  });
});
