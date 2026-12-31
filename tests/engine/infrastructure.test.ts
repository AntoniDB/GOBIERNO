import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, InfrastructureState, RegionState, EconomicSectorState, SecurityCategoryState, EducationLevelState, DefenseBranchState, SocialProgramCoverageState, AgricultureSectorState } from "@/lib/engine/types";
import {
  calculateInfrastructureCoverage,
  calculateInfrastructureCondition,
  updateInfrastructures,
  calculateWeightedInfrastructureQuality,
  calculateGDPWithInfrastructure,
  calculateInfrastructureCapacityDemand,
  calculateRegionalPoverty,
  calculateRegionalPovertyBreakdown,
  calculateRegionalGDPShare,
  calculateRegionalGDPBreakdown,
  calculateRegionalDispersionPenalty,
  calculateRegionalAccessCrimePenalty,
  calculateCrimeRateWithRegions,
  calculateRegionalEducationInfrastructureBonus,
  calculateEducationLevelWithRegions,
  calculateRegionalDefenseCoupRiskModifier,
  calculateLoyaltyCoupRiskModifierWithRegions,
  calculateRegionalPovertyDispersionPenalty,
  calculatePovertyWithRegionalDispersion,
  calculateRegionalFoodSecurityBonus,
  calculateFoodSecurityWithRegions,
  applyRuralElectrificationProgram,
  applyBroadbandExpansionProgram,
  applyInfrastructureMaintenanceProgram,
  detectInfrastructureCollapse,
  applyInfrastructureCollapseEffects,
  detectBlackoutCrisis,
} from "@/lib/engine/infrastructure";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";

function crearMinisterioInfraestructura(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-infra",
    key: "INFRASTRUCTURE",
    budgetPercent: 6,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { inversionMantenimiento: 40, priorizacionUrbanoRural: 50 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearInfraestructuras(overrides?: Partial<Record<InfrastructureState["type"], Partial<InfrastructureState>>>): InfrastructureState[] {
  const base: Record<InfrastructureState["type"], InfrastructureState> = {
    ENERGY: { id: "i1", type: "ENERGY", coveragePercent: 45, condition: 40 },
    WATER: { id: "i2", type: "WATER", coveragePercent: 45, condition: 40 },
    ROADS: { id: "i3", type: "ROADS", coveragePercent: 45, condition: 40 },
    RAIL: { id: "i4", type: "RAIL", coveragePercent: 45, condition: 40 },
    INTERNET: { id: "i5", type: "INTERNET", coveragePercent: 45, condition: 40 },
    HOUSING: { id: "i6", type: "HOUSING", coveragePercent: 45, condition: 40 },
  };
  for (const [type, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[type as InfrastructureState["type"]], patch);
  }
  return Object.values(base);
}

function crearSectoresEconomicos(): EconomicSectorState[] {
  return [
    { id: "s1", sector: "PRIMARY", productivity: 50, outputShare: 33.33 },
    { id: "s2", sector: "INDUSTRIAL", productivity: 50, outputShare: 33.33 },
    { id: "s3", sector: "SERVICES", productivity: 50, outputShare: 33.34 },
  ];
}

function crearRegion(overrides?: Partial<RegionState>): RegionState {
  return {
    id: "region-1",
    name: "Test Region",
    type: "URBAN",
    populationPercent: 50,
    povertyRate: 20,
    infrastructureLevel: 60,
    accessModifier: 0.3,
    povertyModifier: 1.0,
    healthCoverage: { primary: { facilities: 5, beds: 200, operationalCost: 500_000 }, secondary: { facilities: 2, beds: 100, operationalCost: 300_000 }, tertiary: { facilities: 1, beds: 50, operationalCost: 700_000 } },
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
    ministries: [crearMinisterioInfraestructura()],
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
    regions: [crearRegion()],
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
    economicSectors: crearSectoresEconomicos(),
    securityCategories: [],
    defenseBranches: [],
    justiceCaseloads: [],
    agricultureSectors: [],
    socialProgramCoverages: [],
    infrastructures: crearInfraestructuras(),
    countries: [],
    populationSegments: [],
    treaties: [],
    laborSegments: [],
    scienceFields: [],
    pollutionSources: [],
    ...overrides,
  };
}

describe("calculateInfrastructureCoverage", () => {
  it("alinear priorizacionUrbanoRural con la afinidad natural del tipo sube su cobertura", () => {
    // RAIL tiene afinidad urbana 80 (INFRASTRUCTURE_URBAN_WEIGHT.RAIL)
    const desalineado = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ subDecisions: { priorizacionUrbanoRural: 5 } })] });
    const alineado = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ subDecisions: { priorizacionUrbanoRural: 80 } })] });
    expect(calculateInfrastructureCoverage(alineado, "RAIL")).toBeGreaterThan(calculateInfrastructureCoverage(desalineado, "RAIL"));
  });

  it("priorizar obra nueva (inversionMantenimiento baja) sube coveragePercent", () => {
    const mantenimiento = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ subDecisions: { inversionMantenimiento: 95 } })] });
    const obraNueva = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ subDecisions: { inversionMantenimiento: 5 } })] });
    expect(calculateInfrastructureCoverage(obraNueva, "ENERGY")).toBeGreaterThan(calculateInfrastructureCoverage(mantenimiento, "ENERGY"));
  });

  it("una penalidad (crisis activa) reduce la cobertura calculada", () => {
    const state = crearEstadoBase();
    expect(calculateInfrastructureCoverage(state, "ENERGY", 1000)).toBe(0);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ efficiency: 100, subDecisions: { inversionMantenimiento: 0, priorizacionUrbanoRural: 20 } })] });
    expect(calculateInfrastructureCoverage(state, "ROADS")).toBeLessThanOrEqual(100);
  });
});

