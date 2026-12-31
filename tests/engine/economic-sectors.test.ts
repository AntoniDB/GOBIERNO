import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, EconomicSectorState, OrganismState } from "@/lib/engine/types";
import {
  calculateSectorProductivity,
  updateEconomicSectors,
  calculateWeightedProductivityFactor,
  calculateGDPWithSectors,
  calculateInterestRateDamping,
  calculateCentralBankDamping,
  calculateInflationWithMonetaryModel,
  calculateIndustrialOutputProduction,
  calculateExportableIndustrialSurplus,
  applyEmploymentPlanBonus,
  applySmeCreditProgram,
  applyExportPromotionProgram,
  detectCapitalFlight,
  applyCapitalFlightEffects,
  detectBankRun,
} from "@/lib/engine/economic-sectors";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";

function crearMinisterioEconomia(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-econ",
    key: "ECONOMY",
    budgetPercent: 15,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { tasaInteres: 5, salarioMinimo: 300, politicaIndustrial: 50 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearSectores(overrides?: Partial<Record<EconomicSectorState["sector"], Partial<EconomicSectorState>>>): EconomicSectorState[] {
  const base: Record<EconomicSectorState["sector"], EconomicSectorState> = {
    PRIMARY: { id: "s1", sector: "PRIMARY", productivity: 50, outputShare: 33.33 },
    INDUSTRIAL: { id: "s2", sector: "INDUSTRIAL", productivity: 50, outputShare: 33.33 },
    SERVICES: { id: "s3", sector: "SERVICES", productivity: 50, outputShare: 33.34 },
  };
  for (const [sector, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[sector as EconomicSectorState["sector"]], patch);
  }
  return Object.values(base);
}

function crearOrganismo(overrides?: Partial<OrganismState>): OrganismState {
  return {
    id: "org-1",
    type: "CENTRAL_BANK",
    name: "Banco Central",
    monthlyBudget: 50_000_000,
    staff: 20,
    effectiveness: 60,
    autonomyLevel: 70,
    headOfficialId: null,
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
    crimeRate: 15,
    foodSecurity: 60,
    educationLevel: 50,
    inflation: 5,
    lifeExpectancy: 68,
    ministries: [crearMinisterioEconomia()],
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
    economicSectors: crearSectores(),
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

describe("calculateSectorProductivity", () => {
  it("con politica industrial neutral (50) los 3 sectores tienen productividad similar", () => {
    const state = crearEstadoBase();
    const pPrimary = calculateSectorProductivity(state, "PRIMARY");
    const pIndustrial = calculateSectorProductivity(state, "INDUSTRIAL");
    const pServices = calculateSectorProductivity(state, "SERVICES");
    expect(pPrimary).toBe(pIndustrial);
    expect(pIndustrial).toBe(pServices);
  });

  it("proteccionismo (politicaIndustrial baja) sube INDUSTRIAL sobre SERVICES", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioEconomia({ subDecisions: { politicaIndustrial: 10 } })],
    });
    expect(calculateSectorProductivity(state, "INDUSTRIAL")).toBeGreaterThan(
      calculateSectorProductivity(state, "SERVICES"),
    );
  });

  it("apertura (politicaIndustrial alta) sube SERVICES sobre INDUSTRIAL", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioEconomia({ subDecisions: { politicaIndustrial: 90 } })],
    });
    expect(calculateSectorProductivity(state, "SERVICES")).toBeGreaterThan(
      calculateSectorProductivity(state, "INDUSTRIAL"),
    );
  });

  it("una penalidad (crisis activa) reduce la productividad", () => {
    const state = crearEstadoBase();
    const sinPenalidad = calculateSectorProductivity(state, "PRIMARY", 0);
    const conPenalidad = calculateSectorProductivity(state, "PRIMARY", 20);
    expect(conPenalidad).toBeLessThan(sinPenalidad);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase();
    expect(calculateSectorProductivity(state, "PRIMARY", 1000)).toBe(0);
  });
});

