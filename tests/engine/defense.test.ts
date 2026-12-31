import { describe, it, expect } from "vitest";
import type { GameState, MinistryState, DefenseBranchState } from "@/lib/engine/types";
import {
  calculateBranchReadiness,
  calculateBranchLoyalty,
  updateDefenseBranches,
  calculateAggregateReadiness,
  calculateLoyaltyCoupRiskModifier,
  calculateSoldierProduction,
  calculateSoldierDemand,
  calculateInfrastructureCapacityProduction,
  applyMilitaryModernizationProgram,
  applyOfficerLoyaltyProgram,
  applyCivicActionProgram,
  detectGeneralDefection,
  applyGeneralDefectionEffects,
  detectEquipmentCrisis,
} from "@/lib/engine/defense";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";

function crearMinisterioDefensa(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-def",
    key: "DEFENSE",
    budgetPercent: 10,
    efficiency: 60,
    internalCorruption: 10,
    subDecisions: { tropasActivas: 50_000, gastoEquipamiento: 40, servicioMilitar: false },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearRamas(overrides?: Partial<Record<DefenseBranchState["branch"], Partial<DefenseBranchState>>>): DefenseBranchState[] {
  const base: Record<DefenseBranchState["branch"], DefenseBranchState> = {
    ARMY: { id: "db1", branch: "ARMY", readiness: 45, loyalty: 55 },
    NAVY: { id: "db2", branch: "NAVY", readiness: 40, loyalty: 55 },
    AIR_FORCE: { id: "db3", branch: "AIR_FORCE", readiness: 40, loyalty: 55 },
  };
  for (const [branch, patch] of Object.entries(overrides ?? {})) {
    Object.assign(base[branch as DefenseBranchState["branch"]], patch);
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
    ministries: [crearMinisterioDefensa()],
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
    defenseBranches: crearRamas(),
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

describe("calculateBranchReadiness", () => {
  it("mas gasto en equipamiento sube readiness de NAVY/AIR_FORCE mas que ARMY", () => {
    const stateBajo = crearEstadoBase({ ministries: [crearMinisterioDefensa({ subDecisions: { gastoEquipamiento: 5 } })] });
    const stateAlto = crearEstadoBase({ ministries: [crearMinisterioDefensa({ subDecisions: { gastoEquipamiento: 95 } })] });

    const deltaArmy = calculateBranchReadiness(stateAlto, "ARMY") - calculateBranchReadiness(stateBajo, "ARMY");
    const deltaNavy = calculateBranchReadiness(stateAlto, "NAVY") - calculateBranchReadiness(stateBajo, "NAVY");
    expect(deltaNavy).toBeGreaterThan(deltaArmy);
  });

  it("una penalidad (crisis activa) reduce la readiness calculada", () => {
    const state = crearEstadoBase();
    expect(calculateBranchReadiness(state, "ARMY", 1000)).toBe(0);
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioDefensa({ efficiency: 100, subDecisions: { gastoEquipamiento: 100 } })] });
    expect(calculateBranchReadiness(state, "NAVY")).toBeLessThanOrEqual(100);
  });
});

describe("calculateBranchLoyalty", () => {
  it("mas subordinacion militar del regimen sube loyalty", () => {
    const stateBaja = crearEstadoBase({ regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 10 } });
    const stateAlta = crearEstadoBase({ regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 95 } });
    expect(calculateBranchLoyalty(stateAlta)).toBeGreaterThan(calculateBranchLoyalty(stateBaja));
  });

  it("mas corrupcion del ministerio baja loyalty", () => {
    const stateBaja = crearEstadoBase({ ministries: [crearMinisterioDefensa({ internalCorruption: 5 })] });
    const stateAlta = crearEstadoBase({ ministries: [crearMinisterioDefensa({ internalCorruption: 90 })] });
    expect(calculateBranchLoyalty(stateAlta)).toBeLessThan(calculateBranchLoyalty(stateBaja));
  });

  it("clampa a [0, 100]", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioDefensa({ internalCorruption: 0 })],
      regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 100 },
    });
    expect(calculateBranchLoyalty(state)).toBeLessThanOrEqual(100);
  });
});

describe("updateDefenseBranches", () => {
  it("devuelve las 3 ramas siempre, incluso sin catalogo previo", () => {
    const state = crearEstadoBase({ defenseBranches: [] });
    const branches = updateDefenseBranches(state);
    expect(branches).toHaveLength(3);
    expect(branches.map((b) => b.branch).sort()).toEqual(["AIR_FORCE", "ARMY", "NAVY"]);
  });

  it("preserva el id existente de cada rama", () => {
    const state = crearEstadoBase();
    const branches = updateDefenseBranches(state);
    expect(branches.find((b) => b.branch === "ARMY")?.id).toBe("db1");
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalReadiness = state.defenseBranches[0].readiness;
    updateDefenseBranches(state);
    expect(state.defenseBranches[0].readiness).toBe(originalReadiness);
  });

  // Regresion: mismo bug que Educacion/Economia/Seguridad (ver
  // EDUCATION_CATALOG_DRIFT_RATE en balance.ts) — readiness/loyalty deben
  // CONVERGER hacia el objetivo de formula, no saltar de golpe.
  it("un bono de programa aplicado antes de updateDefenseBranches persiste (no lo borra el recalculo)", () => {
    const sinPrograma = crearEstadoBase();
    const resultadoSinPrograma = updateDefenseBranches(sinPrograma);
    const armySinPrograma = resultadoSinPrograma.find((b) => b.branch === "ARMY")!.readiness;

    const conPrograma = crearEstadoBase();
    applyMilitaryModernizationProgram(conPrograma); // simula PASO 4c
    const resultadoConPrograma = updateDefenseBranches(conPrograma); // simula PASO 8
    const armyConPrograma = resultadoConPrograma.find((b) => b.branch === "ARMY")!.readiness;

    expect(armyConPrograma).toBeGreaterThan(armySinPrograma);
  });
});