describe("calculateInfrastructureCondition", () => {
  it("mas inversionMantenimiento sube condition", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ subDecisions: { inversionMantenimiento: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ subDecisions: { inversionMantenimiento: 95 } })] });
    expect(calculateInfrastructureCondition(stateAlta, "ENERGY")).toBeGreaterThan(calculateInfrastructureCondition(stateBaja, "ENERGY"));
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ efficiency: 100, subDecisions: { inversionMantenimiento: 100 } })] });
    expect(calculateInfrastructureCondition(state, "ENERGY")).toBeLessThanOrEqual(100);
  });

  // Regresion (F5.3, sept 2026): a "infraestructura" le faltaba el alias en
  // MINISTRY_KEY_ALIASES desde F5.1 — getMinistryImpact caia siempre al
  // fallback (25) sin importar la eficiencia real del ministerio
  // INFRASTRUCTURE. Confirmado empiricamente antes del fix: mismo resultado
  // con efficiency=5 y efficiency=95.
  it("la eficiencia real del ministerio INFRASTRUCTURE afecta condition (no un fallback fijo)", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ efficiency: 5 })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioInfraestructura({ efficiency: 95 })] });
    expect(calculateInfrastructureCondition(stateAlta, "ENERGY")).toBeGreaterThan(calculateInfrastructureCondition(stateBaja, "ENERGY"));
  });
});

describe("updateInfrastructures", () => {
  it("devuelve los 6 tipos siempre, incluso sin catalogo previo", () => {
    const state = crearEstadoBase({ infrastructures: [] });
    const infras = updateInfrastructures(state);
    expect(infras).toHaveLength(6);
    expect(infras.map((i) => i.type).sort()).toEqual(["ENERGY", "HOUSING", "INTERNET", "RAIL", "ROADS", "WATER"]);
  });

  it("preserva el id existente de cada tipo", () => {
    const state = crearEstadoBase();
    const infras = updateInfrastructures(state);
    expect(infras.find((i) => i.type === "ENERGY")?.id).toBe("i1");
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalCoverage = state.infrastructures[0].coveragePercent;
    updateInfrastructures(state);
    expect(state.infrastructures[0].coveragePercent).toBe(originalCoverage);
  });

  // Regresion: mismo bug que los 7 ministerios anteriores (ver
  // EDUCATION_CATALOG_DRIFT_RATE en balance.ts) — coveragePercent/condition
  // deben CONVERGER hacia el objetivo de formula, no saltar de golpe.
  it("un bono de programa aplicado antes de updateInfrastructures persiste (no lo borra el recalculo)", () => {
    const sinPrograma = crearEstadoBase();
    const resultadoSinPrograma = updateInfrastructures(sinPrograma);
    const energySinPrograma = resultadoSinPrograma.find((i) => i.type === "ENERGY")!.coveragePercent;

    const conPrograma = crearEstadoBase();
    applyRuralElectrificationProgram(conPrograma); // simula PASO 4c
    const resultadoConPrograma = updateInfrastructures(conPrograma); // simula PASO 8
    const energyConPrograma = resultadoConPrograma.find((i) => i.type === "ENERGY")!.coveragePercent;

    expect(energyConPrograma).toBeGreaterThan(energySinPrograma);
  });
});

describe("calculateWeightedInfrastructureQuality", () => {
  it("con catalogo balanceado, calidad = (cov/100)*(cond/100)", () => {
    const infras = crearInfraestructuras({ ENERGY: { coveragePercent: 50, condition: 50 }, WATER: { coveragePercent: 50, condition: 50 }, ROADS: { coveragePercent: 50, condition: 50 }, RAIL: { coveragePercent: 50, condition: 50 }, INTERNET: { coveragePercent: 50, condition: 50 }, HOUSING: { coveragePercent: 50, condition: 50 } });
    expect(calculateWeightedInfrastructureQuality(infras)).toBeCloseTo(0.25, 2);
  });

  it("sin catalogo devuelve 0", () => {
    expect(calculateWeightedInfrastructureQuality([])).toBe(0);
  });
});

describe("calculateGDPWithInfrastructure", () => {
  it("mas calidad de infraestructura sube el PIB", () => {
    const stateBajo = crearEstadoBase({ infrastructures: crearInfraestructuras({ ENERGY: { coveragePercent: 10, condition: 10 }, WATER: { coveragePercent: 10, condition: 10 }, ROADS: { coveragePercent: 10, condition: 10 }, RAIL: { coveragePercent: 10, condition: 10 }, INTERNET: { coveragePercent: 10, condition: 10 }, HOUSING: { coveragePercent: 10, condition: 10 } }) });
    const stateAlto = crearEstadoBase({ infrastructures: crearInfraestructuras({ ENERGY: { coveragePercent: 95, condition: 95 }, WATER: { coveragePercent: 95, condition: 95 }, ROADS: { coveragePercent: 95, condition: 95 }, RAIL: { coveragePercent: 95, condition: 95 }, INTERNET: { coveragePercent: 95, condition: 95 }, HOUSING: { coveragePercent: 95, condition: 95 } }) });
    expect(calculateGDPWithInfrastructure(stateAlto)).toBeGreaterThan(calculateGDPWithInfrastructure(stateBajo));
  });

  it("acepta arrays explicitos de sectores e infraestructura (para snapshot.ts)", () => {
    const state = crearEstadoBase({ economicSectors: [], infrastructures: [] });
    const freshSectors = crearSectoresEconomicos();
    const freshInfras = crearInfraestructuras();
    expect(calculateGDPWithInfrastructure(state, freshSectors, freshInfras)).toBeGreaterThan(0);
  });
});

