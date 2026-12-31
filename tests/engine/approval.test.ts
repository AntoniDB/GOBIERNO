import { describe, it, expect } from "vitest";
import { BALANCE } from "@/lib/balance";
import type { GameState, SocialClassState, EventState } from "@/lib/engine/types";
import { calculateApprovalByClass, calculateGeneralApproval, calculateClassDemands, smoothApproval, currentApproval } from "@/lib/engine/approval";

function crearEstadoBase(overrides?: Partial<GameState>): GameState {
  return {
    programs: [],
    resourceStocks: [],
    regions: [],
    diseases: [],
    diseasePrevalences: [],
    diseaseMortality: 0,
    healthEfficiencyStreak: 0,
    consecutiveSaturationMonths: {},
    countryName: "República de Prueba",
    currentYear: 2024,
    currentMonth: 1,
    treasury: 1000000,
    population: 10000000,
    seed: "test-seed",
    gdp: 50000000,
    povertyRate: 25,
    unemploymentRate: 8,
    sickRate: 5,
    crimeRate: 15,
    foodSecurity: 60,
    educationLevel: 50,
    inflation: 5,
    lifeExpectancy: 68,
    ministries: [
      { id: "min-economia", key: "economia", budgetPercent: 10, efficiency: 50, internalCorruption: 10, subDecisions: {}, ministerOfficialId: null, producedResources: {}, consumedResources: {}, healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 } },
      { id: "min-salud", key: "salud", budgetPercent: 8, efficiency: 50, internalCorruption: 5, subDecisions: {}, ministerOfficialId: null, producedResources: {}, consumedResources: {}, healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 } },
      { id: "min-seguridad", key: "seguridad", budgetPercent: 6, efficiency: 50, internalCorruption: 5, subDecisions: {}, ministerOfficialId: null, producedResources: {}, consumedResources: {}, healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 } },
      { id: "min-desarrollo", key: "desarrollo_social", budgetPercent: 7, efficiency: 50, internalCorruption: 8, subDecisions: {}, ministerOfficialId: null, producedResources: {}, consumedResources: {}, healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 } },
      { id: "min-agricultura", key: "agricultura", budgetPercent: 5, efficiency: 50, internalCorruption: 5, subDecisions: {}, ministerOfficialId: null, producedResources: {}, consumedResources: {}, healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 } },
      { id: "min-educacion", key: "educacion", budgetPercent: 10, efficiency: 50, internalCorruption: 5, subDecisions: {}, ministerOfficialId: null, producedResources: {}, consumedResources: {}, healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 } },
    ],
    officials: [],
    parties: [],
    senators: [],
    activeLaws: [],
    judicialCases: [],
    organisms: [],
    socialClasses: [
      { id: "sc-rich", key: "RICH", populationPercent: 10, averageIncome: 5000, approval: 50, demands: [], educationLevel: 80, healthAccess: 90 },
      { id: "sc-middle", key: "MIDDLE", populationPercent: 60, averageIncome: 2000, approval: 50, demands: [], educationLevel: 60, healthAccess: 70 },
      { id: "sc-poverty", key: "POVERTY", populationPercent: 30, averageIncome: 500, approval: 50, demands: [], educationLevel: 30, healthAccess: 40 },
    ],
    regimeMetrics: {
      powerConcentration: 30, pressFreedom: 80, judicialIndependence: 80,
      politicalPluralism: 80, civilLiberties: 80, transparency: 75, militarySubordination: 85,
    },
    media: [],
    events: [],
    consecutiveLowApprovalMonths: 0,
    longRunningDecisions: [],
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

function crearClaseSocial(overrides?: Partial<SocialClassState>): SocialClassState {
  return {
    id: "sc-test",
    key: "MIDDLE",
    populationPercent: 60,
    averageIncome: 2000,
    approval: 50,
    demands: [],
    educationLevel: 60,
    healthAccess: 70,
    ...overrides,
  };
}

