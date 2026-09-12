import { describe, it, expect } from "vitest";
import type { GameState, MinistryState } from "@/lib/engine/types";
import { calculateUnemploymentWithLabor } from "@/lib/engine/labor";

function crearMinisterioTrabajo(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-tra",
    key: "LABOR",
    budgetPercent: 2,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { regulacionLaboral: 50, inversionCapacitacion: 40 },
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
    ministries: [crearMinisterioTrabajo()],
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
    ...overrides,
  };
}

describe("calculateUnemploymentWithLabor", () => {
  it("mas inversion en capacitacion baja el desempleo", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 95 } })] });
    expect(calculateUnemploymentWithLabor(stateAlta)).toBeLessThan(calculateUnemploymentWithLabor(stateBaja));
  });

  it("regulacion laboral muy protectora sube un poco el desempleo (rigidez)", () => {
    const stateFlexible = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ subDecisions: { regulacionLaboral: 5 } })] });
    const stateProtectora = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ subDecisions: { regulacionLaboral: 95 } })] });
    expect(calculateUnemploymentWithLabor(stateProtectora)).toBeGreaterThan(calculateUnemploymentWithLabor(stateFlexible));
  });

  it("mas eficiencia ministerial baja el desempleo", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ efficiency: 5 })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ efficiency: 95 })] });
    expect(calculateUnemploymentWithLabor(stateAlta)).toBeLessThan(calculateUnemploymentWithLabor(stateBaja));
  });

  it("clampa a [2, 50]", () => {
    const stateMin = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ efficiency: 100, subDecisions: { inversionCapacitacion: 100, regulacionLaboral: 0 } })] });
    expect(calculateUnemploymentWithLabor(stateMin)).toBeGreaterThanOrEqual(2);

    const stateMax = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ efficiency: 0, subDecisions: { inversionCapacitacion: 0, regulacionLaboral: 100 } })] });
    expect(calculateUnemploymentWithLabor(stateMax)).toBeLessThanOrEqual(50);
  });
});