describe("calculateInfrastructureCapacityDemand", () => {
  it("mas cobertura total sube la demanda de infrastructure_capacity", () => {
    const stateBajo = crearEstadoBase({ infrastructures: crearInfraestructuras({ ENERGY: { coveragePercent: 5 }, WATER: { coveragePercent: 5 }, ROADS: { coveragePercent: 5 }, RAIL: { coveragePercent: 5 }, INTERNET: { coveragePercent: 5 }, HOUSING: { coveragePercent: 5 } }) });
    const stateAlto = crearEstadoBase({ infrastructures: crearInfraestructuras({ ENERGY: { coveragePercent: 90 }, WATER: { coveragePercent: 90 }, ROADS: { coveragePercent: 90 }, RAIL: { coveragePercent: 90 }, INTERNET: { coveragePercent: 90 }, HOUSING: { coveragePercent: 90 } }) });
    expect(calculateInfrastructureCapacityDemand(stateAlto)).toBeGreaterThan(calculateInfrastructureCapacityDemand(stateBajo));
  });

  it("sin ministerio de Infraestructura, demanda es 0", () => {
    expect(calculateInfrastructureCapacityDemand(crearEstadoBase({ ministries: [] }))).toBe(0);
  });
});

describe("calculateRegionalPoverty / calculateRegionalPovertyBreakdown", () => {
  it("mas povertyModifier de la region sube su pobreza estimada", () => {
    const regionBaja = crearRegion({ povertyModifier: 0.3 });
    const regionAlta = crearRegion({ povertyModifier: 2.0 });
    expect(calculateRegionalPoverty(regionAlta, 25)).toBeGreaterThan(calculateRegionalPoverty(regionBaja, 25));
  });

  it("clampa a [0, 100]", () => {
    const region = crearRegion({ povertyRate: 100, povertyModifier: 3 });
    expect(calculateRegionalPoverty(region, 100)).toBeLessThanOrEqual(100);
  });

  it("calculateRegionalPovertyBreakdown devuelve un valor por cada region, indexado por id", () => {
    const state = crearEstadoBase({ regions: [crearRegion({ id: "r1" }), crearRegion({ id: "r2", povertyModifier: 1.5 })] });
    const breakdown = calculateRegionalPovertyBreakdown(state);
    expect(Object.keys(breakdown).sort()).toEqual(["r1", "r2"]);
    expect(breakdown.r2).toBeGreaterThan(0);
  });

  it("no reemplaza el agregado nacional (state.povertyRate no se modifica)", () => {
    const state = crearEstadoBase({ povertyRate: 25 });
    calculateRegionalPovertyBreakdown(state);
    expect(state.povertyRate).toBe(25);
  });
});

describe("Economía Capa A — dispersión regional del PIB (Fase 4)", () => {
  it("calculateRegionalGDPShare: mas infraestructura relativa al promedio sube la participacion", () => {
    const regionMejor = crearRegion({ populationPercent: 50, infrastructureLevel: 80 });
    const regionPeor = crearRegion({ populationPercent: 50, infrastructureLevel: 20 });
    // Promedio nacional ponderado = 50 en ambos casos (referencia neutral)
    expect(calculateRegionalGDPShare(regionMejor, 50)).toBeGreaterThan(regionMejor.populationPercent);
    expect(calculateRegionalGDPShare(regionPeor, 50)).toBeLessThan(regionPeor.populationPercent);
  });

  it("calculateRegionalGDPShare: sin promedio nacional (0), devuelve la cuota poblacional tal cual", () => {
    const region = crearRegion({ populationPercent: 35 });
    expect(calculateRegionalGDPShare(region, 0)).toBe(35);
  });

  it("calculateRegionalGDPBreakdown devuelve un valor por cada region, indexado por id", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", infrastructureLevel: 70 }), crearRegion({ id: "r2", infrastructureLevel: 30 })],
    });
    const breakdown = calculateRegionalGDPBreakdown(state);
    expect(Object.keys(breakdown).sort()).toEqual(["r1", "r2"]);
  });

  it("calculateRegionalGDPBreakdown: sin regiones, devuelve objeto vacio", () => {
    const state = crearEstadoBase({ regions: [] });
    expect(calculateRegionalGDPBreakdown(state)).toEqual({});
  });

  it("calculateRegionalDispersionPenalty: regiones parejas (misma infraestructura) no penalizan", () => {
    const state = crearEstadoBase({
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, infrastructureLevel: 50 }),
        crearRegion({ id: "r2", populationPercent: 50, infrastructureLevel: 50 }),
      ],
    });
    expect(calculateRegionalDispersionPenalty(state)).toBeCloseTo(0, 5);
  });

  it("calculateRegionalDispersionPenalty: regiones muy dispares penalizan (negativo)", () => {
    const state = crearEstadoBase({
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, infrastructureLevel: 90 }),
        crearRegion({ id: "r2", populationPercent: 50, infrastructureLevel: 10 }),
      ],
    });
    const penalty = calculateRegionalDispersionPenalty(state);
    expect(penalty).toBeLessThan(0);
  });

  it("calculateRegionalDispersionPenalty: acotado a ±REGIONAL_GDP_DISPERSION_CAP", () => {
    const state = crearEstadoBase({
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, infrastructureLevel: 100 }),
        crearRegion({ id: "r2", populationPercent: 50, infrastructureLevel: 0 }),
      ],
    });
    const penalty = calculateRegionalDispersionPenalty(state);
    expect(penalty).toBeGreaterThanOrEqual(-BALANCE.REGIONAL_GDP_DISPERSION_CAP);
  });

  it("calculateRegionalDispersionPenalty: con menos de 2 regiones, no penaliza", () => {
    const state = crearEstadoBase({ regions: [crearRegion({ id: "r1" })] });
    expect(calculateRegionalDispersionPenalty(state)).toBe(0);
  });

  it("no reemplaza el agregado nacional (state.gdp no se modifica por estas funciones puras)", () => {
    const state = crearEstadoBase({
      gdp: 1_000_000,
      regions: [crearRegion({ id: "r1", infrastructureLevel: 90 }), crearRegion({ id: "r2", infrastructureLevel: 10 })],
    });
    calculateRegionalGDPBreakdown(state);
    calculateRegionalDispersionPenalty(state);
    expect(state.gdp).toBe(1_000_000);
  });
});

