import { describe, it, expect } from "vitest";
import { BALANCE } from "@/lib/balance";
import type { GameState, TurnInput, LongRunningDecisionState, RegionState } from "@/lib/engine/types";
import {
  advanceDecisions,
  createNewDecisions,
  applyDecisionEffects,
  buildIndustrialParkInput,
  buildFreeTradeZoneInput,
  buildPoliceAcademyInput,
  buildPrisonReformInput,
  buildUniversityInput,
  buildNationalLiteracyProgramInput,
  buildMilitaryBaseInput,
  buildCivilianControlReformInput,
  buildCommunityCenterInput,
  buildNationalCashTransferProgramInput,
  buildCourthouseInput,
  buildIrrigationSystemInput,
  buildNationalModernizationPlanInput,
  buildJudicialReformInput,
} from "@/lib/engine/long-running-decisions";

function crearEstadoBase(
  overrides?: Partial<GameState>,
  lrds?: LongRunningDecisionState[]
): GameState {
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
    currentMonth: 6,
    treasury: 1000000,
    population: 10000000,
    seed: "test-seed",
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
      powerConcentration: 30, pressFreedom: 80, judicialIndependence: 80,
      politicalPluralism: 80, civilLiberties: 80, transparency: 75, militarySubordination: 85,
    },
    media: [],
    events: [],
    longRunningDecisions: lrds ?? [],
    consecutiveLowApprovalMonths: 0,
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

function crearLrd(overrides?: Partial<LongRunningDecisionState>): LongRunningDecisionState {
  return {
    id: "lrd-test-1",
    type: "OBRA_DE_PRUEBA",
    name: "Obra de Prueba",
    monthsRemaining: 6,
    totalMonths: 6,
    monthlyCost: 100000,
    parameters: {},
    status: "IN_PROGRESS",
    startedAt: "2024-06-01T00:00:00.000Z",
    completedAt: null,
    cancelledAt: null,
    progressLog: [],
    effectOnCompletion: {},
    ...overrides,
  };
}

function emptyInput(): TurnInput {
  return {};
}

describe("advanceDecisions", () => {
  it("decrementa monthsRemaining cada mes", () => {
    const state = crearEstadoBase({}, [crearLrd({ monthsRemaining: 6 })]);
    const result = advanceDecisions(state, emptyInput());
    expect(result.updatedDecisions[0].monthsRemaining).toBe(5);
    expect(result.updatedDecisions[0].status).toBe("IN_PROGRESS");
  });

  it("marca COMPLETED cuando monthsRemaining llega a 0", () => {
    const state = crearEstadoBase({}, [crearLrd({ monthsRemaining: 1, totalMonths: 3 })]);
    const result = advanceDecisions(state, emptyInput());
    expect(result.updatedDecisions[0].monthsRemaining).toBe(0);
    expect(result.updatedDecisions[0].status).toBe("COMPLETED");
    expect(result.updatedDecisions[0].completedAt).not.toBeNull();
    expect(result.completed).toHaveLength(1);
  });

  it("desc cuenta monthlyCost del tesoro por cada LRD activa", () => {
    const state = crearEstadoBase({ treasury: 500000 }, [
      crearLrd({ monthsRemaining: 3, monthlyCost: 100000 }),
      crearLrd({ id: "lrd-test-2", monthsRemaining: 5, monthlyCost: 50000 }),
    ]);
    const result = advanceDecisions(state, emptyInput());
    expect(result.totalCost).toBe(150000);
  });

  it("cancela LRD cuando el jugador lo ordena", () => {
    const state = crearEstadoBase({}, [crearLrd({ monthsRemaining: 4 })]);
    const input: TurnInput = { cancelDecisionIds: ["lrd-test-1"] };
    const result = advanceDecisions(state, input);
    expect(result.updatedDecisions[0].status).toBe("CANCELLED");
    expect(result.updatedDecisions[0].cancelledAt).not.toBeNull();
    expect(result.cancelled).toHaveLength(1);
  });

  it("no avanza LRD ya completadas o canceladas", () => {
    const state = crearEstadoBase({}, [
      crearLrd({ id: "lrd-completed", status: "COMPLETED", monthsRemaining: 0, completedAt: "2024-05-01T00:00:00.000Z" }),
      crearLrd({ id: "lrd-cancelled", status: "CANCELLED", monthsRemaining: 3, cancelledAt: "2024-05-01T00:00:00.000Z" }),
    ]);
    const result = advanceDecisions(state, emptyInput());
    expect(result.updatedDecisions[0].status).toBe("COMPLETED");
    expect(result.updatedDecisions[1].status).toBe("CANCELLED");
    // No cambian monthsRemaining
    expect(result.updatedDecisions[1].monthsRemaining).toBe(3);
    // Sin costo (ya terminadas)
    expect(result.totalCost).toBe(0);
  });

  it("maneja multiples LRD concurrentes correctamente", () => {
    const lrds = [
      crearLrd({ id: "lrd-1", monthsRemaining: 1, monthlyCost: 100000 }),
      crearLrd({ id: "lrd-2", monthsRemaining: 6, monthlyCost: 50000 }),
      crearLrd({ id: "lrd-3", monthsRemaining: 3, monthlyCost: 75000 }),
    ];
    const state = crearEstadoBase({}, lrds);
    const result = advanceDecisions(state, emptyInput());

    expect(result.updatedDecisions).toHaveLength(3);
    // lrd-1 completa
    expect(result.updatedDecisions[0].status).toBe("COMPLETED");
    expect(result.updatedDecisions[0].monthsRemaining).toBe(0);
    // lrd-2 y lrd-3 en progreso
    expect(result.updatedDecisions[1].monthsRemaining).toBe(5);
    expect(result.updatedDecisions[2].monthsRemaining).toBe(2);
    // costo total
    expect(result.totalCost).toBe(225000);
    expect(result.completed).toHaveLength(1);
  });
});

