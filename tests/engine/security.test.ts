import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, SecurityCategoryState } from "@/lib/engine/types";
import {
  calculateCategoryIncidence,
  calculateCategoryClearance,
  updateSecurityCategories,
  calculateAggregateCrimeRate,
  calculatePrisonCapacityProduction,
  applyDrugPolicyRegimePressure,
  applyCommunityPolicingProgram,
  applyAntiTraffickingTaskforceProgram,
  applyPrisonReformProgram,
  detectOrganizedCrimeEscalation,
  applyOrganizedCrimeEscalationEffects,
  detectPrisonRiot,
} from "@/lib/engine/security";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";

function crearMinisterioSeguridad(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-sec",
    key: "SECURITY",
    budgetPercent: 12,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { patrullajeUrbano: 50, politicaDrogas: 50, inversionCarceles: 50 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearCategorias(overrides?: Partial<Record<SecurityCategoryState["category"], Partial<SecurityCategoryState>>>): SecurityCategoryState[] {
  const base: Record<SecurityCategoryState["category"], SecurityCategoryState> = {
    VIOLENT: { id: "sc1", category: "VIOLENT", incidenceRate: 30, clearanceRate: 40 },
    PROPERTY: { id: "sc2", category: "PROPERTY", incidenceRate: 32, clearanceRate: 35 },
    DRUG_TRAFFICKING: { id: "sc3", category: "DRUG_TRAFFICKING", incidenceRate: 25, clearanceRate: 30 },
  };
  for (const [category, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[category as SecurityCategoryState["category"]], patch);
  }
  return Object.values(base);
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
    ministries: [crearMinisterioSeguridad()],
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
    securityCategories: crearCategorias(),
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

describe("calculateCategoryIncidence", () => {
  it("mas patrullaje urbano baja incidencia de VIOLENT y PROPERTY", () => {
    const stateBajo = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { patrullajeUrbano: 10 } })] });
    const stateAlto = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { patrullajeUrbano: 90 } })] });
    expect(calculateCategoryIncidence(stateAlto, "VIOLENT")).toBeLessThan(calculateCategoryIncidence(stateBajo, "VIOLENT"));
    expect(calculateCategoryIncidence(stateAlto, "PROPERTY")).toBeLessThan(calculateCategoryIncidence(stateBajo, "PROPERTY"));
  });

  it("postura represiva de politicaDrogas baja incidencia de DRUG_TRAFFICKING", () => {
    const represiva = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { politicaDrogas: 10 } })] });
    const preventiva = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { politicaDrogas: 90 } })] });
    expect(calculateCategoryIncidence(represiva, "DRUG_TRAFFICKING")).toBeLessThan(
      calculateCategoryIncidence(preventiva, "DRUG_TRAFFICKING"),
    );
  });

  it("mas pobreza/desempleo (via eficiencia de Economia/Desarrollo Social) sube incidencia de PROPERTY", () => {
    // calculatePoverty/calculateUnemployment derivan de la eficiencia
    // ministerial real (getMinistryImpact), no de state.povertyRate crudo.
    const ministeriosBajos = [
      crearMinisterioSeguridad(),
      { ...crearMinisterioSeguridad(), id: "min-econ", key: "ECONOMY", efficiency: 90 },
      { ...crearMinisterioSeguridad(), id: "min-ds", key: "SOCIAL_DEVELOPMENT", efficiency: 90 },
    ];
    const ministeriosAltos = [
      crearMinisterioSeguridad(),
      { ...crearMinisterioSeguridad(), id: "min-econ", key: "ECONOMY", efficiency: 10 },
      { ...crearMinisterioSeguridad(), id: "min-ds", key: "SOCIAL_DEVELOPMENT", efficiency: 10 },
    ];
    const stateBajo = crearEstadoBase({ ministries: ministeriosBajos });
    const stateAlto = crearEstadoBase({ ministries: ministeriosAltos });
    expect(calculateCategoryIncidence(stateAlto, "PROPERTY")).toBeGreaterThan(calculateCategoryIncidence(stateBajo, "PROPERTY"));
  });

  it("mas clearanceRate del mes anterior reduce la incidencia (deterrencia)", () => {
    const stateBajo = crearEstadoBase({ securityCategories: crearCategorias({ VIOLENT: { clearanceRate: 5 } }) });
    const stateAlto = crearEstadoBase({ securityCategories: crearCategorias({ VIOLENT: { clearanceRate: 90 } }) });
    expect(calculateCategoryIncidence(stateAlto, "VIOLENT")).toBeLessThan(calculateCategoryIncidence(stateBajo, "VIOLENT"));
  });

  it("una penalidad (crisis activa) reduce aun mas la incidencia calculada (clampada a piso 0)", () => {
    const state = crearEstadoBase();
    expect(calculateCategoryIncidence(state, "VIOLENT", 1000)).toBe(0);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ povertyRate: 100, unemploymentRate: 100, ministries: [crearMinisterioSeguridad({ subDecisions: { patrullajeUrbano: 0 } })] });
    expect(calculateCategoryIncidence(state, "PROPERTY")).toBeLessThanOrEqual(100);
  });
});