function crearCategoriasSeguridad(): SecurityCategoryState[] {
  return [
    { id: "sec1", category: "VIOLENT", incidenceRate: 30, clearanceRate: 40 },
    { id: "sec2", category: "PROPERTY", incidenceRate: 30, clearanceRate: 35 },
    { id: "sec3", category: "DRUG_TRAFFICKING", incidenceRate: 30, clearanceRate: 30 },
  ];
}

describe("Seguridad Capa A — acceso estatal regional (Fase 4)", () => {
  it("calculateRegionalAccessCrimePenalty: acceso promedio neutro (0.5) no penaliza ni bonifica", () => {
    const state = crearEstadoBase({
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, accessModifier: 0.5 }),
        crearRegion({ id: "r2", populationPercent: 50, accessModifier: 0.5 }),
      ],
    });
    expect(calculateRegionalAccessCrimePenalty(state)).toBeCloseTo(0, 5);
  });

  it("peor acceso promedio (accessModifier alto) penaliza (positivo, sube el crimen)", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 0.9 })],
    });
    expect(calculateRegionalAccessCrimePenalty(state)).toBeGreaterThan(0);
  });

  it("mejor acceso promedio (accessModifier bajo) bonifica (negativo, baja el crimen)", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 0.1 })],
    });
    expect(calculateRegionalAccessCrimePenalty(state)).toBeLessThan(0);
  });

  it("sin regiones, no hay penalizacion", () => {
    const state = crearEstadoBase({ regions: [] });
    expect(calculateRegionalAccessCrimePenalty(state)).toBe(0);
  });

  it("acotado a ±REGIONAL_CRIME_ACCESS_CAP", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 1.0 })],
    });
    expect(calculateRegionalAccessCrimePenalty(state)).toBeLessThanOrEqual(BALANCE.REGIONAL_CRIME_ACCESS_CAP);
  });

  it("calculateCrimeRateWithRegions: mal acceso sube el crimen respecto al agregado solo", () => {
    const categories = crearCategoriasSeguridad();
    const stateBuenAcceso = crearEstadoBase({
      securityCategories: categories,
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 0.1 })],
    });
    const stateMalAcceso = crearEstadoBase({
      securityCategories: categories,
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 0.9 })],
    });
    expect(calculateCrimeRateWithRegions(stateMalAcceso)).toBeGreaterThan(calculateCrimeRateWithRegions(stateBuenAcceso));
  });

  it("sin regiones, se comporta igual que calculateAggregateCrimeRate", () => {
    const categories = crearCategoriasSeguridad();
    const state = crearEstadoBase({ securityCategories: categories, regions: [] });
    const expected = categories.reduce((acc, c) => acc + c.incidenceRate, 0) / categories.length;
    expect(calculateCrimeRateWithRegions(state)).toBeCloseTo(expected, 1);
  });

  it("acepta un array de categorias explicito (para snapshot.ts / uso puntual)", () => {
    const categories = crearCategoriasSeguridad();
    const state = crearEstadoBase({ securityCategories: [], regions: [] });
    expect(calculateCrimeRateWithRegions(state, categories)).toBeGreaterThan(0);
  });

  it("nunca es negativo ni supera 100", () => {
    const state = crearEstadoBase({
      securityCategories: crearCategoriasSeguridad(),
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 1.0 })],
    });
    const result = calculateCrimeRateWithRegions(state);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(100);
  });

  it("no reemplaza el agregado nacional (state.crimeRate no se modifica por estas funciones puras)", () => {
    const state = crearEstadoBase({ crimeRate: 25, securityCategories: crearCategoriasSeguridad() });
    calculateCrimeRateWithRegions(state);
    expect(state.crimeRate).toBe(25);
  });
});

function crearNivelesEducativos(): EducationLevelState[] {
  return [
    { id: "edu1", level: "PRIMARY", enrollmentRate: 80, dropoutRate: 10, completionRate: 72, qualityIndex: 60 },
    { id: "edu2", level: "SECONDARY", enrollmentRate: 70, dropoutRate: 15, completionRate: 59, qualityIndex: 55 },
    { id: "edu3", level: "TERTIARY", enrollmentRate: 40, dropoutRate: 20, completionRate: 32, qualityIndex: 50 },
  ];
}

