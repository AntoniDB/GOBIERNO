import { describe, it, expect } from "vitest";
import { createRNG } from "@/lib/rng";
import type { GameState, MinistryState, ScienceFieldState } from "@/lib/engine/types";
import {
  calculateEngineerProductionFromScienceTech,
  calculateLabEquipmentDemand,
  updateScienceFields,
  applyResearchGrantsProgram,
  applyTechTransferOfficeProgram,
  applyInternationalCollaborationProgram,
  detectResearchStagnation,
  applyResearchStagnationEffects,
  detectPatentFraudScandal,
} from "@/lib/engine/science-tech";

function crearMinisterioCienciaTecnologia(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-cyt",
    key: "SCIENCE_TECH",
    budgetPercent: 2,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { inversionInvestigacion: 40, vinculacionUniversidades: 40 },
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
    ministries: [crearMinisterioCienciaTecnologia()],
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
    laborSegments: [],
    scienceFields: [],
    pollutionSources: [],
    ...overrides,
  };
}

function crearCampo(overrides?: Partial<ScienceFieldState>): ScienceFieldState {
  return {
    id: "science-field-BASIC",
    field: "BASIC",
    outputIndex: 40,
    commercializationRate: 8,
    ...overrides,
  };
}

describe("calculateEngineerProductionFromScienceTech", () => {
  it("mas vinculacion con universidades sube la produccion de engineers", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { vinculacionUniversidades: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { vinculacionUniversidades: 95 } })] });
    expect(calculateEngineerProductionFromScienceTech(stateAlta)).toBeGreaterThan(calculateEngineerProductionFromScienceTech(stateBaja));
  });

  it("mas eficiencia ministerial sube la produccion", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ efficiency: 5 })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ efficiency: 95 })] });
    expect(calculateEngineerProductionFromScienceTech(stateAlta)).toBeGreaterThan(calculateEngineerProductionFromScienceTech(stateBaja));
  });

  it("sin ministerio de Ciencia y Tecnologia, produccion es 0", () => {
    expect(calculateEngineerProductionFromScienceTech(crearEstadoBase({ ministries: [] }))).toBe(0);
  });

  it("nunca es negativa", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ efficiency: 0, subDecisions: { vinculacionUniversidades: 0 } })] });
    expect(calculateEngineerProductionFromScienceTech(state)).toBeGreaterThanOrEqual(0);
  });

  it("un outputIndex APPLIED por encima de 50 escala la produccion hacia arriba", () => {
    const state = crearEstadoBase({
      scienceFields: [crearCampo({ id: "science-field-APPLIED", field: "APPLIED", outputIndex: 90 })],
    });
    const stateBase = crearEstadoBase({ scienceFields: [] });
    expect(calculateEngineerProductionFromScienceTech(state)).toBeGreaterThan(
      calculateEngineerProductionFromScienceTech(stateBase),
    );
  });

  it("acepta un catalogo explicito (fields) sin leer state.scienceFields — uso de snapshot.ts", () => {
    const state = crearEstadoBase({ scienceFields: [] });
    const fields: ScienceFieldState[] = [crearCampo({ id: "science-field-APPLIED", field: "APPLIED", outputIndex: 90 })];
    const conCatalogo = calculateEngineerProductionFromScienceTech(state, fields);
    const sinCatalogo = calculateEngineerProductionFromScienceTech(state);
    expect(conCatalogo).toBeGreaterThan(sinCatalogo);
  });
});

describe("calculateLabEquipmentDemand", () => {
  it("sin campo APPLIED, demanda 0", () => {
    expect(calculateLabEquipmentDemand(crearEstadoBase({ scienceFields: [] }))).toBe(0);
  });

  it("mas outputIndex APPLIED sube la demanda", () => {
    const stateBaja = crearEstadoBase({
      scienceFields: [crearCampo({ id: "science-field-APPLIED", field: "APPLIED", outputIndex: 10 })],
    });
    const stateAlta = crearEstadoBase({
      scienceFields: [crearCampo({ id: "science-field-APPLIED", field: "APPLIED", outputIndex: 90 })],
    });
    expect(calculateLabEquipmentDemand(stateAlta)).toBeGreaterThan(calculateLabEquipmentDemand(stateBaja));
  });
});