describe("calculateCategoryClearance", () => {
  it("mas inversion en carceles sube clearanceRate", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { inversionCarceles: 5 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { inversionCarceles: 95 } })] });
    expect(calculateCategoryClearance(stateAlta)).toBeGreaterThan(calculateCategoryClearance(stateBaja));
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ efficiency: 100, subDecisions: { inversionCarceles: 100 } })] });
    expect(calculateCategoryClearance(state)).toBeLessThanOrEqual(100);
  });
});

describe("updateSecurityCategories", () => {
  it("devuelve las 3 categorias siempre, incluso sin catalogo previo", () => {
    const state = crearEstadoBase({ securityCategories: [] });
    const categories = updateSecurityCategories(state);
    expect(categories).toHaveLength(3);
    expect(categories.map((c) => c.category).sort()).toEqual(["DRUG_TRAFFICKING", "PROPERTY", "VIOLENT"]);
  });

  it("preserva el id existente de cada categoria", () => {
    const state = crearEstadoBase();
    const categories = updateSecurityCategories(state);
    expect(categories.find((c) => c.category === "VIOLENT")?.id).toBe("sc1");
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalIncidence = state.securityCategories[0].incidenceRate;
    updateSecurityCategories(state);
    expect(state.securityCategories[0].incidenceRate).toBe(originalIncidence);
  });

  // Regresion: mismo bug que Educacion/Economia (ver EDUCATION_CATALOG_DRIFT_RATE
  // en balance.ts) — incidenceRate/clearanceRate deben CONVERGER hacia el
  // objetivo de formula, no saltar de golpe, o el bono de un programa
  // aplicado en PASO 4c se borraria en el mismo turno al llegar a PASO 8.
  it("un bono de programa aplicado antes de updateSecurityCategories persiste (no lo borra el recalculo)", () => {
    const sinPrograma = crearEstadoBase();
    const resultadoSinPrograma = updateSecurityCategories(sinPrograma);
    const violentSinPrograma = resultadoSinPrograma.find((c) => c.category === "VIOLENT")!.incidenceRate;

    const conPrograma = crearEstadoBase();
    applyCommunityPolicingProgram(conPrograma); // simula PASO 4c
    const resultadoConPrograma = updateSecurityCategories(conPrograma); // simula PASO 8
    const violentConPrograma = resultadoConPrograma.find((c) => c.category === "VIOLENT")!.incidenceRate;

    expect(violentConPrograma).toBeLessThan(violentSinPrograma);
  });
});

describe("calculateAggregateCrimeRate", () => {
  it("promedia las 3 categorias por igual", () => {
    const categories = crearCategorias({
      VIOLENT: { incidenceRate: 30 },
      PROPERTY: { incidenceRate: 30 },
      DRUG_TRAFFICKING: { incidenceRate: 30 },
    });
    expect(calculateAggregateCrimeRate(categories)).toBeCloseTo(30, 5);
  });

  it("sin categorias devuelve 0", () => {
    expect(calculateAggregateCrimeRate([])).toBe(0);
  });
});

describe("calculatePrisonCapacityProduction", () => {
  it("mas inversion en carceles produce mas prison_capacity", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { inversionCarceles: 10 } })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { inversionCarceles: 90 } })] });
    expect(calculatePrisonCapacityProduction(stateAlta)).toBeGreaterThan(calculatePrisonCapacityProduction(stateBaja));
  });

  it("sin ministerio de Seguridad, produccion es 0", () => {
    expect(calculatePrisonCapacityProduction(crearEstadoBase({ ministries: [] }))).toBe(0);
  });
});

describe("applyDrugPolicyRegimePressure", () => {
  it("postura muy represiva baja civilLiberties", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { politicaDrogas: 10 } })] });
    const before = state.regimeMetrics.civilLiberties;
    applyDrugPolicyRegimePressure(state);
    expect(state.regimeMetrics.civilLiberties).toBeLessThan(before);
  });

  it("postura muy preventiva sube civilLiberties", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { politicaDrogas: 90 } })] });
    const before = state.regimeMetrics.civilLiberties;
    applyDrugPolicyRegimePressure(state);
    expect(state.regimeMetrics.civilLiberties).toBeGreaterThan(before);
  });

  it("postura neutral no cambia civilLiberties", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { politicaDrogas: 50 } })] });
    const before = state.regimeMetrics.civilLiberties;
    applyDrugPolicyRegimePressure(state);
    expect(state.regimeMetrics.civilLiberties).toBe(before);
  });

  it("nunca excede [0, 100]", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioSeguridad({ subDecisions: { politicaDrogas: 90 } })],
      regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 99.8, transparency: 50, militarySubordination: 60 },
    });
    applyDrugPolicyRegimePressure(state);
    expect(state.regimeMetrics.civilLiberties).toBeLessThanOrEqual(100);
  });
});