describe("calculateAggregateReadiness", () => {
  it("promedia las 3 ramas por igual", () => {
    expect(calculateAggregateReadiness(crearRamas({ ARMY: { readiness: 50 }, NAVY: { readiness: 50 }, AIR_FORCE: { readiness: 50 } }))).toBeCloseTo(50, 5);
  });

  it("sin ramas devuelve 0", () => {
    expect(calculateAggregateReadiness([])).toBe(0);
  });
});

describe("calculateLoyaltyCoupRiskModifier", () => {
  it("sin ramas devuelve 0 (compatibilidad con partidas previas a F3.4)", () => {
    expect(calculateLoyaltyCoupRiskModifier([])).toBe(0);
  });

  it("con todas las ramas leales, devuelve 0", () => {
    expect(calculateLoyaltyCoupRiskModifier(crearRamas({ ARMY: { loyalty: 80 }, NAVY: { loyalty: 80 }, AIR_FORCE: { loyalty: 80 } }))).toBe(0);
  });

  it("una sola rama desleal ya sube el riesgo, aunque las otras sean leales", () => {
    const modifier = calculateLoyaltyCoupRiskModifier(crearRamas({ ARMY: { loyalty: 5 }, NAVY: { loyalty: 90 }, AIR_FORCE: { loyalty: 90 } }));
    expect(modifier).toBeGreaterThan(0);
  });

  it("a menor lealtad de la rama mas desleal, mayor el modificador", () => {
    const modLeve = calculateLoyaltyCoupRiskModifier(crearRamas({ ARMY: { loyalty: 25 } }));
    const modGrave = calculateLoyaltyCoupRiskModifier(crearRamas({ ARMY: { loyalty: 2 } }));
    expect(modGrave).toBeGreaterThan(modLeve);
  });
});

describe("recursos: soldiers e infrastructure_capacity", () => {
  it("servicioMilitar obligatorio aumenta la produccion de soldiers", () => {
    const sinServicio = crearEstadoBase({ ministries: [crearMinisterioDefensa({ subDecisions: { servicioMilitar: false } })] });
    const conServicio = crearEstadoBase({ ministries: [crearMinisterioDefensa({ subDecisions: { servicioMilitar: true } })] });
    expect(calculateSoldierProduction(conServicio)).toBeGreaterThan(calculateSoldierProduction(sinServicio));
  });

  it("sin ministerio de Defensa, produccion de soldiers es 0", () => {
    expect(calculateSoldierProduction(crearEstadoBase({ ministries: [] }))).toBe(0);
  });

  it("la demanda de soldiers escala con tropasActivas", () => {
    const stateBajo = crearEstadoBase({ ministries: [crearMinisterioDefensa({ subDecisions: { tropasActivas: 10_000 } })] });
    const stateAlto = crearEstadoBase({ ministries: [crearMinisterioDefensa({ subDecisions: { tropasActivas: 100_000 } })] });
    expect(calculateSoldierDemand(stateAlto)).toBeGreaterThan(calculateSoldierDemand(stateBajo));
  });

  it("mas gasto en equipamiento produce mas infrastructure_capacity", () => {
    const stateBajo = crearEstadoBase({ ministries: [crearMinisterioDefensa({ subDecisions: { gastoEquipamiento: 5 } })] });
    const stateAlto = crearEstadoBase({ ministries: [crearMinisterioDefensa({ subDecisions: { gastoEquipamiento: 95 } })] });
    expect(calculateInfrastructureCapacityProduction(stateAlto)).toBeGreaterThan(calculateInfrastructureCapacityProduction(stateBajo));
  });
});

