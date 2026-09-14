import { describe, it, expect } from "vitest";
import type { GameState, MinistryState } from "@/lib/engine/types";
import { calculateEngineerProductionFromScienceTech } from "@/lib/engine/science-tech";

function crearMinisterioCienciaTecnologia(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-cyt",
    key: "SCIENCE_TECH",
    budgetPercent: 2,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { inversionInvestigacion: 40, vinculacionUniversidades: 40 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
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
    ministries: [crearMinisterioCienciaTecnologia()],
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
    socialProgramCoverages: [],
    infrastructures: [],
    countries: [],
    populationSegments: [],
    treaties: [],
    laborSegments: [],
    ...overrides,
  };
}

describe("calculateEngineerProductionFromScienceTech", () => {
  it("mas vinculacion con universidades sube la produccion de engineers", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { vinculacionUniversidades: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { vinculacionUniversidades: 95 } })] });
    expect(calculateEngineerProductionFromScienceTech(stateAlta)).toBeGreaterThan(calculateEngineerProductionFromScienceTech(stateBaja));
  });

  it("mas eficiencia ministerial sube la produccion", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ efficiency: 5 })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ efficiency: 95 })] });
    expect(calculateEngineerProductionFromScienceTech(stateAlta)).toBeGreaterThan(calculateEngineerProductionFromScienceTech(stateBaja));
  });

  it("sin ministerio de Ciencia y Tecnologia, produccion es 0", () => {
    expect(calculateEngineerProductionFromScienceTech(crearEstadoBase({ ministries: [] }))).toBe(0);
  });

  it("nunca es negativa", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ efficiency: 0, subDecisions: { vinculacionUniversidades: 0 } })] });
    expect(calculateEngineerProductionFromScienceTech(state)).toBeGreaterThanOrEqual(0);
  });
});