describe("calculateApprovalByClass", () => {
  it("calcula aprobación con estado base", () => {
    const state = crearEstadoBase();
    const socialClass = crearClaseSocial();
    const approval = calculateApprovalByClass(socialClass, state, []);
    expect(approval).toBeGreaterThanOrEqual(0);
    expect(approval).toBeLessThanOrEqual(100);
  });

  it("eventos negativos reducen la aprobación", () => {
    const state = crearEstadoBase();
    const socialClass = crearClaseSocial();
    const sinEventos = calculateApprovalByClass(socialClass, state, []);
    const eventoNegativo: EventState = {
      id: "evt-test",
      type: "SCANDAL",
      severity: 50,
      year: 2024,
      month: 1,
      description: "Escándalo grave",
      effectsApplied: { corruptionIncrease: 25 },
      resolvedAt: null,
    };
    const conEventos = calculateApprovalByClass(socialClass, state, [eventoNegativo]);
    expect(conEventos).toBeLessThan(sinEventos);
  });

  const evento = (type: string, severity: number, id = `evt-${type}`): EventState => ({
    id, type, severity, year: 2024, month: 1, description: type, effectsApplied: {}, resolvedAt: null,
  });

  it.each(["DISEASE_OUTBREAK", "HOSPITAL_COLLAPSE", "MEDICATION_SHORTAGE", "MALPRACTICE_SCANDAL", "LEAK"])(
    "%s es un evento negativo: baja la aprobación (#23)", (tipo) => {
      const state = crearEstadoBase();
      const clase = crearClaseSocial();
      expect(calculateApprovalByClass(clase, state, [evento(tipo, 60)])).toBeLessThan(calculateApprovalByClass(clase, state, []));
    });

  it("un avance médico sí sube la aprobación", () => {
    const state = crearEstadoBase();
    const clase = crearClaseSocial();
    expect(calculateApprovalByClass(clase, state, [evento("MEDICAL_BREAKTHROUGH", 40)])).toBeGreaterThan(calculateApprovalByClass(clase, state, []));
  });

  it("escala: puntos = severidad × APPROVAL_EVENT_WEIGHT × peso de la clase (#24)", () => {
    const state = crearEstadoBase();
    const clase = crearClaseSocial({ key: "POVERTY" });
    const base = calculateApprovalByClass(clase, state, []);
    // Protesta de severidad 36 sobre la clase pobre (×1,6): antes quitaba 58 puntos, ahora ≈ 11,5
    const baja = base - calculateApprovalByClass(clase, state, [evento("PROTEST", 36)]);
    expect(baja).toBeCloseTo(36 * BALANCE.APPROVAL_EVENT_WEIGHT * 1.6, 0);
    expect(baja).toBeLessThan(15);
  });

  it("varias crisis a la vez no superan el tope mensual (#24)", () => {
    const state = crearEstadoBase();
    const clase = crearClaseSocial({ key: "POVERTY" });
    const base = calculateApprovalByClass(clase, state, []);
    const crisis = ["PROTEST", "DISASTER", "HOSPITAL_COLLAPSE", "DISEASE_OUTBREAK", "ECONOMIC_CRISIS"].map((t, i) => evento(t, 100, `e${i}`));
    expect(base - calculateApprovalByClass(clase, state, crisis)).toBeCloseTo(BALANCE.APPROVAL_EVENT_MAX_PENALTY, 0);
  });

  it("los eventos positivos también tienen tope", () => {
    const state = crearEstadoBase();
    const clase = crearClaseSocial();
    const base = calculateApprovalByClass(clase, state, []);
    const buenos = Array.from({ length: 10 }, (_, i) => evento("MEDICAL_BREAKTHROUGH", 100, `b${i}`));
    expect(calculateApprovalByClass(clase, state, buenos) - base).toBeCloseTo(BALANCE.APPROVAL_EVENT_MAX_BONUS, 0);
  });

  it("corrupción alta de funcionarios reduce la aprobación", () => {
    const stateLimpio = crearEstadoBase();
    const stateCorrupto = crearEstadoBase({
      officials: [
        { id: "off-1", name: "X", role: "MINISTER", specialty: null, ministryId: null, partyId: null, loyalty: 50, ambition: 40, wealth: 100000, ideology: { economic: 0, social: 0, authority: 0 }, corruption: 80, skill: 50, reputation: 30, status: "ACTIVE" },
      ],
    });
    const socialClass = crearClaseSocial();
    const limpio = calculateApprovalByClass(socialClass, stateLimpio, []);
    const corrupto = calculateApprovalByClass(socialClass, stateCorrupto, []);
    expect(corrupto).toBeLessThan(limpio);
  });
});