describe("Educación Capa A — infraestructura regional (Fase 4)", () => {
  it("calculateRegionalEducationInfrastructureBonus: infraestructura promedio neutra (50) no penaliza ni bonifica", () => {
    const state = crearEstadoBase({
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, infrastructureLevel: 50 }),
        crearRegion({ id: "r2", populationPercent: 50, infrastructureLevel: 50 }),
      ],
    });
    expect(calculateRegionalEducationInfrastructureBonus(state)).toBeCloseTo(0, 5);
  });

  it("mejor infraestructura promedio (>50) bonifica (positivo, sube la calidad educativa)", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", populationPercent: 100, infrastructureLevel: 90 })],
    });
    expect(calculateRegionalEducationInfrastructureBonus(state)).toBeGreaterThan(0);
  });

  it("peor infraestructura promedio (<50) penaliza (negativo, baja la calidad educativa)", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", populationPercent: 100, infrastructureLevel: 10 })],
    });
    expect(calculateRegionalEducationInfrastructureBonus(state)).toBeLessThan(0);
  });

  it("sin regiones, no hay bono ni penalizacion", () => {
    const state = crearEstadoBase({ regions: [] });
    expect(calculateRegionalEducationInfrastructureBonus(state)).toBe(0);
  });

  it("acotado a ±REGIONAL_EDUCATION_INFRA_CAP", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", populationPercent: 100, infrastructureLevel: 100 })],
    });
    expect(calculateRegionalEducationInfrastructureBonus(state)).toBeLessThanOrEqual(BALANCE.REGIONAL_EDUCATION_INFRA_CAP);
  });

  it("calculateEducationLevelWithRegions: mejor infraestructura sube la calidad respecto al agregado solo", () => {
    const levels = crearNivelesEducativos();
    const stateBuenaInfra = crearEstadoBase({
      educationLevels: levels,
      regions: [crearRegion({ id: "r1", populationPercent: 100, infrastructureLevel: 90 })],
    });
    const stateMalaInfra = crearEstadoBase({
      educationLevels: levels,
      regions: [crearRegion({ id: "r1", populationPercent: 100, infrastructureLevel: 10 })],
    });
    expect(calculateEducationLevelWithRegions(stateBuenaInfra)).toBeGreaterThan(calculateEducationLevelWithRegions(stateMalaInfra));
  });

  it("sin regiones, se comporta igual que el agregado de niveles solo", () => {
    const levels = crearNivelesEducativos();
    const state = crearEstadoBase({ educationLevels: levels, regions: [] });
    const expected = levels.reduce((acc, l) => acc + l.qualityIndex, 0) / levels.length;
    expect(calculateEducationLevelWithRegions(state)).toBeCloseTo(expected, 1);
  });

  it("acepta un array de niveles explicito (para snapshot.ts / uso puntual)", () => {
    const levels = crearNivelesEducativos();
    const state = crearEstadoBase({ educationLevels: [], regions: [] });
    expect(calculateEducationLevelWithRegions(state, levels)).toBeGreaterThan(0);
  });

  it("nunca es negativo ni supera 100", () => {
    const state = crearEstadoBase({
      educationLevels: crearNivelesEducativos(),
      regions: [crearRegion({ id: "r1", populationPercent: 100, infrastructureLevel: 100 })],
    });
    const result = calculateEducationLevelWithRegions(state);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(100);
  });

  it("no reemplaza el agregado nacional (state.educationLevel no se modifica por estas funciones puras)", () => {
    const state = crearEstadoBase({ educationLevel: 50, educationLevels: crearNivelesEducativos() });
    calculateEducationLevelWithRegions(state);
    expect(state.educationLevel).toBe(50);
  });
});

function crearRamasDefensa(overrides?: Partial<Record<DefenseBranchState["branch"], Partial<DefenseBranchState>>>): DefenseBranchState[] {
  const base: Record<DefenseBranchState["branch"], DefenseBranchState> = {
    ARMY: { id: "def1", branch: "ARMY", readiness: 45, loyalty: 55 },
    NAVY: { id: "def2", branch: "NAVY", readiness: 40, loyalty: 55 },
    AIR_FORCE: { id: "def3", branch: "AIR_FORCE", readiness: 40, loyalty: 55 },
  };
  for (const [branch, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[branch as DefenseBranchState["branch"]], patch);
  }
  return Object.values(base);
}