describe("createNewDecisions (el cliente solo elige tipo y parámetros)", () => {
  const region = { id: "r1", name: "Capital", type: "URBAN", populationPercent: 50, povertyRate: 10,
    infrastructureLevel: 80, accessModifier: 0.2, povertyModifier: 0.8,
    healthCoverage: { primary: { facilities: 1, beds: 10, operationalCost: 0 }, secondary: { facilities: 0, beds: 0, operationalCost: 0 }, tertiary: { facilities: 0, beds: 0, operationalCost: 0 } } };
  const disease = (id: string, name: string) => ({ id, name, category: "TRANSMISSIBLE", contagionRate: 0.1, mortalityRate: 0.01,
    prevalence: 5, prevalenceBase: 5, hasVaccine: false, preventionSensitivity: 0.5, monthlyCostPerPatient: 100, classAffinity: {} });
  const estado = (pop = 10_000_000) => crearEstadoBase({
    currentYear: 2024, currentMonth: 6, population: pop,
    regions: [region] as never,
    diseases: [disease("d1", "Gripe"), disease("d2", "Dengue"), disease("d3", "TB")] as never,
  });
  const crear = (request: Record<string, unknown>, state = estado()) =>
    createNewDecisions(state, { newLongRunningDecisions: [request as never] });

  it("crea un hospital con nombre, duración y costo fijados por el motor", () => {
    const { decisions, rejections } = crear({ type: "HOSPITAL_CONSTRUCTION", parameters: { regionId: "r1", level: "secondary" } });
    expect(rejections).toEqual([]);
    expect(decisions).toHaveLength(1);
    expect(decisions[0]).toMatchObject({
      id: "lrd-test-seed-2024-6-0",
      type: "HOSPITAL_CONSTRUCTION",
      name: "Construcción hospital secondary — Capital",
      totalMonths: BALANCE.HOSPITAL_DURATIONS.secondary,
      monthsRemaining: BALANCE.HOSPITAL_DURATIONS.secondary,
      monthlyCost: BALANCE.HOSPITAL_COSTS.secondary,
      status: "IN_PROGRESS",
      parameters: { regionId: "r1", level: "secondary" },
      effectOnCompletion: {},
    });
    expect(decisions[0].progressLog).toHaveLength(1);
  });

  it("ignora el costo, la duración, el nombre y los efectos que envíe el cliente", () => {
    const { decisions } = crear({
      type: "HOSPITAL_CONSTRUCTION", name: "Gratis", totalMonths: 1, monthlyCost: -9_999_999_999,
      effectOnCompletion: { treasury: 1e12 }, parameters: { regionId: "r1", level: "primary", extra: "x" },
    });
    expect(decisions[0].monthlyCost).toBe(BALANCE.HOSPITAL_COSTS.primary);
    expect(decisions[0].totalMonths).toBe(BALANCE.HOSPITAL_DURATIONS.primary);
    expect(decisions[0].name).not.toBe("Gratis");
    expect(decisions[0].effectOnCompletion).toEqual({});
    expect(decisions[0].parameters).toEqual({ regionId: "r1", level: "primary" });
  });

  it("escala el costo con la población del estado", () => {
    const { decisions } = crear({ type: "HOSPITAL_CONSTRUCTION", parameters: { regionId: "r1", level: "tertiary" } }, estado(40_000_000));
    expect(decisions[0].monthlyCost).toBe(BALANCE.HOSPITAL_COSTS.tertiary * 4);
  });

  it("investigación médica: nombre y parámetros salen del estado", () => {
    const { decisions } = crear({ type: "MEDICAL_RESEARCH", parameters: { diseaseIds: ["d1", "d2", "d1"] } });
    expect(decisions[0].name).toBe("Investigación médica — Gripe, Dengue");
    expect(decisions[0].parameters).toEqual({ diseaseIds: ["d1", "d2"] });
    expect(decisions[0].totalMonths).toBe(BALANCE.MEDICAL_RESEARCH_DURATION);
    expect(decisions[0].monthlyCost).toBe(BALANCE.MEDICAL_RESEARCH_COST);
  });

  it.each([
    ["tipo desconocido", { type: "OBRA_DE_PRUEBA", monthlyCost: 1 }, "tipo de decisión no reconocido"],
    ["sin tipo", {}, "tipo de decisión no reconocido"],
    ["nivel inválido", { type: "HOSPITAL_CONSTRUCTION", parameters: { regionId: "r1", level: "mega" } }, "nivel de hospital inválido"],
    ["nivel heredado de Object (constructor)", { type: "HOSPITAL_CONSTRUCTION", parameters: { regionId: "r1", level: "constructor" } }, "nivel de hospital inválido"],
    ["región inexistente", { type: "HOSPITAL_CONSTRUCTION", parameters: { regionId: "zzz", level: "primary" } }, "región inexistente"],
    ["sin parámetros", { type: "HOSPITAL_CONSTRUCTION" }, "nivel de hospital inválido"],
    ["enfermedad inexistente", { type: "MEDICAL_RESEARCH", parameters: { diseaseIds: ["nope"] } }, "enfermedad inexistente"],
    ["diseaseIds no es un arreglo", { type: "MEDICAL_RESEARCH", parameters: { diseaseIds: "d1" } }, "enfermedad inexistente"],
    ["más de 2 enfermedades", { type: "MEDICAL_RESEARCH", parameters: { diseaseIds: ["d1", "d2", "d3"] } }, "máximo 2"],
  ])("rechaza: %s", (_nombre, request, motivo) => {
    const { decisions, rejections } = crear(request);
    expect(decisions).toEqual([]);
    expect(rejections).toHaveLength(1);
    expect(rejections[0]).toContain(motivo);
  });

  it("las rechazadas no consumen el índice de los ids de las válidas", () => {
    const { decisions, rejections } = createNewDecisions(estado(), {
      newLongRunningDecisions: [
        { type: "HOSPITAL_CONSTRUCTION", parameters: { regionId: "zzz", level: "primary" } },
        { type: "HOSPITAL_CONSTRUCTION", parameters: { regionId: "r1", level: "primary" } },
        { type: "HOSPITAL_CONSTRUCTION", parameters: { regionId: "r1", level: "secondary" } },
      ],
    });
    expect(rejections).toHaveLength(1);
    expect(decisions.map((d) => d.id)).toEqual(["lrd-test-seed-2024-6-0", "lrd-test-seed-2024-6-1"]);
  });

  it("devuelve vacío si no hay newLongRunningDecisions", () => {
    expect(createNewDecisions(crearEstadoBase(), emptyInput())).toEqual({ decisions: [], rejections: [] });
  });
});