describe("updateScienceFields", () => {
  it("sin catalogo previo, usa el objetivo de formula directo (sin drift)", () => {
    const state = crearEstadoBase();
    const result = updateScienceFields(state);
    expect(result).toHaveLength(2);
    expect(result.find((f) => f.field === "BASIC")).toBeDefined();
    expect(result.find((f) => f.field === "APPLIED")).toBeDefined();
  });

  it("mas enfoqueAplicado sube el outputIndex objetivo de APPLIED y baja el de BASIC", () => {
    const stateBasica = crearEstadoBase({
      ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { inversionInvestigacion: 60, enfoqueAplicado: 5 } })],
    });
    const stateAplicada = crearEstadoBase({
      ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { inversionInvestigacion: 60, enfoqueAplicado: 95 } })],
    });
    const basicEnBasica = updateScienceFields(stateBasica).find((f) => f.field === "BASIC")!;
    const basicEnAplicada = updateScienceFields(stateAplicada).find((f) => f.field === "BASIC")!;
    expect(basicEnBasica.outputIndex).toBeGreaterThan(basicEnAplicada.outputIndex);
  });

  it("el outputIndex de BASIC del turno anterior alimenta (spillover) el objetivo de APPLIED", () => {
    const base = () => crearEstadoBase({
      ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { inversionInvestigacion: 40, enfoqueAplicado: 100 } })],
    });

    const stateSinSpillover = base();
    stateSinSpillover.scienceFields = [crearCampo({ field: "BASIC", outputIndex: 5 })];
    const appliedSinSpillover = updateScienceFields(stateSinSpillover).find((f) => f.field === "APPLIED")!;

    const stateConSpillover = base();
    stateConSpillover.scienceFields = [crearCampo({ field: "BASIC", outputIndex: 95 })];
    const appliedConSpillover = updateScienceFields(stateConSpillover).find((f) => f.field === "APPLIED")!;

    expect(appliedConSpillover.outputIndex).toBeGreaterThan(appliedSinSpillover.outputIndex);
  });

  it("commercializationRate de BASIC se mantiene bajo y casi fijo", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { vinculacionUniversidades: 95 } })],
    });
    const basic = updateScienceFields(state).find((f) => f.field === "BASIC")!;
    expect(basic.commercializationRate).toBeLessThan(20);
  });

  it("mas vinculacion universitaria sube commercializationRate de APPLIED", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { vinculacionUniversidades: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioCienciaTecnologia({ subDecisions: { vinculacionUniversidades: 95 } })] });
    const appliedBaja = updateScienceFields(stateBaja).find((f) => f.field === "APPLIED")!;
    const appliedAlta = updateScienceFields(stateAlta).find((f) => f.field === "APPLIED")!;
    expect(appliedAlta.commercializationRate).toBeGreaterThan(appliedBaja.commercializationRate);
  });

  it("converge gradualmente (drift) hacia el objetivo en vez de saltar de golpe", () => {
    // Regla de oro post-bugfix 54c7fa4: verificar la secuencia real.
    const prevBasic = crearCampo({ field: "BASIC", outputIndex: 40, commercializationRate: 8 });
    const state = crearEstadoBase({
      ministries: [crearMinisterioCienciaTecnologia({ efficiency: 100, subDecisions: { inversionInvestigacion: 100, enfoqueAplicado: 0 } })],
      scienceFields: [prevBasic],
    });
    const basic = updateScienceFields(state).find((f) => f.field === "BASIC")!;
    expect(basic.outputIndex).toBeGreaterThan(prevBasic.outputIndex);
    expect(basic.outputIndex).toBeLessThan(100);
  });
});

