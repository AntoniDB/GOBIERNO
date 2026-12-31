import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, AgricultureSectorState, TradeGoodState, TradeFlowState } from "@/lib/engine/types";
import {
  calculateSectorYield,
  updateAgricultureSectors,
  calculateWeightedYieldFactor,
  calculateFoodImportCoverage,
  calculateFoodSecurityWithTrade,
  calculateIndustrialOutputDemand,
  applySmallholderSupportProgram,
  applyAgribusinessModernizationProgram,
  applyRuralInfrastructureProgram,
  detectDrought,
  applyDroughtEffects,
  detectCropBlight,
  applyCropBlightEffects,
} from "@/lib/engine/agriculture";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";

function crearMinisterioAgricultura(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-agro",
    key: "AGRICULTURE",
    budgetPercent: 10,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { subsidioPequenoProductor: 50, infraestructuraRural: 50 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearSectores(overrides?: Partial<Record<AgricultureSectorState["sector"], Partial<AgricultureSectorState>>>): AgricultureSectorState[] {
  const base: Record<AgricultureSectorState["sector"], AgricultureSectorState> = {
    SMALLHOLDER: { id: "as1", sector: "SMALLHOLDER", yield: 40, landShare: 50 },
    AGROINDUSTRY: { id: "as2", sector: "AGROINDUSTRY", yield: 40, landShare: 50 },
  };
  for (const [sector, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[sector as AgricultureSectorState["sector"]], patch);
  }
  return Object.values(base);
}

function crearBienComercial(overrides?: Partial<TradeGoodState>): TradeGoodState {
  return {
    id: "tgood-granos",
    gameId: "game-1",
    key: "granos_basicos",
    category: "AGRICULTURAL_STAPLE",
    name: "Granos básicos",
    description: null,
    baseCostPerUnit: 30,
    unitDescription: "Ración mensual para 500 personas",
    demandPerCapita: 0.002,
    ...overrides,
  };
}

function crearFlujoComercial(overrides?: Partial<TradeFlowState>): TradeFlowState {
  return {
    id: "tflow-granos",
    gameId: "game-1",
    tradeGoodId: "tgood-granos",
    direction: "IMPORT",
    monthlyVolume: 12_000,
    targetVolume: 12_000,
    unitCost: 30,
    sanctionsMultiplier: 1,
    monthlyCost: 360_000,
    isActive: true,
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
    ministries: [crearMinisterioAgricultura()],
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
    tradeGoods: [crearBienComercial()],
    tradeFlows: [crearFlujoComercial()],
    tradeBalance: 0,
    totalImports: 0,
    totalExports: 0,
    pendingDecisions: [],
    educationLevels: [],
    economicSectors: [],
    securityCategories: [],
    defenseBranches: [],
    justiceCaseloads: [],
    agricultureSectors: crearSectores(),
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

describe("calculateSectorYield", () => {
  it("mas subsidioPequenoProductor sube yield de SMALLHOLDER", () => {
    const stateBajo = crearEstadoBase({ ministries: [crearMinisterioAgricultura({ subDecisions: { subsidioPequenoProductor: 5 } })] });
    const stateAlto = crearEstadoBase({ ministries: [crearMinisterioAgricultura({ subDecisions: { subsidioPequenoProductor: 95 } })] });
    expect(calculateSectorYield(stateAlto, "SMALLHOLDER")).toBeGreaterThan(calculateSectorYield(stateBajo, "SMALLHOLDER"));
  });

  it("mas subsidioPequenoProductor baja yield de AGROINDUSTRY (compiten por el mismo apoyo)", () => {
    const stateBajo = crearEstadoBase({ ministries: [crearMinisterioAgricultura({ subDecisions: { subsidioPequenoProductor: 5 } })] });
    const stateAlto = crearEstadoBase({ ministries: [crearMinisterioAgricultura({ subDecisions: { subsidioPequenoProductor: 95 } })] });
    expect(calculateSectorYield(stateAlto, "AGROINDUSTRY")).toBeLessThan(calculateSectorYield(stateBajo, "AGROINDUSTRY"));
  });

  it("mas infraestructuraRural beneficia mas a SMALLHOLDER que a AGROINDUSTRY", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioAgricultura({ subDecisions: { infraestructuraRural: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioAgricultura({ subDecisions: { infraestructuraRural: 95 } })] });

    const deltaSmallholder = calculateSectorYield(stateAlta, "SMALLHOLDER") - calculateSectorYield(stateBaja, "SMALLHOLDER");
    const deltaAgroindustry = calculateSectorYield(stateAlta, "AGROINDUSTRY") - calculateSectorYield(stateBaja, "AGROINDUSTRY");
    expect(deltaSmallholder).toBeGreaterThan(deltaAgroindustry);
  });

  it("una penalidad (crisis activa) reduce el yield calculado", () => {
    const state = crearEstadoBase();
    expect(calculateSectorYield(state, "SMALLHOLDER", 1000)).toBe(0);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioAgricultura({ efficiency: 100, subDecisions: { subsidioPequenoProductor: 100, infraestructuraRural: 100 } })] });
    expect(calculateSectorYield(state, "SMALLHOLDER")).toBeLessThanOrEqual(100);
  });
});

