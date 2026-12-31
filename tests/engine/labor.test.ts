import { describe, it, expect } from "vitest";
import { createRNG } from "@/lib/rng";
import type { GameState, MinistryState, LaborSegmentState } from "@/lib/engine/types";
import {
  calculateUnemploymentWithLabor,
  calculateVocationalTrainerDemand,
  calculateLaborTrainingFactor,
  updateLaborSegments,
  calculateUnemploymentWithLaborSegments,
  applyFormalizationIncentiveProgram,
  applyUnemploymentInsuranceProgram,
  applyVocationalTrainingProgram,
  detectLaborStrikeWave,
  applyLaborStrikeWaveEffects,
  detectInformalitySurge,
} from "@/lib/engine/labor";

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
    laborSegments: [],
    scienceFields: [],
    pollutionSources: [],
    ...overrides,
  };
}

function crearSegmento(overrides?: Partial<LaborSegmentState>): LaborSegmentState {
  return {
    id: "labor-segment-FORMAL",
    segment: "FORMAL",
    share: 60,
    protectionCoverage: 55,
    productivity: 55,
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

describe("calculateVocationalTrainerDemand / calculateLaborTrainingFactor", () => {
  it("mas inversion en capacitacion sube la demanda de instructores", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 95 } })] });
    expect(calculateVocationalTrainerDemand(stateAlta)).toBeGreaterThan(calculateVocationalTrainerDemand(stateBaja));
  });

  it("sin ministerio de Trabajo, demanda 0", () => {
    const state = crearEstadoBase({ ministries: [] });
    expect(calculateVocationalTrainerDemand(state)).toBe(0);
  });

  it("sin stock de teachers registrado, factor 1.0 (sin penalidad)", () => {
    const state = crearEstadoBase({ resourceStocks: [] });
    expect(calculateLaborTrainingFactor(state)).toBe(1.0);
  });

  it("con stock de teachers insuficiente, factor cae hacia el piso 0.5", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 90, regulacionLaboral: 50 } })],
      resourceStocks: [{ id: "rs-teachers", resourceType: "teachers", quantity: 1 }],
    });
    expect(calculateLaborTrainingFactor(state)).toBe(0.5);
  });

  it("con stock de teachers suficiente, factor 1.0", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 40 } })],
      resourceStocks: [{ id: "rs-teachers", resourceType: "teachers", quantity: 1_000_000 }],
    });
    expect(calculateLaborTrainingFactor(state)).toBe(1.0);
  });
});