describe("Defensa Capa A — acceso estatal regional (Fase 4)", () => {
  it("calculateRegionalDefenseCoupRiskModifier: acceso promedio neutro (0.5) no penaliza", () => {
    const state = crearEstadoBase({
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, accessModifier: 0.5 }),
        crearRegion({ id: "r2", populationPercent: 50, accessModifier: 0.5 }),
      ],
    });
    expect(calculateRegionalDefenseCoupRiskModifier(state)).toBe(0);
  });

  it("mal acceso promedio (accessModifier alto) suma riesgo (positivo)", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 0.9 })],
    });
    expect(calculateRegionalDefenseCoupRiskModifier(state)).toBeGreaterThan(0);
  });

  it("buen acceso promedio (accessModifier bajo) NUNCA resta riesgo — asimetrico a proposito", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 0.1 })],
    });
    expect(calculateRegionalDefenseCoupRiskModifier(state)).toBe(0);
  });

  it("sin regiones, no hay modificador", () => {
    const state = crearEstadoBase({ regions: [] });
    expect(calculateRegionalDefenseCoupRiskModifier(state)).toBe(0);
  });

  it("acotado a REGIONAL_DEFENSE_ACCESS_CAP", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 1.0 })],
    });
    expect(calculateRegionalDefenseCoupRiskModifier(state)).toBeLessThanOrEqual(BALANCE.REGIONAL_DEFENSE_ACCESS_CAP);
  });

  it("calculateLoyaltyCoupRiskModifierWithRegions: suma el termino base + el regional", () => {
    const branches = crearRamasDefensa({ ARMY: { loyalty: 10 } }); // bajo el umbral, activa el termino base
    const stateSinRegiones = crearEstadoBase({ defenseBranches: branches, regions: [] });
    const stateConMalAcceso = crearEstadoBase({
      defenseBranches: branches,
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 0.9 })],
    });
    expect(calculateLoyaltyCoupRiskModifierWithRegions(stateConMalAcceso)).toBeGreaterThan(
      calculateLoyaltyCoupRiskModifierWithRegions(stateSinRegiones)
    );
  });

  it("sin regiones, se comporta igual que calculateLoyaltyCoupRiskModifier solo", () => {
    const branches = crearRamasDefensa({ NAVY: { loyalty: 5 } });
    const state = crearEstadoBase({ defenseBranches: branches, regions: [] });
    const minLoyalty = Math.min(...branches.map((b) => b.loyalty));
    const expected = (BALANCE.DEFENSE_LOYALTY_COUP_RISK_THRESHOLD - minLoyalty) * BALANCE.DEFENSE_LOYALTY_COUP_RISK_FACTOR;
    expect(calculateLoyaltyCoupRiskModifierWithRegions(state)).toBeCloseTo(expected, 5);
  });

  it("acepta un array de ramas explicito (para game-over.ts / uso puntual)", () => {
    const branches = crearRamasDefensa({ ARMY: { loyalty: 5 } });
    const state = crearEstadoBase({ defenseBranches: [], regions: [] });
    expect(calculateLoyaltyCoupRiskModifierWithRegions(state, branches)).toBeGreaterThan(0);
  });

  it("sin catalogo de ramas (partidas previas a F3.4), devuelve solo el termino regional", () => {
    const state = crearEstadoBase({
      defenseBranches: [],
      regions: [crearRegion({ id: "r1", populationPercent: 100, accessModifier: 0.9 })],
    });
    expect(calculateLoyaltyCoupRiskModifierWithRegions(state)).toBe(calculateRegionalDefenseCoupRiskModifier(state));
  });
});

function crearCoberturasSociales(): SocialProgramCoverageState[] {
  return [
    { id: "sp1", group: "CHILDREN", coverageRate: 30, effectivenessRate: 35 },
    { id: "sp2", group: "ELDERLY", coverageRate: 30, effectivenessRate: 35 },
    { id: "sp3", group: "WOMEN", coverageRate: 30, effectivenessRate: 35 },
  ];
}

describe("Desarrollo Social Capa A — dispersión regional de pobreza (Fase 4)", () => {
  it("calculateRegionalPovertyDispersionPenalty: regiones parejas en pobreza no penalizan", () => {
    const state = crearEstadoBase({
      povertyRate: 25,
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, povertyRate: 25, povertyModifier: 1.0 }),
        crearRegion({ id: "r2", populationPercent: 50, povertyRate: 25, povertyModifier: 1.0 }),
      ],
    });
    expect(calculateRegionalPovertyDispersionPenalty(state)).toBeCloseTo(0, 5);
  });

  it("regiones muy dispares en pobreza penalizan (positivo)", () => {
    const state = crearEstadoBase({
      povertyRate: 25,
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, povertyRate: 80, povertyModifier: 1.5 }),
        crearRegion({ id: "r2", populationPercent: 50, povertyRate: 5, povertyModifier: 0.3 }),
      ],
    });
    expect(calculateRegionalPovertyDispersionPenalty(state)).toBeGreaterThan(0);
  });

  it("nunca es negativo (dispersión alta nunca ayuda)", () => {
    const state = crearEstadoBase({
      povertyRate: 25,
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, povertyRate: 80, povertyModifier: 1.5 }),
        crearRegion({ id: "r2", populationPercent: 50, povertyRate: 5, povertyModifier: 0.3 }),
      ],
    });
    expect(calculateRegionalPovertyDispersionPenalty(state)).toBeGreaterThanOrEqual(0);
  });

  it("con menos de 2 regiones, no penaliza", () => {
    const state = crearEstadoBase({ regions: [crearRegion({ id: "r1" })] });
    expect(calculateRegionalPovertyDispersionPenalty(state)).toBe(0);
  });

  it("acotado a REGIONAL_POVERTY_DISPERSION_CAP", () => {
    const state = crearEstadoBase({
      povertyRate: 25,
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, povertyRate: 100, povertyModifier: 3 }),
        crearRegion({ id: "r2", populationPercent: 50, povertyRate: 0, povertyModifier: 0 }),
      ],
    });
    expect(calculateRegionalPovertyDispersionPenalty(state)).toBeLessThanOrEqual(BALANCE.REGIONAL_POVERTY_DISPERSION_CAP);
  });

  it("calculatePovertyWithRegionalDispersion: dispersion alta sube la pobreza respecto al agregado solo", () => {
    const coverages = crearCoberturasSociales();
    const regionesParejas = [
      crearRegion({ id: "r1", populationPercent: 50, povertyRate: 25, povertyModifier: 1.0 }),
      crearRegion({ id: "r2", populationPercent: 50, povertyRate: 25, povertyModifier: 1.0 }),
    ];
    const regionesDispares = [
      crearRegion({ id: "r1", populationPercent: 50, povertyRate: 80, povertyModifier: 1.5 }),
      crearRegion({ id: "r2", populationPercent: 50, povertyRate: 5, povertyModifier: 0.3 }),
    ];
    const stateParejo = crearEstadoBase({ povertyRate: 25, socialProgramCoverages: coverages, regions: regionesParejas });
    const stateDispar = crearEstadoBase({ povertyRate: 25, socialProgramCoverages: coverages, regions: regionesDispares });
    expect(calculatePovertyWithRegionalDispersion(stateDispar)).toBeGreaterThan(calculatePovertyWithRegionalDispersion(stateParejo));
  });

  it("sin regiones, se comporta igual que calculatePovertyWithSocialPrograms (via el mismo resultado sin penalizacion)", () => {
    const state = crearEstadoBase({ regions: [], socialProgramCoverages: crearCoberturasSociales() });
    expect(calculateRegionalPovertyDispersionPenalty(state)).toBe(0);
  });

  it("acepta un array de coberturas explicito (para snapshot.ts / uso puntual)", () => {
    const state = crearEstadoBase({ socialProgramCoverages: [], regions: [] });
    expect(calculatePovertyWithRegionalDispersion(state, crearCoberturasSociales())).toBeGreaterThanOrEqual(0);
  });

  it("nunca es negativo ni supera 100", () => {
    const state = crearEstadoBase({
      povertyRate: 95,
      socialProgramCoverages: crearCoberturasSociales(),
      regions: [
        crearRegion({ id: "r1", populationPercent: 50, povertyRate: 100, povertyModifier: 3 }),
        crearRegion({ id: "r2", populationPercent: 50, povertyRate: 0, povertyModifier: 0 }),
      ],
    });
    const result = calculatePovertyWithRegionalDispersion(state);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(100);
  });

  it("no reemplaza el agregado nacional (state.povertyRate no se modifica por estas funciones puras)", () => {
    const state = crearEstadoBase({ povertyRate: 25, socialProgramCoverages: crearCoberturasSociales() });
    calculatePovertyWithRegionalDispersion(state);
    expect(state.povertyRate).toBe(25);
  });
});

