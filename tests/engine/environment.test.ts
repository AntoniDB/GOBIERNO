import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, AgricultureSectorState } from "@/lib/engine/types";
import { calculateEnvironmentalQuality, calculateFoodSecurityWithEnvironment } from "@/lib/engine/environment";

function crearMinisterioAmbiente(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-amb",
    key: "ENVIRONMENT",
    budgetPercent: 2,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { regulacionAmbiental: 40, inversionEnergiasLimpias: 30 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearSectoresAgricolas(): AgricultureSectorState[] {
  return [
    { id: "as1", sector: "SMALLHOLDER", yield: 40, landShare: 50 },
    { id: "as2", sector: "AGROINDUSTRY", yield: 40, landShare: 50 },
  ];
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
    ministries: [crearMinisterioAmbiente()],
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
    agricultureSectors: crearSectoresAgricolas(),
    socialProgramCoverages: [],
    infrastructures: [],
    countries: [],
    populationSegments: [],
    treaties: [],
    ...overrides,
  };
}

describe("calculateEnvironmentalQuality", () => {
  it("mas regulacion ambiental sube la calidad", () => {
    const stateLaxa = crearEstadoBase({ ministries: [crearMinisterioAmbiente({ subDecisions: { regulacionAmbiental: 5 } })] });
    const stateEstricta = crearEstadoBase({ ministries: [crearMinisterioAmbiente({ subDecisions: { regulacionAmbiental: 95 } })] });
    expect(calculateEnvironmentalQuality(stateEstricta)).toBeGreaterThan(calculateEnvironmentalQuality(stateLaxa));
  });

  it("mas eficiencia ministerial sube la calidad", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioAmbiente({ efficiency: 5 })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioAmbiente({ efficiency: 95 })] });
    expect(calculateEnvironmentalQuality(stateAlta)).toBeGreaterThan(calculateEnvironmentalQuality(stateBaja));
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioAmbiente({ efficiency: 100, subDecisions: { regulacionAmbiental: 100 } })] });
    expect(calculateEnvironmentalQuality(state)).toBeLessThanOrEqual(100);
  });
});

describe("calculateFoodSecurityWithEnvironment", () => {
  it("mejor calidad ambiental sube la seguridad alimentaria respecto al legacy", () => {
    const stateMala = crearEstadoBase({ ministries: [crearMinisterioAmbiente({ efficiency: 5, subDecisions: { regulacionAmbiental: 5 } })] });
    const stateBuena = crearEstadoBase({ ministries: [crearMinisterioAmbiente({ efficiency: 95, subDecisions: { regulacionAmbiental: 95 } })] });
    expect(calculateFoodSecurityWithEnvironment(stateBuena)).toBeGreaterThan(calculateFoodSecurityWithEnvironment(stateMala));
  });

  it("acepta un array de sectores agricolas explicito (para snapshot.ts)", () => {
    const state = crearEstadoBase({ agricultureSectors: [] });
    expect(calculateFoodSecurityWithEnvironment(state, crearSectoresAgricolas())).toBeGreaterThan(0);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioAmbiente({ efficiency: 100, subDecisions: { regulacionAmbiental: 100 } })],
      agricultureSectors: crearSectoresAgricolas().map((s) => ({ ...s, yield: 100 })),
    });
    expect(calculateFoodSecurityWithEnvironment(state)).toBeLessThanOrEqual(100);
  });
});