describe("applyDecisionEffects", () => {
  it("OBRA_DE_PRUEBA no modifica el estado (no-op)", () => {
    const state = crearEstadoBase();
    const treasuryBefore = state.treasury;
    const completed = [crearLrd({ status: "COMPLETED", monthsRemaining: 0 })];
    applyDecisionEffects(completed, state);
    // No-op: el estado no cambia
    expect(state.treasury).toBe(treasuryBefore);
  });

  it("aplica efectos si el tipo lo requiere (placeholder para futuros tipos)", () => {
    const state = crearEstadoBase();
    const completed = [
      crearLrd({ id: "lrd-future", type: "OBRA_DE_PRUEBA", status: "COMPLETED", monthsRemaining: 0 }),
    ];
    // No deberia lanzar errores para tipos desconocidos
    expect(() => applyDecisionEffects(completed, state)).not.toThrow();
  });
});

function crearRegionLrd(overrides?: Partial<RegionState>): RegionState {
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

describe("LRD propios de Fase 4 (Economía/Seguridad/Educación/Defensa)", () => {
  describe("ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION", () => {
    it("agrega ECONOMY_INDUSTRIAL_PARK_OUTPUT_BOOST al stock existente de industrial_output", () => {
      const state = crearEstadoBase({
        resourceStocks: [{ id: "rs-1", resourceType: "industrial_output", quantity: 1000 }],
      });
      const completed = [crearLrd({ type: "ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION", status: "COMPLETED" })];
      applyDecisionEffects(completed, state);
      const stock = state.resourceStocks.find((s) => s.resourceType === "industrial_output")!;
      expect(stock.quantity).toBe(1000 + BALANCE.ECONOMY_INDUSTRIAL_PARK_OUTPUT_BOOST);
    });

    it("crea el stock si todavia no existe (partida sin industrial_output previo)", () => {
      const state = crearEstadoBase({ resourceStocks: [] });
      const completed = [crearLrd({ type: "ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION", status: "COMPLETED" })];
      applyDecisionEffects(completed, state);
      const stock = state.resourceStocks.find((s) => s.resourceType === "industrial_output");
      expect(stock?.quantity).toBe(BALANCE.ECONOMY_INDUSTRIAL_PARK_OUTPUT_BOOST);
    });

    it("buildIndustrialParkInput arma el payload correcto", () => {
      const input = buildIndustrialParkInput(50_000_000);
      expect(input.type).toBe("ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION");
      expect(input.totalMonths).toBe(BALANCE.ECONOMY_INDUSTRIAL_PARK_DURATION);
    });
  });

  describe("ECONOMY_FREE_TRADE_ZONE_CONSTRUCTION (2da LRD de Economía, regional)", () => {
    it("sube infrastructureLevel de la region elegida", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", infrastructureLevel: 40 })] });
      const completed = [
        crearLrd({ type: "ECONOMY_FREE_TRADE_ZONE_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBe(40 + BALANCE.ECONOMY_FREE_TRADE_ZONE_INFRA_BOOST);
    });

    it("nunca supera 100", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", infrastructureLevel: 95 })] });
      const completed = [
        crearLrd({ type: "ECONOMY_FREE_TRADE_ZONE_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBeLessThanOrEqual(100);
    });

    it("region inexistente no lanza error", () => {
      const state = crearEstadoBase({ regions: [] });
      const completed = [
        crearLrd({ type: "ECONOMY_FREE_TRADE_ZONE_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "no-existe" } }),
      ];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildFreeTradeZoneInput arma el payload correcto", () => {
      const input = buildFreeTradeZoneInput("r1", "Región de Prueba", 50_000_000);
      expect(input.type).toBe("ECONOMY_FREE_TRADE_ZONE_CONSTRUCTION");
      expect(input.totalMonths).toBe(BALANCE.ECONOMY_FREE_TRADE_ZONE_DURATION);
      expect(input.parameters).toEqual({ regionId: "r1" });
    });
  });

  describe("SECURITY_POLICE_ACADEMY_CONSTRUCTION", () => {
    it("reduce accessModifier de la region elegida", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", accessModifier: 0.6 })] });
      const completed = [
        crearLrd({ type: "SECURITY_POLICE_ACADEMY_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].accessModifier).toBeCloseTo(0.6 - BALANCE.SECURITY_POLICE_ACADEMY_ACCESS_REDUCTION, 5);
    });

    it("nunca baja de 0", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", accessModifier: 0.05 })] });
      const completed = [
        crearLrd({ type: "SECURITY_POLICE_ACADEMY_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].accessModifier).toBeGreaterThanOrEqual(0);
    });

    it("sin regionId en parameters, no hace nada", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", accessModifier: 0.6 })] });
      const completed = [crearLrd({ type: "SECURITY_POLICE_ACADEMY_CONSTRUCTION", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].accessModifier).toBe(0.6);
    });

    it("buildPoliceAcademyInput arma el payload correcto", () => {
      const input = buildPoliceAcademyInput("r1", "Región de Prueba", 50_000_000);
      expect(input.type).toBe("SECURITY_POLICE_ACADEMY_CONSTRUCTION");
      expect(input.parameters).toEqual({ regionId: "r1" });
    });
  });

  describe("SECURITY_PRISON_REFORM (2da LRD de Seguridad, nacional)", () => {
    it("agrega SECURITY_PRISON_REFORM_CAPACITY_BOOST al stock existente de prison_capacity", () => {
      const state = crearEstadoBase({
        resourceStocks: [{ id: "rs-1", resourceType: "prison_capacity", quantity: 10 }],
      });
      const completed = [crearLrd({ type: "SECURITY_PRISON_REFORM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      const stock = state.resourceStocks.find((s) => s.resourceType === "prison_capacity")!;
      expect(stock.quantity).toBe(10 + BALANCE.SECURITY_PRISON_REFORM_CAPACITY_BOOST);
    });

    it("crea el stock si todavia no existe (partida sin prison_capacity previo)", () => {
      const state = crearEstadoBase({ resourceStocks: [] });
      const completed = [crearLrd({ type: "SECURITY_PRISON_REFORM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      const stock = state.resourceStocks.find((s) => s.resourceType === "prison_capacity");
      expect(stock?.quantity).toBe(BALANCE.SECURITY_PRISON_REFORM_CAPACITY_BOOST);
    });

    it("es nacional — sin regionId, no lanza error aunque no haya regiones", () => {
      const state = crearEstadoBase({ regions: [], resourceStocks: [] });
      const completed = [crearLrd({ type: "SECURITY_PRISON_REFORM", status: "COMPLETED", parameters: {} })];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildPrisonReformInput arma el payload correcto", () => {
      const input = buildPrisonReformInput(50_000_000);
      expect(input.type).toBe("SECURITY_PRISON_REFORM");
      expect(input.totalMonths).toBe(BALANCE.SECURITY_PRISON_REFORM_DURATION);
      expect(input.parameters).toEqual({});
    });
  });

  describe("EDUCATION_UNIVERSITY_CONSTRUCTION", () => {
    it("sube infrastructureLevel de la region elegida", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", infrastructureLevel: 40 })] });
      const completed = [
        crearLrd({ type: "EDUCATION_UNIVERSITY_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBe(40 + BALANCE.EDUCATION_UNIVERSITY_INFRA_BOOST);
    });

    it("nunca supera 100", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", infrastructureLevel: 95 })] });
      const completed = [
        crearLrd({ type: "EDUCATION_UNIVERSITY_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBeLessThanOrEqual(100);
    });

    it("buildUniversityInput arma el payload correcto", () => {
      const input = buildUniversityInput("r1", "Región de Prueba", 50_000_000);
      expect(input.type).toBe("EDUCATION_UNIVERSITY_CONSTRUCTION");
      expect(input.totalMonths).toBe(BALANCE.EDUCATION_UNIVERSITY_DURATION);
    });
  });

  describe("EDUCATION_NATIONAL_LITERACY_PROGRAM (2da LRD de Educación, nacional)", () => {
    it("sube infrastructureLevel de TODAS las regiones", () => {
      const state = crearEstadoBase({
        regions: [
          crearRegionLrd({ id: "r1", infrastructureLevel: 40 }),
          crearRegionLrd({ id: "r2", infrastructureLevel: 60 }),
        ],
      });
      const completed = [crearLrd({ type: "EDUCATION_NATIONAL_LITERACY_PROGRAM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBe(40 + BALANCE.EDUCATION_NATIONAL_LITERACY_PROGRAM_INFRA_BOOST);
      expect(state.regions[1].infrastructureLevel).toBe(60 + BALANCE.EDUCATION_NATIONAL_LITERACY_PROGRAM_INFRA_BOOST);
    });

    it("nunca supera 100 en ninguna region", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", infrastructureLevel: 95 })] });
      const completed = [crearLrd({ type: "EDUCATION_NATIONAL_LITERACY_PROGRAM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBeLessThanOrEqual(100);
    });

    it("es nacional — sin regiones no lanza error", () => {
      const state = crearEstadoBase({ regions: [] });
      const completed = [crearLrd({ type: "EDUCATION_NATIONAL_LITERACY_PROGRAM", status: "COMPLETED", parameters: {} })];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildNationalLiteracyProgramInput arma el payload correcto", () => {
      const input = buildNationalLiteracyProgramInput(50_000_000);
      expect(input.type).toBe("EDUCATION_NATIONAL_LITERACY_PROGRAM");
      expect(input.totalMonths).toBe(BALANCE.EDUCATION_NATIONAL_LITERACY_PROGRAM_DURATION);
      expect(input.parameters).toEqual({});
    });
  });

  describe("DEFENSE_MILITARY_BASE_CONSTRUCTION", () => {
    it("reduce accessModifier de la region elegida", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", accessModifier: 0.7 })] });
      const completed = [
        crearLrd({ type: "DEFENSE_MILITARY_BASE_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].accessModifier).toBeCloseTo(0.7 - BALANCE.DEFENSE_MILITARY_BASE_ACCESS_REDUCTION, 5);
    });

    it("region inexistente no lanza error", () => {
      const state = crearEstadoBase({ regions: [] });
      const completed = [
        crearLrd({ type: "DEFENSE_MILITARY_BASE_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "no-existe" } }),
      ];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildMilitaryBaseInput arma el payload correcto", () => {
      const input = buildMilitaryBaseInput("r1", "Región de Prueba", 50_000_000);
      expect(input.type).toBe("DEFENSE_MILITARY_BASE_CONSTRUCTION");
      expect(input.parameters).toEqual({ regionId: "r1" });
    });
  });

  describe("DEFENSE_CIVILIAN_CONTROL_REFORM (2da LRD de Defensa, nacional)", () => {
    it("suma el bono a regimeMetrics.militarySubordination", () => {
      const state = crearEstadoBase();
      const completed = [crearLrd({ type: "DEFENSE_CIVILIAN_CONTROL_REFORM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regimeMetrics.militarySubordination).toBe(85 + BALANCE.DEFENSE_CIVILIAN_CONTROL_REFORM_SUBORDINATION_BOOST);
    });

    it("nunca supera 100", () => {
      const state = crearEstadoBase({
        regimeMetrics: {
          powerConcentration: 30, pressFreedom: 80, judicialIndependence: 80,
          politicalPluralism: 80, civilLiberties: 80, transparency: 75, militarySubordination: 95,
        },
      });
      const completed = [crearLrd({ type: "DEFENSE_CIVILIAN_CONTROL_REFORM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regimeMetrics.militarySubordination).toBeLessThanOrEqual(100);
    });

    it("es nacional — sin regionId, no lanza error aunque no haya regiones", () => {
      const state = crearEstadoBase({ regions: [] });
      const completed = [crearLrd({ type: "DEFENSE_CIVILIAN_CONTROL_REFORM", status: "COMPLETED", parameters: {} })];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildCivilianControlReformInput arma el payload correcto", () => {
      const input = buildCivilianControlReformInput(50_000_000);
      expect(input.type).toBe("DEFENSE_CIVILIAN_CONTROL_REFORM");
      expect(input.totalMonths).toBe(BALANCE.DEFENSE_CIVILIAN_CONTROL_REFORM_DURATION);
      expect(input.parameters).toEqual({});
    });
  });

  describe("SOCIAL_COMMUNITY_CENTER_CONSTRUCTION", () => {
    it("reduce povertyModifier de la region elegida", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", povertyModifier: 1.2 })] });
      const completed = [
        crearLrd({ type: "SOCIAL_COMMUNITY_CENTER_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].povertyModifier).toBeCloseTo(1.2 - BALANCE.SOCIAL_COMMUNITY_CENTER_POVERTY_MODIFIER_REDUCTION, 5);
    });

    it("nunca baja de 0", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", povertyModifier: 0.1 })] });
      const completed = [
        crearLrd({ type: "SOCIAL_COMMUNITY_CENTER_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].povertyModifier).toBeGreaterThanOrEqual(0);
    });

    it("sin regionId en parameters, no hace nada", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", povertyModifier: 1.2 })] });
      const completed = [crearLrd({ type: "SOCIAL_COMMUNITY_CENTER_CONSTRUCTION", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].povertyModifier).toBe(1.2);
    });

    it("buildCommunityCenterInput arma el payload correcto", () => {
      const input = buildCommunityCenterInput("r1", "Región de Prueba", 50_000_000);
      expect(input.type).toBe("SOCIAL_COMMUNITY_CENTER_CONSTRUCTION");
      expect(input.totalMonths).toBe(BALANCE.SOCIAL_COMMUNITY_CENTER_DURATION);
      expect(input.parameters).toEqual({ regionId: "r1" });
    });
  });

  describe("SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM (2da LRD de Desarrollo Social, nacional)", () => {
    it("reduce povertyModifier de TODAS las regiones", () => {
      const state = crearEstadoBase({
        regions: [
          crearRegionLrd({ id: "r1", povertyModifier: 1.2 }),
          crearRegionLrd({ id: "r2", povertyModifier: 0.8 }),
        ],
      });
      const completed = [crearLrd({ type: "SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].povertyModifier).toBeCloseTo(1.2 - BALANCE.SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM_POVERTY_MODIFIER_REDUCTION, 5);
      expect(state.regions[1].povertyModifier).toBeCloseTo(0.8 - BALANCE.SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM_POVERTY_MODIFIER_REDUCTION, 5);
    });

    it("nunca baja de 0 en ninguna region", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", povertyModifier: 0.05 })] });
      const completed = [crearLrd({ type: "SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].povertyModifier).toBeGreaterThanOrEqual(0);
    });

    it("es nacional — sin regiones no lanza error", () => {
      const state = crearEstadoBase({ regions: [] });
      const completed = [crearLrd({ type: "SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM", status: "COMPLETED", parameters: {} })];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildNationalCashTransferProgramInput arma el payload correcto", () => {
      const input = buildNationalCashTransferProgramInput(50_000_000);
      expect(input.type).toBe("SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM");
      expect(input.totalMonths).toBe(BALANCE.SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM_DURATION);
      expect(input.parameters).toEqual({});
    });
  });

  describe("COURTHOUSE_CONSTRUCTION", () => {
    it("reduce accessModifier de la region elegida", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", accessModifier: 0.6 })] });
      const completed = [crearLrd({ type: "COURTHOUSE_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].accessModifier).toBeCloseTo(0.6 - BALANCE.JUSTICE_COURTHOUSE_ACCESS_REDUCTION, 5);
    });

    it("nunca baja de 0", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", accessModifier: 0.05 })] });
      const completed = [crearLrd({ type: "COURTHOUSE_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].accessModifier).toBeGreaterThanOrEqual(0);
    });

    it("region inexistente no lanza error", () => {
      const state = crearEstadoBase({ regions: [] });
      const completed = [crearLrd({ type: "COURTHOUSE_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "no-existe" } })];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildCourthouseInput arma el payload correcto", () => {
      const input = buildCourthouseInput("r1", "Región de Prueba", 50_000_000);
      expect(input.type).toBe("COURTHOUSE_CONSTRUCTION");
      expect(input.totalMonths).toBe(BALANCE.JUSTICE_COURTHOUSE_DURATION);
      expect(input.parameters).toEqual({ regionId: "r1" });
    });
  });

  describe("AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION", () => {
    it("sube infrastructureLevel de la region elegida", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", infrastructureLevel: 40 })] });
      const completed = [
        crearLrd({ type: "AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBe(40 + BALANCE.AGRICULTURE_IRRIGATION_INFRA_BOOST);
    });

    it("nunca supera 100", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", infrastructureLevel: 95 })] });
      const completed = [
        crearLrd({ type: "AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      ];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBeLessThanOrEqual(100);
    });

    it("region inexistente no lanza error", () => {
      const state = crearEstadoBase({ regions: [] });
      const completed = [
        crearLrd({ type: "AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "no-existe" } }),
      ];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildIrrigationSystemInput arma el payload correcto", () => {
      const input = buildIrrigationSystemInput("r1", "Región de Prueba", 50_000_000);
      expect(input.type).toBe("AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION");
      expect(input.totalMonths).toBe(BALANCE.AGRICULTURE_IRRIGATION_DURATION);
      expect(input.parameters).toEqual({ regionId: "r1" });
    });
  });

  describe("AGRICULTURE_NATIONAL_MODERNIZATION_PLAN (2da LRD de Agricultura, nacional)", () => {
    it("sube infrastructureLevel de TODAS las regiones RURAL", () => {
      const state = crearEstadoBase({
        regions: [
          crearRegionLrd({ id: "r1", type: "RURAL", infrastructureLevel: 40 }),
          crearRegionLrd({ id: "r2", type: "RURAL", infrastructureLevel: 55 }),
        ],
      });
      const completed = [crearLrd({ type: "AGRICULTURE_NATIONAL_MODERNIZATION_PLAN", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBe(40 + BALANCE.AGRICULTURE_NATIONAL_MODERNIZATION_PLAN_INFRA_BOOST);
      expect(state.regions[1].infrastructureLevel).toBe(55 + BALANCE.AGRICULTURE_NATIONAL_MODERNIZATION_PLAN_INFRA_BOOST);
    });

    it("no afecta regiones que no son RURAL", () => {
      const state = crearEstadoBase({
        regions: [crearRegionLrd({ id: "r1", type: "URBAN", infrastructureLevel: 40 })],
      });
      const completed = [crearLrd({ type: "AGRICULTURE_NATIONAL_MODERNIZATION_PLAN", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBe(40);
    });

    it("nunca supera 100", () => {
      const state = crearEstadoBase({ regions: [crearRegionLrd({ id: "r1", type: "RURAL", infrastructureLevel: 95 })] });
      const completed = [crearLrd({ type: "AGRICULTURE_NATIONAL_MODERNIZATION_PLAN", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regions[0].infrastructureLevel).toBeLessThanOrEqual(100);
    });

    it("es nacional — sin regiones no lanza error", () => {
      const state = crearEstadoBase({ regions: [] });
      const completed = [crearLrd({ type: "AGRICULTURE_NATIONAL_MODERNIZATION_PLAN", status: "COMPLETED", parameters: {} })];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildNationalModernizationPlanInput arma el payload correcto", () => {
      const input = buildNationalModernizationPlanInput(50_000_000);
      expect(input.type).toBe("AGRICULTURE_NATIONAL_MODERNIZATION_PLAN");
      expect(input.totalMonths).toBe(BALANCE.AGRICULTURE_NATIONAL_MODERNIZATION_PLAN_DURATION);
      expect(input.parameters).toEqual({});
    });
  });

  describe("JUSTICE_JUDICIAL_REFORM (2da LRD de Justicia, nacional)", () => {
    it("suma el bono a regimeMetrics.judicialIndependence", () => {
      const state = crearEstadoBase();
      const completed = [crearLrd({ type: "JUSTICE_JUDICIAL_REFORM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regimeMetrics.judicialIndependence).toBe(80 + BALANCE.JUSTICE_JUDICIAL_REFORM_INDEPENDENCE_BOOST);
    });

    it("nunca supera 100", () => {
      const state = crearEstadoBase({
        regimeMetrics: {
          powerConcentration: 30, pressFreedom: 80, judicialIndependence: 95,
          politicalPluralism: 80, civilLiberties: 80, transparency: 75, militarySubordination: 85,
        },
      });
      const completed = [crearLrd({ type: "JUSTICE_JUDICIAL_REFORM", status: "COMPLETED", parameters: {} })];
      applyDecisionEffects(completed, state);
      expect(state.regimeMetrics.judicialIndependence).toBeLessThanOrEqual(100);
    });

    it("es nacional — sin regionId, no lanza error aunque no haya regiones", () => {
      const state = crearEstadoBase({ regions: [] });
      const completed = [crearLrd({ type: "JUSTICE_JUDICIAL_REFORM", status: "COMPLETED", parameters: {} })];
      expect(() => applyDecisionEffects(completed, state)).not.toThrow();
    });

    it("buildJudicialReformInput arma el payload correcto", () => {
      const input = buildJudicialReformInput(50_000_000);
      expect(input.type).toBe("JUSTICE_JUDICIAL_REFORM");
      expect(input.totalMonths).toBe(BALANCE.JUSTICE_JUDICIAL_REFORM_DURATION);
      expect(input.parameters).toEqual({});
    });
  });

  it("los 7 tipos nuevos no interfieren entre si dentro del mismo lote de completados", () => {
    const state = crearEstadoBase({
      regions: [crearRegionLrd({ id: "r1", accessModifier: 0.6, infrastructureLevel: 40, povertyModifier: 1.2 })],
      resourceStocks: [{ id: "rs-1", resourceType: "industrial_output", quantity: 500 }],
    });
    const completed = [
      crearLrd({ id: "l1", type: "ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION", status: "COMPLETED" }),
      crearLrd({ id: "l2", type: "SECURITY_POLICE_ACADEMY_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      crearLrd({ id: "l3", type: "EDUCATION_UNIVERSITY_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
      crearLrd({ id: "l4", type: "SOCIAL_COMMUNITY_CENTER_CONSTRUCTION", status: "COMPLETED", parameters: { regionId: "r1" } }),
    ];
    applyDecisionEffects(completed, state);
    expect(state.resourceStocks.find((s) => s.resourceType === "industrial_output")!.quantity).toBe(500 + BALANCE.ECONOMY_INDUSTRIAL_PARK_OUTPUT_BOOST);
    expect(state.regions[0].accessModifier).toBeCloseTo(0.6 - BALANCE.SECURITY_POLICE_ACADEMY_ACCESS_REDUCTION, 5);
    expect(state.regions[0].infrastructureLevel).toBe(40 + BALANCE.EDUCATION_UNIVERSITY_INFRA_BOOST);
    expect(state.regions[0].povertyModifier).toBeCloseTo(1.2 - BALANCE.SOCIAL_COMMUNITY_CENTER_POVERTY_MODIFIER_REDUCTION, 5);
  });
});

describe("flujo completo LRD", () => {
  it("crear → avanzar hasta completar → verificar efectos", () => {
    const state = crearEstadoBase({
      currentYear: 2024,
      currentMonth: 1,
      treasury: 2_000_000,
    });

    // Una LRD recién creada (la creación por input se prueba aparte)
    const newLrds = [crearLrd({ id: "lrd-2024-1-0", name: "Proyecto de 3 meses", monthsRemaining: 3, totalMonths: 3, monthlyCost: 100_000 })];
    expect(newLrds[0].monthsRemaining).toBe(3);

    // Mes 1: avanzar
    const stateMes1 = { ...state, longRunningDecisions: newLrds };
    const r1 = advanceDecisions(stateMes1, emptyInput());
    expect(r1.updatedDecisions[0].monthsRemaining).toBe(2);
    expect(r1.totalCost).toBe(100_000);

    // Mes 2: avanzar
    const stateMes2 = {
      ...stateMes1,
      longRunningDecisions: r1.updatedDecisions,
    };
    const r2 = advanceDecisions(stateMes2, emptyInput());
    expect(r2.updatedDecisions[0].monthsRemaining).toBe(1);

    // Mes 3: avanzar → completa
    const stateMes3 = {
      ...stateMes2,
      longRunningDecisions: r2.updatedDecisions,
    };
    const r3 = advanceDecisions(stateMes3, emptyInput());
    expect(r3.updatedDecisions[0].monthsRemaining).toBe(0);
    expect(r3.updatedDecisions[0].status).toBe("COMPLETED");
    expect(r3.completed).toHaveLength(1);
  });

  it("cancelar en medio pierde lo invertido", () => {
    const state = crearEstadoBase({
      currentYear: 2024,
      currentMonth: 1,
      treasury: 2_000_000,
    });

    // Una LRD recién creada (la creación por input se prueba aparte)
    const newLrds = [crearLrd({ id: "lrd-2024-1-0", name: "Proyecto cancelado", monthsRemaining: 6, totalMonths: 6, monthlyCost: 200_000 })];

    // Mes 1: avanzar
    const stateMes1 = { ...state, longRunningDecisions: newLrds };
    const r1 = advanceDecisions(stateMes1, emptyInput());
    expect(r1.totalCost).toBe(200_000);

    // Mes 2: cancelar
    const cancelInput: TurnInput = { cancelDecisionIds: [newLrds[0].id] };
    const stateMes2 = {
      ...stateMes1,
      currentMonth: 2,
      longRunningDecisions: r1.updatedDecisions,
    };
    const r2 = advanceDecisions(stateMes2, cancelInput);
    expect(r2.updatedDecisions[0].status).toBe("CANCELLED");
    // El costo del mes 2 NO se descuenta (se cancela antes)
    expect(r2.totalCost).toBe(0);
    expect(r2.cancelled).toHaveLength(1);
  });
});