describe("updateEconomicSectors", () => {
  it("devuelve los 3 sectores siempre, incluso sin catalogo previo", () => {
    const state = crearEstadoBase({ economicSectors: [] });
    const sectors = updateEconomicSectors(state);
    expect(sectors).toHaveLength(3);
    expect(sectors.map((s) => s.sector).sort()).toEqual(["INDUSTRIAL", "PRIMARY", "SERVICES"]);
  });

  it("preserva el id existente de cada sector", () => {
    const state = crearEstadoBase();
    const sectors = updateEconomicSectors(state);
    expect(sectors.find((s) => s.sector === "PRIMARY")?.id).toBe("s1");
  });

  it("outputShare migra hacia el reparto proporcional a la productividad, no salta de golpe", () => {
    // INDUSTRIAL con politica muy proteccionista tendra mas productividad
    // relativa, pero el share no debe saltar a su valor objetivo en 1 turno.
    const state = crearEstadoBase({
      ministries: [crearMinisterioEconomia({ subDecisions: { politicaIndustrial: 0 } })],
      economicSectors: crearSectores(),
    });
    const sectors = updateEconomicSectors(state);
    const industrial = sectors.find((s) => s.sector === "INDUSTRIAL")!;
    // Arranca en 33.33; con drift de 5%/mes no deberia moverse mucho en un turno.
    expect(industrial.outputShare).toBeGreaterThan(33.33);
    expect(industrial.outputShare).toBeLessThan(40);
  });

  it("los 3 outputShare siguen sumando ~100 tras el recalculo", () => {
    const state = crearEstadoBase();
    const sectors = updateEconomicSectors(state);
    const total = sectors.reduce((s, x) => s + x.outputShare, 0);
    expect(total).toBeGreaterThan(99.5);
    expect(total).toBeLessThan(100.5);
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalProductivity = state.economicSectors[0].productivity;
    updateEconomicSectors(state);
    expect(state.economicSectors[0].productivity).toBe(originalProductivity);
  });

  // Regresion: bug real detectado en sept 2026 — updateEconomicSectors
  // recomputaba productivity de golpe desde la formula, ignorando el valor
  // previo, lo que borraba en el MISMO turno cualquier bono que
  // EMPLOYMENT_PLAN/SME_CREDIT/EXPORT_PROMOTION (PASO 4c) acabaran de
  // aplicar (PASO 8 corre despues). Confirmado empiricamente antes del fix:
  // el resultado era IDENTICO con o sin programa activo. Este test simula
  // esa secuencia exacta y falla si el bono no persiste.
  it("un bono de programa aplicado antes de updateEconomicSectors persiste (no lo borra el recalculo)", () => {
    const sinPrograma = crearEstadoBase();
    const resultadoSinPrograma = updateEconomicSectors(sinPrograma);
    const primarySinPrograma = resultadoSinPrograma.find((s) => s.sector === "PRIMARY")!.productivity;

    const conPrograma = crearEstadoBase();
    applyEmploymentPlanBonus(conPrograma); // simula PASO 4c
    const resultadoConPrograma = updateEconomicSectors(conPrograma); // simula PASO 8
    const primaryConPrograma = resultadoConPrograma.find((s) => s.sector === "PRIMARY")!.productivity;

    expect(primaryConPrograma).toBeGreaterThan(primarySinPrograma);
  });
});

describe("calculateWeightedProductivityFactor / calculateGDPWithSectors", () => {
  it("con sectores balanceados al 50, el factor es 0.5", () => {
    expect(calculateWeightedProductivityFactor(crearSectores())).toBeCloseTo(0.5, 2);
  });

  it("sin sectores (partida sin catalogo), devuelve el neutral 0.5", () => {
    expect(calculateWeightedProductivityFactor([])).toBe(0.5);
  });

  it("mas productividad ponderada sube el PIB", () => {
    const stateBajo = crearEstadoBase({ economicSectors: crearSectores({ PRIMARY: { productivity: 20 }, INDUSTRIAL: { productivity: 20 }, SERVICES: { productivity: 20 } }) });
    const stateAlto = crearEstadoBase({ economicSectors: crearSectores({ PRIMARY: { productivity: 90 }, INDUSTRIAL: { productivity: 90 }, SERVICES: { productivity: 90 } }) });
    expect(calculateGDPWithSectors(stateAlto)).toBeGreaterThan(calculateGDPWithSectors(stateBajo));
  });

  it("acepta un array de sectores explicito (para snapshot.ts, recalculo fresco)", () => {
    const state = crearEstadoBase({ economicSectors: [] });
    const freshSectors = crearSectores({ PRIMARY: { productivity: 80 }, INDUSTRIAL: { productivity: 80 }, SERVICES: { productivity: 80 } });
    const gdp = calculateGDPWithSectors(state, freshSectors);
    expect(gdp).toBeGreaterThan(0);
  });
});

