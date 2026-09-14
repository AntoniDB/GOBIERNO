import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, AgricultureSectorState, RegionState } from "@/lib/engine/types";
import { calculateEnvironmentalQuality, calculateFoodSecurityWithEnvironment, detectNaturalDisaster } from "@/lib/engine/environment";
import { createRNG } from "@/lib/rng";
import { BALANCE } from "@/lib/balance";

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

function crearRegion(overrides?: Partial<RegionState>): RegionState {
  return {
    id: "region-1",
    name: "Región de Prueba",
    type: "RURAL",
    populationPercent: 20,
    povertyRate: 30,
    infrastructureLevel: 40,
    accessModifier: 0.5,
    povertyModifier: 1.0,
    healthCoverage: { primary: { facilities: 1, beds: 50, operationalCost: 100_000 }, secondary: { facilities: 0, beds: 0, operationalCost: 0 }, tertiary: { facilities: 0, beds: 0, operationalCost: 0 } },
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

describe("detectNaturalDisaster (cierra PHASE2.md #8, sept 2026)", () => {
  it("no dispara con calidad ambiental buena, aunque haya regiones rurales", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioAmbiente({ efficiency: 95, subDecisions: { regulacionAmbiental: 95 } })],
      regions: [crearRegion({ id: "r1" })],
    });
    expect(calculateEnvironmentalQuality(state)).toBeGreaterThanOrEqual(BALANCE.NATURAL_DISASTER_QUALITY_THRESHOLD);
    expect(detectNaturalDisaster(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara sin regiones RURAL, aunque la calidad sea mala", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioAmbiente({ efficiency: 5, subDecisions: { regulacionAmbiental: 5 } })],
      regions: [crearRegion({ id: "r1", type: "URBAN" })],
    });
    expect(detectNaturalDisaster(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con calidad ambiental mala y regiones rurales (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 150 && !disparo; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioAmbiente({ efficiency: 5, subDecisions: { regulacionAmbiental: 5 } })],
        regions: [crearRegion({ id: "r1" })],
      });
      if (detectNaturalDisaster(state, createRNG(`disaster-${i}`)).length > 0) disparo = true;
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, reduce infrastructureLevel de la region rural afectada", () => {
    let ev = null;
    let stateFinal: GameState | null = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioAmbiente({ efficiency: 5, subDecisions: { regulacionAmbiental: 5 } })],
        regions: [crearRegion({ id: "r1", infrastructureLevel: 40 })],
      });
      const result = detectNaturalDisaster(state, createRNG(`disaster-fx-${i}`));
      if (result.length > 0) { ev = result[0]; stateFinal = state; }
    }
    expect(ev).not.toBeNull();
    expect(stateFinal!.regions[0].infrastructureLevel).toBe(40 - BALANCE.NATURAL_DISASTER_INFRA_PENALTY);
  });

  it("nunca baja infrastructureLevel de 0", () => {
    let ev = null;
    let stateFinal: GameState | null = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioAmbiente({ efficiency: 5, subDecisions: { regulacionAmbiental: 5 } })],
        regions: [crearRegion({ id: "r1", infrastructureLevel: 5 })],
      });
      const result = detectNaturalDisaster(state, createRNG(`disaster-floor-${i}`));
      if (result.length > 0) { ev = result[0]; stateFinal = state; }
    }
    expect(ev).not.toBeNull();
    expect(stateFinal!.regions[0].infrastructureLevel).toBeGreaterThanOrEqual(0);
  });
});