function crearSectoresAgricolas(): AgricultureSectorState[] {
  return [
    { id: "ag1", sector: "SMALLHOLDER", yield: 35, landShare: 50 },
    { id: "ag2", sector: "AGROINDUSTRY", yield: 35, landShare: 50 },
  ];
}

describe("Agricultura Capa A — infraestructura rural regional (Fase 4)", () => {
  it("calculateRegionalFoodSecurityBonus: solo cuenta regiones type=RURAL", () => {
    const state = crearEstadoBase({
      regions: [
        crearRegion({ id: "r1", type: "URBAN", populationPercent: 50, infrastructureLevel: 100 }),
        crearRegion({ id: "r2", type: "RURAL", populationPercent: 50, infrastructureLevel: 50 }),
      ],
    });
    // Solo r2 (RURAL) cuenta, y su infra (50) es neutra → bono 0, sin importar
    // que r1 (URBAN, ignorada) tenga infra 100.
    expect(calculateRegionalFoodSecurityBonus(state)).toBeCloseTo(0, 5);
  });

  it("mejor infraestructura rural promedio (>50) bonifica (positivo)", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", type: "RURAL", populationPercent: 100, infrastructureLevel: 90 })],
    });
    expect(calculateRegionalFoodSecurityBonus(state)).toBeGreaterThan(0);
  });

  it("peor infraestructura rural promedio (<50) penaliza (negativo)", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", type: "RURAL", populationPercent: 100, infrastructureLevel: 10 })],
    });
    expect(calculateRegionalFoodSecurityBonus(state)).toBeLessThan(0);
  });

  it("sin regiones RURAL sembradas, no hay bono ni penalizacion", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", type: "URBAN", infrastructureLevel: 10 }), crearRegion({ id: "r2", type: "COASTAL", infrastructureLevel: 90 })],
    });
    expect(calculateRegionalFoodSecurityBonus(state)).toBe(0);
  });

  it("acotado a ±REGIONAL_FOOD_SECURITY_INFRA_CAP", () => {
    const state = crearEstadoBase({
      regions: [crearRegion({ id: "r1", type: "RURAL", populationPercent: 100, infrastructureLevel: 100 })],
    });
    expect(calculateRegionalFoodSecurityBonus(state)).toBeLessThanOrEqual(BALANCE.REGIONAL_FOOD_SECURITY_INFRA_CAP);
  });

  it("calculateFoodSecurityWithRegions: mejor infraestructura rural sube la seguridad alimentaria", () => {
    const sectors = crearSectoresAgricolas();
    const stateBuena = crearEstadoBase({
      agricultureSectors: sectors,
      regions: [crearRegion({ id: "r1", type: "RURAL", populationPercent: 100, infrastructureLevel: 90 })],
    });
    const stateMala = crearEstadoBase({
      agricultureSectors: sectors,
      regions: [crearRegion({ id: "r1", type: "RURAL", populationPercent: 100, infrastructureLevel: 10 })],
    });
    expect(calculateFoodSecurityWithRegions(stateBuena)).toBeGreaterThan(calculateFoodSecurityWithRegions(stateMala));
  });

  it("sin regiones RURAL, se comporta igual que calculateFoodSecurityWithEnvironment (mismo resultado, bono 0)", () => {
    const sectors = crearSectoresAgricolas();
    const state = crearEstadoBase({ agricultureSectors: sectors, regions: [] });
    expect(calculateRegionalFoodSecurityBonus(state)).toBe(0);
    expect(calculateFoodSecurityWithRegions(state)).toBeGreaterThan(0);
  });

  it("acepta un array de sectores explicito (para snapshot.ts / uso puntual)", () => {
    const state = crearEstadoBase({ agricultureSectors: [], regions: [] });
    expect(calculateFoodSecurityWithRegions(state, crearSectoresAgricolas())).toBeGreaterThan(0);
  });

  it("nunca es negativo ni supera 100", () => {
    const state = crearEstadoBase({
      agricultureSectors: crearSectoresAgricolas(),
      regions: [crearRegion({ id: "r1", type: "RURAL", populationPercent: 100, infrastructureLevel: 100 })],
    });
    const result = calculateFoodSecurityWithRegions(state);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(100);
  });

  it("no reemplaza el agregado nacional (state.foodSecurity no se modifica por estas funciones puras)", () => {
    const state = crearEstadoBase({ foodSecurity: 60, agricultureSectors: crearSectoresAgricolas() });
    calculateFoodSecurityWithRegions(state);
    expect(state.foodSecurity).toBe(60);
  });
});