describe("programas operativos de Seguridad", () => {
  it("applyCommunityPolicingProgram baja incidencia de VIOLENT y PROPERTY hacia un minimo", () => {
    const state = crearEstadoBase();
    const beforeViolent = state.securityCategories.find((c) => c.category === "VIOLENT")!.incidenceRate;
    const beforeProperty = state.securityCategories.find((c) => c.category === "PROPERTY")!.incidenceRate;
    applyCommunityPolicingProgram(state);
    expect(state.securityCategories.find((c) => c.category === "VIOLENT")!.incidenceRate).toBeLessThan(beforeViolent);
    expect(state.securityCategories.find((c) => c.category === "PROPERTY")!.incidenceRate).toBeLessThan(beforeProperty);
  });

  it("applyAntiTraffickingTaskforceProgram baja incidencia de DRUG_TRAFFICKING hacia un minimo", () => {
    const state = crearEstadoBase();
    const before = state.securityCategories.find((c) => c.category === "DRUG_TRAFFICKING")!.incidenceRate;
    applyAntiTraffickingTaskforceProgram(state);
    const after = state.securityCategories.find((c) => c.category === "DRUG_TRAFFICKING")!.incidenceRate;
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThanOrEqual(BALANCE.ANTI_TRAFFICKING_INCIDENCE_MIN);
  });

  it("applyPrisonReformProgram sube clearanceRate en las 3 categorias hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.securityCategories.map((c) => c.clearanceRate);
    applyPrisonReformProgram(state);
    const after = state.securityCategories.map((c) => c.clearanceRate);
    for (let i = 0; i < before.length; i++) expect(after[i]).toBeGreaterThan(before[i]);
  });

  it("los programas no exceden sus limites tras aplicarse repetidamente", () => {
    const state = crearEstadoBase();
    for (let i = 0; i < 50; i++) applyAntiTraffickingTaskforceProgram(state);
    expect(state.securityCategories.find((c) => c.category === "DRUG_TRAFFICKING")!.incidenceRate).toBeGreaterThanOrEqual(
      BALANCE.ANTI_TRAFFICKING_INCIDENCE_MIN,
    );
  });
});

describe("detectOrganizedCrimeEscalation / applyOrganizedCrimeEscalationEffects", () => {
  it("no dispara con incidencia baja", () => {
    const state = crearEstadoBase({ securityCategories: crearCategorias({ VIOLENT: { incidenceRate: 10 }, DRUG_TRAFFICKING: { incidenceRate: 10 } }) });
    expect(detectOrganizedCrimeEscalation(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con trafico y violencia altos (prob favorable)", () => {
    const state = crearEstadoBase({ securityCategories: crearCategorias({ VIOLENT: { incidenceRate: 70 }, DRUG_TRAFFICKING: { incidenceRate: 70 } }) });
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      if (detectOrganizedCrimeEscalation(state, createRNG(`crime-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("applyOrganizedCrimeEscalationEffects decrementa remainingMonths y resuelve al llegar a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "crime-1", type: "ORGANIZED_CRIME_ESCALATION", severity: 60, year: state.currentYear, month: state.currentMonth,
      description: "escalada", effectsApplied: { violentPenalty: 15, durationMonths: 1, remainingMonths: 1 }, resolvedAt: null,
    });
    applyOrganizedCrimeEscalationEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("detectPrisonRiot", () => {
  it("no dispara con inversion alta en carceles", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioSeguridad({ subDecisions: { inversionCarceles: 90 } })] });
    expect(detectPrisonRiot(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con stock de prison_capacity alto, aunque la inversion sea baja", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioSeguridad({ subDecisions: { inversionCarceles: 10 } })],
      resourceStocks: [{ id: "rs1", resourceType: "prison_capacity", quantity: 100 }],
    });
    expect(detectPrisonRiot(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con inversion baja y stock bajo (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioSeguridad({ subDecisions: { inversionCarceles: 5 } })],
        resourceStocks: [{ id: "rs1", resourceType: "prison_capacity", quantity: 1 }],
      });
      if (detectPrisonRiot(state, createRNG(`riot-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, penaliza civilLiberties de inmediato", () => {
    let ev = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioSeguridad({ subDecisions: { inversionCarceles: 5 } })],
        resourceStocks: [{ id: "rs1", resourceType: "prison_capacity", quantity: 1 }],
      });
      const before = state.regimeMetrics.civilLiberties;
      const result = detectPrisonRiot(state, createRNG(`riot2-${i}`));
      if (result.length > 0) {
        expect(state.regimeMetrics.civilLiberties).toBeLessThan(before);
        ev = result[0];
      }
    }
    expect(ev).not.toBeNull();
  });
});
