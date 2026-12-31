import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, ResourceStockState } from "@/lib/engine/types";
import {
  calculateResourceFlows,
  calculateResourceEfficiency,
  updateResourceStocks,
  applyResourceDecay,
  processResourceBalance,
  RESOURCE_TYPES,
} from "@/lib/engine/resource-balance";
import { BALANCE } from "@/lib/balance";

function crearMinisterio(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-test",
    key: "HEALTH",
    budgetPercent: 10,
    efficiency: 50,
    internalCorruption: 5,
    subDecisions: {},
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearStock(resourceType: string, quantity: number): ResourceStockState {
  return { id: `rs-${resourceType}`, resourceType, quantity };
}

function crearEstadoBase(overrides?: Partial<GameState>): GameState {
  return {
    countryName: "Test",
    currentYear: 2024,
    currentMonth: 1,
    treasury: 1000000,
    population: 10000000,
    seed: "test",
    gdp: 30000000000,
    povertyRate: 25,
    unemploymentRate: 8,
    sickRate: 5,
    crimeRate: 15,
    foodSecurity: 60,
    educationLevel: 50,
    inflation: 5,
    lifeExpectancy: 68,
    ministries: [],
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
    resourceStocks: [],
    consecutiveLowApprovalMonths: 0,
    sanctionsMultiplier: 1,
    tradeGoods: [],
    tradeFlows: [],
    tradeBalance: 0,
    totalImports: 0,
    totalExports: 0,
    programs: [],
    regions: [],
    diseases: [],
    diseasePrevalences: [],
    diseaseMortality: 0,
    healthEfficiencyStreak: 0,
    consecutiveSaturationMonths: {},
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

describe("calculateResourceFlows", () => {
  it("calcula produccion desde los ministerios con eficiencia (fallback sin perfil)", () => {
    const ministries: MinistryState[] = [
      crearMinisterio({
        key: "TEST_UNPROFILED_MINISTRY",
        efficiency: 80,
        producedResources: { industrial_output: 10 },
      }),
    ];
    const { production } = calculateResourceFlows(ministries);
    // 10 * (80/100) = 8
    expect(production["industrial_output"]).toBeCloseTo(8, 0);
  });

  it("calcula consumo desde los ministerios (fallback sin perfil)", () => {
    const ministries: MinistryState[] = [
      crearMinisterio({
        key: "TEST_UNPROFILED_MINISTRY",
        consumedResources: { industrial_output: 15, infrastructure_capacity: 5 },
      }),
    ];
    const { consumption } = calculateResourceFlows(ministries);
    expect(consumption["industrial_output"]).toBe(15);
    expect(consumption["infrastructure_capacity"]).toBe(5);
  });

  it("suma produccion de multiples ministerios (fallback sin perfil)", () => {
    const ministries: MinistryState[] = [
      crearMinisterio({
        id: "min-unprofiled1",
        key: "TEST_UNPROFILED_MINISTRY",
        efficiency: 100,
        producedResources: { teachers: 20 },
      }),
      crearMinisterio({
        id: "min-unprofiled2",
        key: "TEST_UNPROFILED_MINISTRY",
        efficiency: 50,
        producedResources: { medical_professionals: 10 },
      }),
    ];
    const { production } = calculateResourceFlows(ministries);
    expect(production["teachers"]).toBeCloseTo(20, 0);
    expect(production["medical_professionals"]).toBeCloseTo(5, 0);
  });

  it("usa perfiles dinamicos cuando el ministerio los declara (HEALTH/EDUCATION)", () => {
    // Con state, HEALTH consume medical_professionals via computeConsumption
    // y EDUCATION los produce via computeProduction.
    const state = crearEstadoBase({
      population: 10_000_000,
      regions: [
        {
          id: "r1",
          name: "Capital",
          type: "URBAN",
          populationPercent: 100,
          povertyRate: 20,
          infrastructureLevel: 70,
          accessModifier: 0.2,
          povertyModifier: 1,
          healthCoverage: {
            primary: { facilities: 5, beds: 500, operationalCost: 1_000_000 },
            secondary: { facilities: 2, beds: 200, operationalCost: 500_000 },
            tertiary: { facilities: 1, beds: 100, operationalCost: 1_000_000 },
          },
        },
      ],
      ministries: [
        crearMinisterio({
          id: "min-edu",
          key: "EDUCATION",
          budgetPercent: 16,
          efficiency: 60,
        }),
        crearMinisterio({
          id: "min-hea",
          key: "HEALTH",
        }),
      ],
    });
    const { production, consumption } = calculateResourceFlows(state.ministries, state);
// Produccion: 0.16 * 0.60 * 10M * 0.00095 = 912
    expect(production["medical_professionals"]).toBeCloseTo(912, 0);
    // Demanda: (500+200+100) * 0.2 = 160
    expect(consumption["medical_professionals"]).toBeCloseTo(160, 0);
  });
});

describe("updateResourceStocks", () => {
  it("produccion sin consumo acumula stock", () => {
    const stocks: ResourceStockState[] = [];
    const production = { medical_professionals: 10 };
    const consumption = {};
    const result = updateResourceStocks(stocks, production, consumption);
    expect(result.find((s) => s.resourceType === "medical_professionals")?.quantity).toBe(10);
  });

  it("consumo sin produccion reduce stock con floor 0", () => {
    const stocks: ResourceStockState[] = [crearStock("soldiers", 5)];
    const production = {};
    const consumption = { soldiers: 10 };
    const result = updateResourceStocks(stocks, production, consumption);
    const soldiers = result.find((s) => s.resourceType === "soldiers");
    expect(soldiers?.quantity).toBe(0);
  });

  it("produccion y consumo combinados", () => {
    const stocks: ResourceStockState[] = [crearStock("engineers", 100)];
    const production = { engineers: 20 };
    const consumption = { engineers: 15 };
    const result = updateResourceStocks(stocks, production, consumption);
    const eng = result.find((s) => s.resourceType === "engineers");
    expect(eng?.quantity).toBe(105);
  });
});

describe("calculateResourceEfficiency", () => {
  it("sin recursos consumidos, eficiencia nominal (1.0)", () => {
    const ministry = crearMinisterio({ consumedResources: {} });
    const stocks: ResourceStockState[] = [];
    const eff = calculateResourceEfficiency(ministry, stocks);
    expect(eff).toBe(1.0);
  });

  it("con deficit, factor de eficiencia < 1.0", () => {
    const ministry = crearMinisterio({
      consumedResources: { medical_professionals: 100 },
    });
    const stocks: ResourceStockState[] = [crearStock("medical_professionals", 40)];
    const eff = calculateResourceEfficiency(ministry, stocks);
    // deficit factor = 40/100 = 0.4
    expect(eff).toBe(0.4);
  });

  it("con stock suficiente, factor de eficiencia >= 1.0", () => {
    const ministry = crearMinisterio({
      consumedResources: { medical_professionals: 100 },
    });
    const stocks: ResourceStockState[] = [crearStock("medical_professionals", 150)];
    const eff = calculateResourceEfficiency(ministry, stocks);
    // surplus = 50, bonus = 1 - exp(-50/20) ≈ 0.92, capped at 0.2 → 1 + 0.2*0.92 ≈ 1.18
    expect(eff).toBeGreaterThanOrEqual(1.0);
  });

  it("bonus por excedente no supera el cap", () => {
    const ministry = crearMinisterio({
      consumedResources: { teachers: 10 },
    });
    const stocks: ResourceStockState[] = [crearStock("teachers", 10000)];
    const eff = calculateResourceEfficiency(ministry, stocks);
    // Max bonus = 1 + SURPLUS_BONUS_CAP = 1.2
    expect(eff).toBeLessThanOrEqual(1 + BALANCE.RESOURCE_SURPLUS_BONUS_CAP + 0.01);
  });

  it("respeta el floor de eficiencia", () => {
    const ministry = crearMinisterio({
      consumedResources: { soldiers: 100 },
    });
    const stocks: ResourceStockState[] = [crearStock("soldiers", 0)];
    const eff = calculateResourceEfficiency(ministry, stocks);
    expect(eff).toBe(BALANCE.RESOURCE_EFFICIENCY_FLOOR);
  });

  it("combina factores de multiples recursos", () => {
    const ministry = crearMinisterio({
      consumedResources: {
        medical_professionals: 50,
        engineers: 20,
      },
    });
    const stocks: ResourceStockState[] = [
      crearStock("medical_professionals", 25),  // deficit 0.5
      crearStock("engineers", 10),                // deficit 0.5
    ];
    const eff = calculateResourceEfficiency(ministry, stocks);
    // 0.5 * 0.5 = 0.25, clamped to floor
    expect(eff).toBe(BALANCE.RESOURCE_EFFICIENCY_FLOOR);
  });
});

describe("applyResourceDecay", () => {
  it("aplica decaimiento solo al excedente", () => {
    const stocks: ResourceStockState[] = [crearStock("engineers", 200)];
    const consumption = { engineers: 100 }; // surplus = 100
    const result = applyResourceDecay(stocks, consumption);
    // decay = 100 * 0.015 = 1.5 → new qty = 200 - 1.5 = 198.5
    expect(result[0].quantity).toBeCloseTo(198.5, 1);
  });

  it("no aplica decaimiento si no hay excedente", () => {
    const stocks: ResourceStockState[] = [crearStock("soldiers", 50)];
    const consumption = { soldiers: 60 }; // no surplus
    const result = applyResourceDecay(stocks, consumption);
    expect(result[0].quantity).toBe(50);
  });
});

describe("processResourceBalance", () => {
  it("orquesta el flujo completo: produce → consume → actualiza stock → ajusta eficiencia (fallback sin perfil)", () => {
    const state = crearEstadoBase({
      ministries: [
        crearMinisterio({
          id: "min-unprofiled-prod",
          // Claves sinteticas, deliberadamente fuera del roster de 8
          // ministerios reales: este test verifica el fallback "ministerio
          // SIN perfil registrado" y una clave real (AGRICULTURE, JUSTICE,
          // ECONOMY...) ya colisiono 3 veces al ir ganando perfil propio en
          // F3.2/F3.4/F3.5 — con claves que ningun MINISTRY_RESOURCE_
          // PROFILES pueda reclamar nunca, el test queda a prueba de las
          // sesiones F3.6/F3.7 que aun faltan (Agricultura, Desarrollo Social).
          // Dos claves DISTINTAS (no solo dos ids) porque el assert de abajo
          // busca la consumidora por `key` — con la misma clave encontraria
          // la primera coincidencia (la productora) en vez de la consumidora.
          key: "TEST_UNPROFILED_MINISTRY_PRODUCER",
          efficiency: 100,
          producedResources: { teachers: 50 },
        }),
        crearMinisterio({
          id: "min-unprofiled-cons",
          key: "TEST_UNPROFILED_MINISTRY_CONSUMER",
          efficiency: 50,
          consumedResources: { teachers: 30 },
        }),
      ],
      resourceStocks: [],
    });

    processResourceBalance(state);

    // Stock de teachers: prod=50, cons=30 → 20 en stock
    const teacherStock = state.resourceStocks.find((s) => s.resourceType === "teachers");
    expect(teacherStock?.quantity).toBeGreaterThanOrEqual(19); // con decaimiento

    // Eficiencia del ministerio sin perfil propio ajustada: consume 30 teachers, stock 20 → deficit 0.667
    // eff = 50 * 0.667 = 33.3
    const consMin = state.ministries.find((m) => m.key === "TEST_UNPROFILED_MINISTRY_CONSUMER");
    expect(consMin?.efficiency).toBeCloseTo(33.3, 0);
  });

  it("ministerio sin dependencias no se ve afectado", () => {
    const state = crearEstadoBase({
      ministries: [
        crearMinisterio({
          id: "min-unprofiled-none",
          key: "TEST_UNPROFILED_MINISTRY",
          efficiency: 60,
          producedResources: {},
          consumedResources: {},
        }),
      ],
      resourceStocks: [],
    });

    const effBefore = state.ministries[0].efficiency;
    processResourceBalance(state);
    const effAfter = state.ministries[0].efficiency;
    // Sin consumir nada, eficiencia no cambia
    expect(effAfter).toBe(effBefore);
  });
});