describe("programas operativos de Infraestructura", () => {
  it("applyRuralElectrificationProgram sube coveragePercent de ENERGY hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.infrastructures.find((i) => i.type === "ENERGY")!.coveragePercent;
    applyRuralElectrificationProgram(state);
    const after = state.infrastructures.find((i) => i.type === "ENERGY")!.coveragePercent;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThanOrEqual(BALANCE.RURAL_ELECTRIFICATION_COVERAGE_MAX);
  });

  it("applyBroadbandExpansionProgram sube coveragePercent de INTERNET hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.infrastructures.find((i) => i.type === "INTERNET")!.coveragePercent;
    applyBroadbandExpansionProgram(state);
    const after = state.infrastructures.find((i) => i.type === "INTERNET")!.coveragePercent;
    expect(after).toBeGreaterThan(before);
  });

  it("applyInfrastructureMaintenanceProgram sube condition en los 6 tipos", () => {
    const state = crearEstadoBase();
    const before = state.infrastructures.map((i) => i.condition);
    applyInfrastructureMaintenanceProgram(state);
    const after = state.infrastructures.map((i) => i.condition);
    for (let i = 0; i < before.length; i++) expect(after[i]).toBeGreaterThan(before[i]);
  });

  it("los programas no exceden sus limites tras aplicarse repetidamente", () => {
    const state = crearEstadoBase();
    for (let i = 0; i < 50; i++) applyRuralElectrificationProgram(state);
    expect(state.infrastructures.find((i) => i.type === "ENERGY")!.coveragePercent).toBeLessThanOrEqual(
      BALANCE.RURAL_ELECTRIFICATION_COVERAGE_MAX,
    );
  });
});

describe("detectInfrastructureCollapse / applyInfrastructureCollapseEffects", () => {
  it("no dispara con condition alta en todos los tipos", () => {
    const state = crearEstadoBase({ infrastructures: crearInfraestructuras({ ENERGY: { condition: 90 }, WATER: { condition: 90 }, ROADS: { condition: 90 }, RAIL: { condition: 90 }, INTERNET: { condition: 90 }, HOUSING: { condition: 90 } }) });
    expect(detectInfrastructureCollapse(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar cuando el tipo mas debil esta muy bajo (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({ infrastructures: crearInfraestructuras({ ROADS: { condition: 5 } }) });
      if (detectInfrastructureCollapse(state, createRNG(`collapse-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, descuenta tesoreria de inmediato", () => {
    let ev = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({ infrastructures: crearInfraestructuras({ ROADS: { condition: 5 } }), treasury: 1_000_000_000 });
      const result = detectInfrastructureCollapse(state, createRNG(`collapse2-${i}`));
      if (result.length > 0) {
        expect(state.treasury).toBeLessThan(1_000_000_000);
        ev = result[0];
      }
    }
    expect(ev).not.toBeNull();
  });

  it("applyInfrastructureCollapseEffects decrementa remainingMonths y resuelve al llegar a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "collapse-1", type: "INFRASTRUCTURE_COLLAPSE", severity: 70, year: state.currentYear, month: state.currentMonth,
      description: "colapso", effectsApplied: { type: "ROADS", coveragePenalty: 15, durationMonths: 1, remainingMonths: 1 }, resolvedAt: null,
    });
    applyInfrastructureCollapseEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("detectBlackoutCrisis", () => {
  it("no dispara con ENERGY en buen estado", () => {
    const state = crearEstadoBase({ infrastructures: crearInfraestructuras({ ENERGY: { condition: 90, coveragePercent: 90 } }) });
    expect(detectBlackoutCrisis(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con ENERGY critico en condition Y coverage (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({ infrastructures: crearInfraestructuras({ ENERGY: { condition: 5, coveragePercent: 5 } }) });
      if (detectBlackoutCrisis(state, createRNG(`blackout-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, penaliza productivity de los 3 sectores economicos de inmediato", () => {
    let ev = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({ infrastructures: crearInfraestructuras({ ENERGY: { condition: 5, coveragePercent: 5 } }) });
      const before = state.economicSectors.map((s) => s.productivity);
      const result = detectBlackoutCrisis(state, createRNG(`blackout2-${i}`));
      if (result.length > 0) {
        const after = state.economicSectors.map((s) => s.productivity);
        for (let j = 0; j < before.length; j++) expect(after[j]).toBeLessThan(before[j]);
        ev = result[0];
      }
    }
    expect(ev).not.toBeNull();
  });
});