describe("updateLaborSegments", () => {
  it("sin catalogo previo, usa el objetivo de formula directo (sin drift)", () => {
    const state = crearEstadoBase();
    const result = updateLaborSegments(state);
    expect(result).toHaveLength(2);
    const formal = result.find((s) => s.segment === "FORMAL")!;
    const informal = result.find((s) => s.segment === "INFORMAL")!;
    expect(formal.share + informal.share).toBeCloseTo(100, 5);
  });

  it("share FORMAL + INFORMAL siempre suma 100, en cualquier escenario", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 90, regulacionLaboral: 10 } })],
      laborSegments: [crearSegmento({ share: 70 }), crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 30 })],
    });
    const result = updateLaborSegments(state);
    const formal = result.find((s) => s.segment === "FORMAL")!;
    const informal = result.find((s) => s.segment === "INFORMAL")!;
    expect(formal.share + informal.share).toBeCloseTo(100, 5);
  });

  it("mas capacitacion (atenuada por instructores disponibles) sube el share FORMAL objetivo", () => {
    const base = () =>
      crearEstadoBase({ resourceStocks: [{ id: "rs-teachers", resourceType: "teachers", quantity: 1_000_000 }] });
    const stateBaja = base();
    stateBaja.ministries = [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 5, regulacionLaboral: 50 } })];
    const stateAlta = base();
    stateAlta.ministries = [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 95, regulacionLaboral: 50 } })];

    const formalBaja = updateLaborSegments(stateBaja).find((s) => s.segment === "FORMAL")!;
    const formalAlta = updateLaborSegments(stateAlta).find((s) => s.segment === "FORMAL")!;
    expect(formalAlta.share).toBeGreaterThan(formalBaja.share);
  });

  it("regulacion muy protectora baja el share FORMAL objetivo (empuja hacia informalidad)", () => {
    const stateFlexible = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ subDecisions: { regulacionLaboral: 5 } })] });
    const stateProtectora = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ subDecisions: { regulacionLaboral: 95 } })] });
    const formalFlexible = updateLaborSegments(stateFlexible).find((s) => s.segment === "FORMAL")!;
    const formalProtectora = updateLaborSegments(stateProtectora).find((s) => s.segment === "FORMAL")!;
    expect(formalProtectora.share).toBeLessThan(formalFlexible.share);
  });

  it("share FORMAL clampado a [LABOR_FORMAL_SHARE_MIN, LABOR_FORMAL_SHARE_MAX]", () => {
    const stateMin = crearEstadoBase({ ministries: [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 0, regulacionLaboral: 100 } })] });
    const formalMin = updateLaborSegments(stateMin).find((s) => s.segment === "FORMAL")!;
    expect(formalMin.share).toBeGreaterThanOrEqual(15);

    const stateMax = crearEstadoBase({
      ministries: [crearMinisterioTrabajo({ efficiency: 100, subDecisions: { inversionCapacitacion: 100, regulacionLaboral: 0 } })],
      resourceStocks: [{ id: "rs-teachers", resourceType: "teachers", quantity: 1_000_000 }],
    });
    const formalMax = updateLaborSegments(stateMax).find((s) => s.segment === "FORMAL")!;
    expect(formalMax.share).toBeLessThanOrEqual(90);
  });

  it("converge gradualmente (drift) hacia el objetivo en vez de saltar de golpe", () => {
    // Regla de oro post-bugfix 54c7fa4: verificar la secuencia real, no solo
    // la funcion aislada. Un catalogo previo lejos del objetivo no debe
    // llegar al objetivo en un solo turno.
    const prevFormal = crearSegmento({ share: 60, protectionCoverage: 55, productivity: 55 });
    const prevInformal = crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 40, protectionCoverage: 12, productivity: 35 });
    const state = crearEstadoBase({
      ministries: [crearMinisterioTrabajo({ subDecisions: { inversionCapacitacion: 100, regulacionLaboral: 0 } })],
      resourceStocks: [{ id: "rs-teachers", resourceType: "teachers", quantity: 1_000_000 }],
      laborSegments: [prevFormal, prevInformal],
    });
    const result = updateLaborSegments(state);
    const formal = result.find((s) => s.segment === "FORMAL")!;
    // El objetivo con estos parametros es LABOR_FORMAL_SHARE_MAX (90) — el
    // catalogo debe moverse HACIA 90 sin llegar de golpe.
    expect(formal.share).toBeGreaterThan(prevFormal.share);
    expect(formal.share).toBeLessThan(90);
  });
});

describe("calculateUnemploymentWithLaborSegments", () => {
  it("mas share INFORMAL baja el desempleo medido (absorcion)", () => {
    const stateBajaInformalidad = crearEstadoBase({
      laborSegments: [crearSegmento({ share: 90 }), crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 10 })],
    });
    const stateAltaInformalidad = crearEstadoBase({
      laborSegments: [crearSegmento({ share: 10 }), crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 90 })],
    });
    expect(calculateUnemploymentWithLaborSegments(stateAltaInformalidad)).toBeLessThan(
      calculateUnemploymentWithLaborSegments(stateBajaInformalidad),
    );
  });

  it("acepta un catalogo explicito (segments) sin leer state.laborSegments — uso de snapshot.ts", () => {
    const state = crearEstadoBase({ laborSegments: [] });
    const segments: LaborSegmentState[] = [
      crearSegmento({ share: 20 }),
      crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 80 }),
    ];
    const conCatalogoExplicito = calculateUnemploymentWithLaborSegments(state, segments);
    const sinCatalogo = calculateUnemploymentWithLaborSegments(state);
    expect(conCatalogoExplicito).not.toBe(sinCatalogo);
  });

  it("clampa a [2, 50]", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioTrabajo({ efficiency: 100, subDecisions: { inversionCapacitacion: 100, regulacionLaboral: 0 } })],
      laborSegments: [crearSegmento({ share: 10 }), crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 90 })],
    });
    expect(calculateUnemploymentWithLaborSegments(state)).toBeGreaterThanOrEqual(2);
  });
});