describe("programas operativos de Defensa", () => {
  it("applyMilitaryModernizationProgram sube readiness en las 3 ramas hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.defenseBranches.map((b) => b.readiness);
    applyMilitaryModernizationProgram(state);
    const after = state.defenseBranches.map((b) => b.readiness);
    for (let i = 0; i < before.length; i++) expect(after[i]).toBeGreaterThan(before[i]);
  });

  it("applyOfficerLoyaltyProgram sube loyalty en las 3 ramas hacia un maximo", () => {
    const state = crearEstadoBase();
    const before = state.defenseBranches.map((b) => b.loyalty);
    applyOfficerLoyaltyProgram(state);
    const after = state.defenseBranches.map((b) => b.loyalty);
    for (let i = 0; i < before.length; i++) expect(after[i]).toBeGreaterThan(before[i]);
  });

  it("applyCivicActionProgram sube el stock de infrastructure_capacity", () => {
    const state = crearEstadoBase({ resourceStocks: [{ id: "rs1", resourceType: "infrastructure_capacity", quantity: 10 }] });
    applyCivicActionProgram(state);
    expect(state.resourceStocks[0].quantity).toBe(10 + BALANCE.CIVIC_ACTION_PROGRAM_INFRASTRUCTURE_BONUS);
  });

  it("los programas no exceden sus limites tras aplicarse repetidamente", () => {
    const state = crearEstadoBase();
    for (let i = 0; i < 50; i++) applyMilitaryModernizationProgram(state);
    for (const b of state.defenseBranches) expect(b.readiness).toBeLessThanOrEqual(BALANCE.MILITARY_MODERNIZATION_READINESS_MAX);
  });
});

describe("detectGeneralDefection / applyGeneralDefectionEffects", () => {
  it("no dispara con subordinacion militar alta", () => {
    const state = crearEstadoBase({
      regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 90 },
      defenseBranches: crearRamas({ ARMY: { loyalty: 5 } }),
    });
    expect(detectGeneralDefection(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara si todas las ramas tienen loyalty alta, aunque la subordinacion sea baja", () => {
    const state = crearEstadoBase({
      regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 10 },
      defenseBranches: crearRamas({ ARMY: { loyalty: 80 }, NAVY: { loyalty: 80 }, AIR_FORCE: { loyalty: 80 } }),
    });
    expect(detectGeneralDefection(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con subordinacion baja y una rama desleal (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({
        regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 10 },
        defenseBranches: crearRamas({ ARMY: { loyalty: 5 } }),
      });
      if (detectGeneralDefection(state, createRNG(`defection-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, penaliza militarySubordination de inmediato", () => {
    let ev = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({
        regimeMetrics: { powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60, politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 10 },
        defenseBranches: crearRamas({ ARMY: { loyalty: 5 } }),
      });
      const before = state.regimeMetrics.militarySubordination;
      const result = detectGeneralDefection(state, createRNG(`defection2-${i}`));
      if (result.length > 0) {
        expect(state.regimeMetrics.militarySubordination).toBeLessThan(before);
        ev = result[0];
      }
    }
    expect(ev).not.toBeNull();
  });

  it("applyGeneralDefectionEffects decrementa remainingMonths y resuelve al llegar a 0", () => {
    const state = crearEstadoBase();
    state.events.push({
      id: "defection-1", type: "GENERAL_DEFECTION", severity: 60, year: state.currentYear, month: state.currentMonth,
      description: "defeccion", effectsApplied: { branch: "ARMY", readinessPenalty: 15, durationMonths: 1, remainingMonths: 1 }, resolvedAt: null,
    });
    applyGeneralDefectionEffects(state);
    expect(state.events[0].resolvedAt).not.toBeNull();
  });
});

describe("detectEquipmentCrisis", () => {
  it("no dispara con gasto en equipamiento alto", () => {
    const state = crearEstadoBase({ ministries: [crearMinisterioDefensa({ subDecisions: { gastoEquipamiento: 90 } })] });
    expect(detectEquipmentCrisis(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con readiness de NAVY alta, aunque el gasto sea bajo", () => {
    const state = crearEstadoBase({
      ministries: [crearMinisterioDefensa({ subDecisions: { gastoEquipamiento: 5 } })],
      defenseBranches: crearRamas({ NAVY: { readiness: 90 } }),
    });
    expect(detectEquipmentCrisis(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con gasto bajo y readiness de NAVY baja (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioDefensa({ subDecisions: { gastoEquipamiento: 5 } })],
        defenseBranches: crearRamas({ NAVY: { readiness: 5 } }),
      });
      if (detectEquipmentCrisis(state, createRNG(`equip-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, descuenta tesoreria y penaliza readiness de NAVY de inmediato", () => {
    let ev = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioDefensa({ subDecisions: { gastoEquipamiento: 5 } })],
        defenseBranches: crearRamas({ NAVY: { readiness: 5 } }),
        treasury: 1_000_000_000,
      });
      const result = detectEquipmentCrisis(state, createRNG(`equip2-${i}`));
      if (result.length > 0) {
        expect(state.treasury).toBeLessThan(1_000_000_000);
        expect(state.defenseBranches.find((b) => b.branch === "NAVY")!.readiness).toBeLessThan(5);
        ev = result[0];
      }
    }
    expect(ev).not.toBeNull();
  });

  it("nunca deja la tesoreria negativa", () => {
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({
        ministries: [crearMinisterioDefensa({ subDecisions: { gastoEquipamiento: 5 } })],
        defenseBranches: crearRamas({ NAVY: { readiness: 5 } }),
        treasury: 1,
      });
      detectEquipmentCrisis(state, createRNG(`equip3-${i}`));
      expect(state.treasury).toBeGreaterThanOrEqual(0);
    }
  });
});