describe("modelo monetario: tasa de interes y Banco Central", () => {
  it("tasa de interes neutral (5%) no amortigua ni acelera", () => {
    const state = crearEstadoBase();
    expect(calculateInterestRateDamping(state)).toBeCloseTo(1.0, 5);
  });

  it("tasa de interes alta amortigua la inflacion (damping < 1)", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioEconomia({ subDecisions: { tasaInteres: 20 } })],
    });
    expect(calculateInterestRateDamping(state)).toBeLessThan(1.0);
  });

  it("tasa de interes baja acelera la inflacion (damping > 1)", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioEconomia({ subDecisions: { tasaInteres: 1 } })],
    });
    expect(calculateInterestRateDamping(state)).toBeGreaterThan(1.0);
  });

  it("sin Banco Central, no hay amortiguacion (1.0) — comportamiento previo a F3.2", () => {
    const state = crearEstadoBase({ organisms: [] });
    expect(calculateCentralBankDamping(state)).toBe(1.0);
  });

  it("un Banco Central autonomo y efectivo amortigua la inflacion", () => {
    const state = crearEstadoBase({ organisms: [crearOrganismo({ autonomyLevel: 100, effectiveness: 100 })] });
    expect(calculateCentralBankDamping(state)).toBeCloseTo(1 - BALANCE.ECONOMY_CENTRAL_BANK_DAMPING_FACTOR, 5);
  });

  it("un Banco Central debil (baja autonomia/efectividad) casi no amortigua", () => {
    const state = crearEstadoBase({ organisms: [crearOrganismo({ autonomyLevel: 10, effectiveness: 10 })] });
    expect(calculateCentralBankDamping(state)).toBeGreaterThan(0.99);
  });

  it("calculateInflationWithMonetaryModel nunca es negativo", () => {
    const state = crearEstadoBase({ treasury: 0, ministries: [crearMinisterioEconomia({ subDecisions: { tasaInteres: 20 } })] });
    expect(calculateInflationWithMonetaryModel(state)).toBeGreaterThanOrEqual(0);
  });
});

describe("produccion de industrial_output", () => {
  it("mas productividad/outputShare de INDUSTRIAL produce mas industrial_output", () => {
    const stateBajo = crearEstadoBase({ economicSectors: crearSectores({ INDUSTRIAL: { productivity: 10, outputShare: 10 } }) });
    const stateAlto = crearEstadoBase({ economicSectors: crearSectores({ INDUSTRIAL: { productivity: 90, outputShare: 60 } }) });
    expect(calculateIndustrialOutputProduction(stateAlto)).toBeGreaterThan(calculateIndustrialOutputProduction(stateBajo));
  });

  it("sin ministerio de Economia, produccion es 0", () => {
    expect(calculateIndustrialOutputProduction(crearEstadoBase({ ministries: [] }))).toBe(0);
  });

  it("sin sector INDUSTRIAL en el catalogo, produccion es 0", () => {
    expect(calculateIndustrialOutputProduction(crearEstadoBase({ economicSectors: [] }))).toBe(0);
  });
});

describe("calculateExportableIndustrialSurplus (F4.3, Fase 4 — comercio exterior)", () => {
  it("sin stock de industrial_output, el excedente exportable es 0", () => {
    const state = crearEstadoBase({ resourceStocks: [] });
    expect(calculateExportableIndustrialSurplus(state)).toBe(0);
  });

  it("con stock, devuelve una fraccion (ECONOMY_EXPORT_SURPLUS_SHARE) del stock", () => {
    const state = crearEstadoBase({
      resourceStocks: [{ id: "rs-1", resourceType: "industrial_output", quantity: 500 }],
    });
    expect(calculateExportableIndustrialSurplus(state)).toBeCloseTo(500 * BALANCE.ECONOMY_EXPORT_SURPLUS_SHARE, 5);
  });

  it("stock de otro tipo de recurso no cuenta", () => {
    const state = crearEstadoBase({
      resourceStocks: [{ id: "rs-1", resourceType: "engineers", quantity: 500 }],
    });
    expect(calculateExportableIndustrialSurplus(state)).toBe(0);
  });

  it("stock negativo o cero no genera excedente exportable", () => {
    const state = crearEstadoBase({
      resourceStocks: [{ id: "rs-1", resourceType: "industrial_output", quantity: 0 }],
    });
    expect(calculateExportableIndustrialSurplus(state)).toBe(0);
  });
});

