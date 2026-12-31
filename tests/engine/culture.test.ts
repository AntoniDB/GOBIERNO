import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, RegimeMetricsState } from "@/lib/engine/types";
import { applyCulturalInvestmentRegimePressure } from "@/lib/engine/culture";
import { BALANCE } from "@/lib/balance";

function crearMinisterioCultura(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-cul",
    key: "CULTURE",
    budgetPercent: 1,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { inversionCultural: 30, preservacionPatrimonio: 40 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearMetricasRegimen(overrides?: Partial<RegimeMetricsState>): RegimeMetricsState {
  return {
    powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60,
    politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60,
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
    ministries: [crearMinisterioCultura()],
    officials: [],
    parties: [],
    senators: [],
    activeLaws: [],
    judicialCases: [],
    organisms: [],
    socialClasses: [],
    regimeMetrics: crearMetricasRegimen(),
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
    scienceFields: [],
    pollutionSources: [],
    ...overrides,
  };
}

describe("applyCulturalInvestmentRegimePressure", () => {
  it("inversion cultural alta sube politicalPluralism", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioCultura({ subDecisions: { inversionCultural: 90 } })] });
    const before = state.regimeMetrics.politicalPluralism;
    applyCulturalInvestmentRegimePressure(state);
    expect(state.regimeMetrics.politicalPluralism).toBeGreaterThan(before);
  });

  it("desinversion cultural baja politicalPluralism", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioCultura({ subDecisions: { inversionCultural: 5 } })] });
    const before = state.regimeMetrics.politicalPluralism;
    applyCulturalInvestmentRegimePressure(state);
    expect(state.regimeMetrics.politicalPluralism).toBeLessThan(before);
  });

  it("inversion intermedia no cambia politicalPluralism", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioCultura({ subDecisions: { inversionCultural: 40 } })] });
    const before = state.regimeMetrics.politicalPluralism;
    applyCulturalInvestmentRegimePressure(state);
    expect(state.regimeMetrics.politicalPluralism).toBe(before);
  });

  it("nunca excede [0, 100]", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioCultura({ subDecisions: { inversionCultural: 90 } })],
      regimeMetrics: crearMetricasRegimen({ politicalPluralism: 99.8 }),
    });
    applyCulturalInvestmentRegimePressure(state);
    expect(state.regimeMetrics.politicalPluralism).toBeLessThanOrEqual(100);
  });

  it("sin ministerio de Cultura, usa el valor de siembra por defecto (30, por debajo del umbral de desinversion no aplica)", () => {
    const state = crearEstadoBase({ ministries: [] });
    const before = state.regimeMetrics.politicalPluralism;
    applyCulturalInvestmentRegimePressure(state);
    // 30 esta entre CULTURE_DISINVESTMENT_THRESHOLD (20) y CULTURE_INVESTMENT_THRESHOLD (60): sin cambio.
    expect(state.regimeMetrics.politicalPluralism).toBe(before);
    expect(BALANCE.CULTURE_DISINVESTMENT_THRESHOLD).toBeLessThan(30);
    expect(30).toBeLessThan(BALANCE.CULTURE_INVESTMENT_THRESHOLD);
  });
});