describe("updateAgricultureSectors", () => {
  it("devuelve los 2 sectores siempre, incluso sin catalogo previo", () => {
    const state = crearEstadoBase({ agricultureSectors: [] });
    const sectors = updateAgricultureSectors(state);
    expect(sectors).toHaveLength(2);
    expect(sectors.map((s) => s.sector).sort()).toEqual(["AGROINDUSTRY", "SMALLHOLDER"]);
  });

  it("preserva el id existente de cada sector", () => {
    const state = crearEstadoBase();
    const sectors = updateAgricultureSectors(state);
    expect(sectors.find((s) => s.sector === "SMALLHOLDER")?.id).toBe("as1");
  });

  it("los 2 landShare suman ~100 tras el recalculo", () => {
    const state = crearEstadoBase();
    const sectors = updateAgricultureSectors(state);
    const total = sectors.reduce((s, x) => s + x.landShare, 0);
    expect(total).toBeGreaterThan(99);
    expect(total).toBeLessThan(101);
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalYield = state.agricultureSectors[0].yield;
    updateAgricultureSectors(state);
    expect(state.agricultureSectors[0].yield).toBe(originalYield);
  });

  // Regresion: mismo bug que Educacion/Economia/Seguridad/Defensa/Justicia
  // (ver EDUCATION_CATALOG_DRIFT_RATE en balance.ts) — yield debe CONVERGER
  // hacia el objetivo de formula, no saltar de golpe.
  it("un bono de programa aplicado antes de updateAgricultureSectors persiste (no lo borra el recalculo)", () => {
    const sinPrograma = crearEstadoBase();
    const resultadoSinPrograma = updateAgricultureSectors(sinPrograma);
    const smallholderSinPrograma = resultadoSinPrograma.find((s) => s.sector === "SMALLHOLDER")!.yield;

    const conPrograma = crearEstadoBase();
    applySmallholderSupportProgram(conPrograma); // simula PASO 4c
    const resultadoConPrograma = updateAgricultureSectors(conPrograma); // simula PASO 8
    const smallholderConPrograma = resultadoConPrograma.find((s) => s.sector === "SMALLHOLDER")!.yield;

    expect(smallholderConPrograma).toBeGreaterThan(smallholderSinPrograma);
  });
});

describe("calculateWeightedYieldFactor", () => {
  it("con sectores balanceados al 40, el factor es 0.4", () => {
    expect(calculateWeightedYieldFactor(crearSectores())).toBeCloseTo(0.4, 2);
  });

  it("sin sectores devuelve el neutral 0.5", () => {
    expect(calculateWeightedYieldFactor([])).toBe(0.5);
  });
});

describe("calculateFoodImportCoverage", () => {
  it("sin bien AGRICULTURAL_STAPLE en el catalogo, cobertura es 0", () => {
    expect(calculateFoodImportCoverage(crearEstadoBase({ tradeGoods: [] }))).toBe(0);
  });

  it("mas volumen importado sube la cobertura", () => {
    const stateBajo = crearEstadoBase({ tradeFlows: [crearFlujoComercial({ monthlyVolume: 1000 })] });
    const stateAlto = crearEstadoBase({ tradeFlows: [crearFlujoComercial({ monthlyVolume: 50_000 })] });
    expect(calculateFoodImportCoverage(stateAlto)).toBeGreaterThan(calculateFoodImportCoverage(stateBajo));
  });

  it("tiene un tope (no crece sin limite)", () => {
    const state = crearEstadoBase({ tradeFlows: [crearFlujoComercial({ monthlyVolume: 10_000_000 })] });
    expect(calculateFoodImportCoverage(state)).toBeLessThanOrEqual(BALANCE.FOOD_SECURITY_IMPORT_COVERAGE_CAP);
  });

  it("un flujo inactivo no cuenta", () => {
    const state = crearEstadoBase({ tradeFlows: [crearFlujoComercial({ isActive: false })] });
    expect(calculateFoodImportCoverage(state)).toBe(0);
  });
});