describe("Programas operativos de Trabajo", () => {
  it("applyFormalizationIncentiveProgram sube share FORMAL y baja INFORMAL en la misma magnitud", () => {
    const formal = crearSegmento({ share: 60 });
    const informal = crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 40 });
    const state = crearEstadoBase({ laborSegments: [formal, informal] });
    applyFormalizationIncentiveProgram(state);
    expect(formal.share).toBeGreaterThan(60);
    expect(informal.share).toBeLessThan(40);
    expect(formal.share + informal.share).toBeCloseTo(100, 5);
  });

  it("applyFormalizationIncentiveProgram no supera FORMALIZATION_INCENTIVE_SHARE_MAX", () => {
    const formal = crearSegmento({ share: 84.5 });
    const informal = crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 15.5 });
    const state = crearEstadoBase({ laborSegments: [formal, informal] });
    applyFormalizationIncentiveProgram(state);
    expect(formal.share).toBeLessThanOrEqual(85);
  });

  it("applyUnemploymentInsuranceProgram sube protectionCoverage FORMAL, no toca INFORMAL", () => {
    const formal = crearSegmento({ protectionCoverage: 50 });
    const informal = crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", protectionCoverage: 12 });
    const state = crearEstadoBase({ laborSegments: [formal, informal] });
    applyUnemploymentInsuranceProgram(state);
    expect(formal.protectionCoverage).toBeGreaterThan(50);
    expect(informal.protectionCoverage).toBe(12);
  });

  it("applyVocationalTrainingProgram sube productivity en AMBOS segmentos", () => {
    const formal = crearSegmento({ productivity: 50 });
    const informal = crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", productivity: 30 });
    const state = crearEstadoBase({ laborSegments: [formal, informal] });
    applyVocationalTrainingProgram(state);
    expect(formal.productivity).toBeGreaterThan(50);
    expect(informal.productivity).toBeGreaterThan(30);
  });
});

describe("Crisis de Trabajo: LABOR_STRIKE_WAVE", () => {
  it("no dispara con proteccion FORMAL alta", () => {
    const state = crearEstadoBase({
      unemploymentRate: 20,
      laborSegments: [crearSegmento({ protectionCoverage: 80 })],
    });
    expect(detectLaborStrikeWave(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con desempleo bajo, aunque la proteccion sea baja", () => {
    const state = crearEstadoBase({
      unemploymentRate: 5,
      laborSegments: [crearSegmento({ protectionCoverage: 10 })],
    });
    expect(detectLaborStrikeWave(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con proteccion baja y desempleo alto (probabilistico)", () => {
    const base = crearEstadoBase({
      unemploymentRate: 25,
      laborSegments: [crearSegmento({ protectionCoverage: 5 })],
    });
    let disparo = false;
    for (let i = 0; i < 150 && !disparo; i++) {
      if (detectLaborStrikeWave(base, createRNG(`strike-${i}`)).length > 0) disparo = true;
    }
    expect(disparo).toBe(true);
  });

  it("applyLaborStrikeWaveEffects penaliza productivity FORMAL y resuelve tras la duracion", () => {
    const formal = crearSegmento({ productivity: 50 });
    const state = crearEstadoBase({
      laborSegments: [formal],
      events: [{
        id: "labor-strike-wave-2024-1",
        type: "LABOR_STRIKE_WAVE",
        severity: 70,
        year: 2024,
        month: 1,
        description: "test",
        effectsApplied: { productivityPenalty: 10, durationMonths: 2, remainingMonths: 2 },
        resolvedAt: null,
      }],
    });

    applyLaborStrikeWaveEffects(state);
    expect(formal.productivity).toBe(40);
    expect(state.events[0].resolvedAt).toBeNull();

    applyLaborStrikeWaveEffects(state);
    expect(formal.productivity).toBe(30);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("Crisis de Trabajo: INFORMALITY_SURGE", () => {
  it("no dispara con share INFORMAL bajo el umbral", () => {
    const state = crearEstadoBase({
      laborSegments: [crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 30 })],
    });
    expect(detectInformalitySurge(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con share INFORMAL sobre el umbral (probabilistico), y descuenta tesoro", () => {
    const treasuryInicial = 1_000_000_000;
    let disparo = false;
    for (let i = 0; i < 150 && !disparo; i++) {
      const state = crearEstadoBase({
        treasury: treasuryInicial,
        laborSegments: [crearSegmento({ id: "labor-segment-INFORMAL", segment: "INFORMAL", share: 85 })],
      });
      const eventos = detectInformalitySurge(state, createRNG(`surge-${i}`));
      if (eventos.length > 0) {
        disparo = true;
        expect(state.treasury).toBeLessThan(treasuryInicial);
      }
    }
    expect(disparo).toBe(true);
  });
});