describe("Programas operativos de Ciencia y Tecnología", () => {
  it("applyResearchGrantsProgram sube outputIndex BASIC hacia un maximo", () => {
    const basic = crearCampo({ field: "BASIC", outputIndex: 50 });
    const state = crearEstadoBase({ scienceFields: [basic] });
    applyResearchGrantsProgram(state);
    expect(basic.outputIndex).toBeGreaterThan(50);
  });

  it("applyTechTransferOfficeProgram sube commercializationRate APPLIED, no toca BASIC", () => {
    const basic = crearCampo({ field: "BASIC", commercializationRate: 8 });
    const applied = crearCampo({ id: "science-field-APPLIED", field: "APPLIED", commercializationRate: 20 });
    const state = crearEstadoBase({ scienceFields: [basic, applied] });
    applyTechTransferOfficeProgram(state);
    expect(applied.commercializationRate).toBeGreaterThan(20);
    expect(basic.commercializationRate).toBe(8);
  });

  it("applyInternationalCollaborationProgram sube outputIndex en AMBOS campos", () => {
    const basic = crearCampo({ field: "BASIC", outputIndex: 40 });
    const applied = crearCampo({ id: "science-field-APPLIED", field: "APPLIED", outputIndex: 45 });
    const state = crearEstadoBase({ scienceFields: [basic, applied] });
    applyInternationalCollaborationProgram(state);
    expect(basic.outputIndex).toBeGreaterThan(40);
    expect(applied.outputIndex).toBeGreaterThan(45);
  });
});

describe("Crisis: RESEARCH_STAGNATION", () => {
  it("no dispara con outputIndex BASIC alto", () => {
    const state = crearEstadoBase({ scienceFields: [crearCampo({ field: "BASIC", outputIndex: 80 })] });
    expect(detectResearchStagnation(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con outputIndex BASIC muy bajo (probabilistico)", () => {
    const base = crearEstadoBase({ scienceFields: [crearCampo({ field: "BASIC", outputIndex: 5 })] });
    let disparo = false;
    for (let i = 0; i < 150 && !disparo; i++) {
      if (detectResearchStagnation(base, createRNG(`stagnation-${i}`)).length > 0) disparo = true;
    }
    expect(disparo).toBe(true);
  });

  it("applyResearchStagnationEffects penaliza outputIndex APPLIED y resuelve tras la duracion", () => {
    const applied = crearCampo({ id: "science-field-APPLIED", field: "APPLIED", outputIndex: 50 });
    const state = crearEstadoBase({
      scienceFields: [applied],
      events: [{
        id: "research-stagnation-2024-1",
        type: "RESEARCH_STAGNATION",
        severity: 80,
        year: 2024,
        month: 1,
        description: "test",
        effectsApplied: { appliedPenalty: 12, durationMonths: 2, remainingMonths: 2 },
        resolvedAt: null,
      }],
    });

    applyResearchStagnationEffects(state);
    expect(applied.outputIndex).toBe(38);
    expect(state.events[0].resolvedAt).toBeNull();

    applyResearchStagnationEffects(state);
    expect(applied.outputIndex).toBe(26);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("Crisis: PATENT_FRAUD_SCANDAL", () => {
  it("no dispara con corrupcion baja, aunque la comercializacion sea alta", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioCienciaTecnologia({ internalCorruption: 5 })],
      scienceFields: [crearCampo({ id: "science-field-APPLIED", field: "APPLIED", commercializationRate: 90 })],
    });
    expect(detectPatentFraudScandal(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con comercializacion baja, aunque la corrupcion sea alta", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioCienciaTecnologia({ internalCorruption: 90 })],
      scienceFields: [crearCampo({ id: "science-field-APPLIED", field: "APPLIED", commercializationRate: 10 })],
    });
    expect(detectPatentFraudScandal(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con corrupcion y comercializacion altas (probabilistico), golpea transparencia y resetea comercializacion", () => {
    let disparo = false;
    for (let i = 0; i < 150 && !disparo; i++) {
      const applied = crearCampo({ id: "science-field-APPLIED", field: "APPLIED", commercializationRate: 90 });
      const state = crearEstadoBase({
        ministries: [crearMinisterioCienciaTecnologia({ internalCorruption: 90 })],
        scienceFields: [applied],
      });
      const transparenciaInicial = state.regimeMetrics.transparency;
      const eventos = detectPatentFraudScandal(state, createRNG(`fraud-${i}`));
      if (eventos.length > 0) {
        disparo = true;
        expect(state.regimeMetrics.transparency).toBeLessThan(transparenciaInicial);
        expect(applied.commercializationRate).toBeLessThan(90);
      }
    }
    expect(disparo).toBe(true);
  });
});