describe("calculateFoodSecurityWithTrade", () => {
  it("mas cobertura de importacion sube la seguridad alimentaria", () => {
    const stateBajo = crearEstadoBase({ tradeFlows: [crearFlujoComercial({ monthlyVolume: 100 })] });
    const stateAlto = crearEstadoBase({ tradeFlows: [crearFlujoComercial({ monthlyVolume: 30_000 })] });
    expect(calculateFoodSecurityWithTrade(stateAlto)).toBeGreaterThan(calculateFoodSecurityWithTrade(stateBajo));
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({
      agricultureSectors: crearSectores({ SMALLHOLDER: { yield: 100 }, AGROINDUSTRY: { yield: 100 } }),
      tradeFlows: [crearFlujoComercial({ monthlyVolume: 10_000_000 })],
    });
    expect(calculateFoodSecurityWithTrade(state)).toBeLessThanOrEqual(100);
  });

  it("acepta un array de sectores explicito (para snapshot.ts)", () => {
    const state = crearEstadoBase({ agricultureSectors: [] });
    const freshSectors = crearSectores({ SMALLHOLDER: { yield: 80 }, AGROINDUSTRY: { yield: 80 } });
    expect(calculateFoodSecurityWithTrade(state, freshSectors)).toBeGreaterThan(0);
  });
});

describe("calculateIndustrialOutputDemand", () => {
  it("mas landShare de AGROINDUSTRY sube la demanda de industrial_output", () => {
    const stateBajo = crearEstadoBase({ agricultureSectors: crearSectores({ AGROINDUSTRY: { landShare: 10 } }) });
    const stateAlto = crearEstadoBase({ agricultureSectors: crearSectores({ AGROINDUSTRY: { landShare: 90 } }) });
    expect(calculateIndustrialOutputDemand(stateAlto)).toBeGreaterThan(calculateIndustrialOutputDemand(stateBajo));
  });

  it("sin ministerio de Agricultura, demanda es 0", () => {
    expect(calculateIndustrialOutputDemand(crearEstadoBase({ ministries: [] }))).toBe(0);
  });
});

describe("programas operativos de Agricultura", () => {
  it("applySmallholderSupportProgram sube yield de SMALLHOLDER hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.agricultureSectors.find((s) => s.sector === "SMALLHOLDER")!.yield;
    applySmallholderSupportProgram(state);
    const after = state.agricultureSectors.find((s) => s.sector === "SMALLHOLDER")!.yield;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThanOrEqual(BALANCE.SMALLHOLDER_SUPPORT_YIELD_MAX);
  });

  it("applyAgribusinessModernizationProgram sube yield de AGROINDUSTRY hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.agricultureSectors.find((s) => s.sector === "AGROINDUSTRY")!.yield;
    applyAgribusinessModernizationProgram(state);
    const after = state.agricultureSectors.find((s) => s.sector === "AGROINDUSTRY")!.yield;
    expect(after).toBeGreaterThan(before);
  });

  it("applyRuralInfrastructureProgram sube yield en los 2 sectores", () => {
    const state = crearEstadoBase();
    const before = state.agricultureSectors.map((s) => s.yield);
    applyRuralInfrastructureProgram(state);
    const after = state.agricultureSectors.map((s) => s.yield);
    for (let i = 0; i < before.length; i++) expect(after[i]).toBeGreaterThan(before[i]);
  });

  it("los programas no exceden sus limites tras aplicarse repetidamente", () => {
    const state = crearEstadoBase();
    for (let i = 0; i < 50; i++) applySmallholderSupportProgram(state);
    expect(state.agricultureSectors.find((s) => s.sector === "SMALLHOLDER")!.yield).toBeLessThanOrEqual(
      BALANCE.SMALLHOLDER_SUPPORT_YIELD_MAX,
    );
  });
});

describe("detectDrought / applyDroughtEffects", () => {
  it("no dispara con infraestructura de riego alta", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioAgricultura({ subDecisions: { infraestructuraRural: 90 } })] });
    expect(detectDrought(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con infraestructura de riego baja (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({ ministries: [crearMinisterioAgricultura({ subDecisions: { infraestructuraRural: 5 } })] });
      if (detectDrought(state, createRNG(`drought-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("applyDroughtEffects decrementa remainingMonths y resuelve al llegar a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "drought-1", type: "DROUGHT", severity: 50, year: state.currentYear, month: state.currentMonth,
      description: "sequia", effectsApplied: { yieldPenalty: 12, durationMonths: 1, remainingMonths: 1 }, resolvedAt: null,
    });
    applyDroughtEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("detectCropBlight / applyCropBlightEffects", () => {
  it("no dispara con yield alto en ambos sectores", () => {
    const state = crearEstadoBase({ agricultureSectors: crearSectores({ SMALLHOLDER: { yield: 90 }, AGROINDUSTRY: { yield: 90 } }) });
    expect(detectCropBlight(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar cuando el sector mas debil esta muy bajo (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({ agricultureSectors: crearSectores({ SMALLHOLDER: { yield: 5 } }) });
      if (detectCropBlight(state, createRNG(`blight-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("applyCropBlightEffects decrementa remainingMonths y resuelve al llegar a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "blight-1", type: "CROP_BLIGHT", severity: 60, year: state.currentYear, month: state.currentMonth,
      description: "plaga", effectsApplied: { sector: "SMALLHOLDER", yieldPenalty: 15, durationMonths: 1, remainingMonths: 1 }, resolvedAt: null,
    });
    applyCropBlightEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});