describe("programas operativos de Economia", () => {
  it("applyEmploymentPlanBonus sube productivity de PRIMARY hacia un maximo, sin tocar unemploymentRate", () => {
    const state = crearEstadoBase();
    const before = state.economicSectors.find((s) => s.sector === "PRIMARY")!.productivity;
    const unemploymentBefore = state.unemploymentRate;
    applyEmploymentPlanBonus(state);
    const after = state.economicSectors.find((s) => s.sector === "PRIMARY")!.productivity;
    expect(after).toBeGreaterThan(before);
    expect(state.unemploymentRate).toBe(unemploymentBefore); // no debe tocar el campo transitorio
  });

  it("applySmeCreditProgram sube productivity de INDUSTRIAL hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.economicSectors.find((s) => s.sector === "INDUSTRIAL")!.productivity;
    applySmeCreditProgram(state);
    const after = state.economicSectors.find((s) => s.sector === "INDUSTRIAL")!.productivity;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThanOrEqual(BALANCE.SME_CREDIT_PRODUCTIVITY_MAX);
  });

  it("applyExportPromotionProgram sube productivity de SERVICES hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.economicSectors.find((s) => s.sector === "SERVICES")!.productivity;
    applyExportPromotionProgram(state);
    const after = state.economicSectors.find((s) => s.sector === "SERVICES")!.productivity;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThanOrEqual(BALANCE.EXPORT_PROMOTION_PRODUCTIVITY_MAX);
  });

  it("los programas no exceden sus limites tras aplicarse repetidamente", () => {
    const state = crearEstadoBase();
    for (let i = 0; i < 50; i++) applySmeCreditProgram(state);
    expect(state.economicSectors.find((s) => s.sector === "INDUSTRIAL")!.productivity).toBeLessThanOrEqual(
      BALANCE.SME_CREDIT_PRODUCTIVITY_MAX,
    );
  });
});

describe("detectCapitalFlight / applyCapitalFlightEffects", () => {
  it("no dispara con inflacion baja", () => {
    const state = crearEstadoBase({ inflation: 5 });
    expect(detectCapitalFlight(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con transparencia alta, aunque la inflacion sea alta", () => {
    const state = crearEstadoBase({
      inflation: 30,
      regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 80, militarySubordination: 60 },
    });
    expect(detectCapitalFlight(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con inflacion alta y transparencia baja (prob favorable)", () => {
    const state = crearEstadoBase({
      inflation: 30,
      regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 10, militarySubordination: 60 },
    });
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      if (detectCapitalFlight(state, createRNG(`flight-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("applyCapitalFlightEffects decrementa remainingMonths y resuelve al llegar a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "flight-1", type: "CAPITAL_FLIGHT", severity: 50, year: state.currentYear, month: state.currentMonth,
      description: "fuga", effectsApplied: { productivityPenalty: 12, durationMonths: 1, remainingMonths: 1 }, resolvedAt: null,
    });
    applyCapitalFlightEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("detectBankRun", () => {
  it("no dispara con inflacion baja", () => {
    const state = crearEstadoBase({ inflation: 5, organisms: [] });
    expect(detectBankRun(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara si hay un Banco Central fuerte (mitiga el riesgo)", () => {
    const state = crearEstadoBase({
      inflation: 40,
      organisms: [crearOrganismo({ autonomyLevel: 100, effectiveness: 100 })],
    });
    expect(detectBankRun(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con inflacion muy alta y sin Banco Central (prob favorable)", () => {
    const state = crearEstadoBase({ inflation: 40, organisms: [] });
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const s = crearEstadoBase({ inflation: 40, organisms: [] });
      if (detectBankRun(s, createRNG(`run-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, descuenta tesoreria y penaliza productivity de SERVICES de inmediato", () => {
    const state = crearEstadoBase({ inflation: 40, organisms: [], treasury: 1_000_000_000 });
    let ev = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const s = crearEstadoBase({ inflation: 40, organisms: [], treasury: 1_000_000_000 });
      const result = detectBankRun(s, createRNG(`run2-${i}`));
      if (result.length > 0) {
        expect(s.treasury).toBeLessThan(1_000_000_000);
        expect(s.economicSectors.find((x) => x.sector === "SERVICES")!.productivity).toBeLessThan(50);
        ev = result[0];
      }
    }
    expect(ev).not.toBeNull();
  });

  it("nunca deja la tesoreria negativa", () => {
    const state = crearEstadoBase({ inflation: 40, organisms: [], treasury: 1 });
    for (let i = 0; i < 50; i++) {
      const s = crearEstadoBase({ inflation: 40, organisms: [], treasury: 1 });
      detectBankRun(s, createRNG(`run3-${i}`));
      expect(s.treasury).toBeGreaterThanOrEqual(0);
    }
  });
});