describe("calculateGeneralApproval", () => {
  it("es un promedio ponderado por población", () => {
    const state = crearEstadoBase();
    const general = calculateGeneralApproval(state, []);
    expect(general).toBeGreaterThanOrEqual(0);
    expect(general).toBeLessThanOrEqual(100);
  });

  it("devuelve APPROVAL_BASE cuando no hay clases sociales", () => {
    const state = crearEstadoBase({ socialClasses: [] });
    const general = calculateGeneralApproval(state, []);
    expect(general).toBe(50);
  });

  it("se mantiene en rango [0, 100]", () => {
    const state = crearEstadoBase();
    const general = calculateGeneralApproval(state, []);
    expect(general).toBeGreaterThanOrEqual(0);
    expect(general).toBeLessThanOrEqual(100);
  });
});

describe("calculateClassDemands", () => {
  it("extrema pobreza siempre demanda alimentación y empleo", () => {
    const state = crearEstadoBase();
    const sc = crearClaseSocial({ key: "EXTREME_POVERTY", healthAccess: 15, educationLevel: 20 });
    const demands = calculateClassDemands(sc, state);
    expect(demands).toContain("alimentación");
    expect(demands).toContain("empleo");
  });

  it("pobreza con crimen alto demanda seguridad", () => {
    const state = crearEstadoBase();
    const sc = crearClaseSocial({ key: "POVERTY" });
    const demands = calculateClassDemands(sc, state);
    expect(demands.some((d) => d === "seguridad" || d === "empleo")).toBe(true);
  });

  it("élite demanda libertad económica y baja tributación", () => {
    const state = crearEstadoBase();
    const sc = crearClaseSocial({ key: "ELITE" });
    const demands = calculateClassDemands(sc, state);
    expect(demands).toContain("libertad económica");
    expect(demands).toContain("baja tributación");
  });

  it("máximo 4 demandas por clase", () => {
    const state = crearEstadoBase();
    const sc = crearClaseSocial({ key: "MIDDLE", healthAccess: 20, educationLevel: 20 });
    const demands = calculateClassDemands(sc, state);
    expect(demands.length).toBeLessThanOrEqual(4);
  });
});

describe("inercia de la aprobación (#24)", () => {
  it("smoothApproval recorre APPROVAL_INERTIA de la distancia al objetivo", () => {
    expect(smoothApproval(60, 20)).toBeCloseTo(60 - 40 * BALANCE.APPROVAL_INERTIA, 1);
    expect(smoothApproval(20, 60)).toBeCloseTo(20 + 40 * BALANCE.APPROVAL_INERTIA, 1);
    expect(smoothApproval(40, 40)).toBe(40);
  });

  it("acota a [0, 100] y tolera una aprobación previa inválida", () => {
    expect(smoothApproval(5, -200)).toBe(0);
    expect(smoothApproval(95, 400)).toBe(100);
    expect(smoothApproval(Number.NaN, 30)).toBe(30);
  });

  it("un mes malo aislado baja menos de la mitad de lo que baja el objetivo y se recupera", () => {
    let a = 45;
    a = smoothApproval(a, 20); // mes malo: el objetivo cae 25 puntos
    expect(45 - a).toBeLessThan(25 / 2);
    expect(a).toBeGreaterThan(30);
    for (let i = 0; i < 5; i++) a = smoothApproval(a, 45);
    expect(a).toBeGreaterThan(42);
  });

  it("una situación sostenida sí arrastra la aprobación (≈90 % del camino en 5 meses)", () => {
    let a = 45;
    for (let i = 0; i < 5; i++) a = smoothApproval(a, 20);
    expect(a).toBeLessThan(25);
  });

  it("currentApproval promedia la aprobación guardada de las clases por su población", () => {
    const clases = [
      crearClaseSocial({ key: "POVERTY", populationPercent: 75, approval: 20 }),
      crearClaseSocial({ key: "ELITE", populationPercent: 25, approval: 60 }),
    ];
    expect(currentApproval({ socialClasses: clases })).toBe(30);
    expect(currentApproval({ socialClasses: [] })).toBe(BALANCE.APPROVAL_BASE);
  });
});
