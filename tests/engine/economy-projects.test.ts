import { describe, it, expect } from "vitest";
import type { GameState, LongRunningDecisionState, MinistryState } from "@/lib/engine/types";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";
import { generateMinistries, initialMinistryBudgetTotal } from "@/lib/game-factory";
import { processTurn } from "@/lib/engine/turn";
import { calculateGDP } from "@/lib/engine/economy";
import { calculateFoodSecurity, calculateUnemployment } from "@/lib/engine/indicators";
import { evasionRate } from "@/lib/engine/fiscal";
import { exportCompetitiveness } from "@/lib/engine/foreign-trade";
import { cycleDamping, cycleGdpPct } from "@/lib/engine/business-cycle";
import { industryRatio } from "@/lib/engine/industry";
import { buildDecision, createNewDecisions } from "@/lib/engine/long-running-decisions";
import { scaleCost } from "@/lib/engine/cost-scale";
import {
  ECONOMY_PROJECT_TYPES, completedCount, projectCycleDamping, projectEvasionReduction, projectExportEffect, projectFactor,
  projectFoodSecurity, projectGdpPct, projectIndustrySupply, projectLimitReason, projectUnemployment, type EconomyProjectType,
} from "@/lib/engine/economy-projects";

function obra(type: EconomyProjectType, status: LongRunningDecisionState["status"] = "COMPLETED", i = 0): LongRunningDecisionState {
  return {
    id: `o-${type}-${status}-${i}`, type, name: type, monthsRemaining: status === "IN_PROGRESS" ? 5 : 0, totalMonths: 12, monthlyCost: 1, parameters: {},
    status, startedAt: "x", completedAt: null, cancelledAt: null, progressLog: [], effectOnCompletion: {},
  };
}

function estado(lrds: LongRunningDecisionState[] = [], extra: Partial<GameState> = {}): GameState {
  const ministries = generateMinistries(initialMinistryBudgetTotal(10_000_000, 9)).map((m, i) => ({
    id: `m${i}`, key: m.key, budgetPercent: m.budgetPercent, efficiency: 55, internalCorruption: 5, subDecisions: m.subDecisions,
    ministerOfficialId: null, producedResources: {}, consumedResources: {}, healthBudgetSplit: {},
  })) as unknown as MinistryState[];
  return {
    gameId: "g", countryName: "Prueba", currentYear: 1, currentMonth: 3, treasury: 5e11, population: 10_000_000, seed: "proyectos", gdp: 0,
    povertyRate: 25, unemploymentRate: 8, sickRate: 5, crimeRate: 15, foodSecurity: 60, educationLevel: 50, inflation: 3, lifeExpectancy: 68,
    ministries,
    officials: [{
      id: "o1", name: "F", role: "MINISTER", specialty: null, ministryId: null, partyId: null, loyalty: 50, ambition: 30,
      wealth: 1, ideology: { economic: 0, social: 0, authority: 0 }, corruption: 10, skill: 50, reputation: 50, status: "ACTIVE",
    }],
    parties: [], senators: [], activeLaws: [], judicialCases: [], organisms: [],
    socialClasses: [{ id: "s1", key: "MIDDLE", populationPercent: 100, averageIncome: 2000, approval: 50, demands: [], educationLevel: 60, healthAccess: 70 }],
    regimeMetrics: { powerConcentration: 30, pressFreedom: 80, judicialIndependence: 80, politicalPluralism: 80, civilLiberties: 80, transparency: 75, militarySubordination: 85 },
    media: [], events: [], longRunningDecisions: lrds, programs: [], resourceStocks: [], regions: [], diseases: [], diseasePrevalences: [],
    diseaseMortality: 0, consecutiveLowApprovalMonths: 0, healthEfficiencyStreak: 0, consecutiveSaturationMonths: {}, sanctionsMultiplier: 1,
    tradeGoods: [], tradeFlows: [], tradeBalance: 0, totalImports: 0, totalExports: 0, ...extra,
  } as unknown as GameState;
}

describe("proyectos de Economía: sin obras todo queda neutro", () => {
  it("sin obras completadas cada efecto es neutro", () => {
    const s = estado();
    expect(projectGdpPct(s)).toBe(0);
    expect(projectUnemployment(s)).toBeCloseTo(0, 12);
    expect(projectEvasionReduction(s)).toBe(0);
    expect(projectExportEffect(s)).toBe(1);
    expect(projectFoodSecurity(s)).toBe(0);
    expect(projectIndustrySupply(s)).toBe(1);
    expect(projectCycleDamping(s)).toBe(0);
  });

  it("un estado sin la lista de obras (partida vieja) también es neutro", () => {
    const s = estado();
    delete (s as Partial<GameState>).longRunningDecisions;
    expect(projectGdpPct(s)).toBe(0);
    expect(projectExportEffect(s)).toBe(1);
    expect(calculateGDP(s)).toBe(calculateGDP(estado()));
  });

  it("las obras en curso o canceladas no dan efecto", () => {
    for (const status of ["IN_PROGRESS", "CANCELLED"] as const) {
      const s = estado(ECONOMY_PROJECT_TYPES.map((t) => obra(t, status)));
      expect(projectGdpPct(s)).toBe(0);
      expect(projectExportEffect(s)).toBe(1);
      expect(projectCycleDamping(s)).toBe(0);
      expect(calculateGDP(s)).toBe(calculateGDP(estado()));
    }
  });
});

describe("proyectos de Economía: rendimientos decrecientes", () => {
  it("el factor suma PROJECT_DECAY^i y se acota al máximo del tipo", () => {
    expect(projectFactor(estado([obra("INDUSTRIAL_PARK")]), "INDUSTRIAL_PARK")).toBe(1);
    expect(projectFactor(estado([obra("INDUSTRIAL_PARK", "COMPLETED", 0), obra("INDUSTRIAL_PARK", "COMPLETED", 1)]), "INDUSTRIAL_PARK")).toBeCloseTo(1 + BALANCE.PROJECT_DECAY, 12);
    const cuatro = estado([0, 1, 2, 3].map((i) => obra("INDUSTRIAL_PARK", "COMPLETED", i)));
    expect(projectFactor(cuatro, "INDUSTRIAL_PARK")).toBeCloseTo(1 + BALANCE.PROJECT_DECAY + BALANCE.PROJECT_DECAY ** 2, 12);
    expect(projectFactor(estado([obra("TAX_REFORM", "COMPLETED", 0), obra("TAX_REFORM", "COMPLETED", 1)]), "TAX_REFORM")).toBe(1);
    expect(completedCount(estado([obra("TAX_REFORM")]), "TAX_REFORM")).toBe(1);
  });
});

describe("proyectos de Economía: efectos en el motor", () => {
  it("el parque industrial sube PIB y oferta industrial y baja el desempleo", () => {
    const base = estado();
    const con = estado([obra("INDUSTRIAL_PARK")]);
    expect(calculateGDP(con)).toBeGreaterThan(calculateGDP(base));
    expect(calculateUnemployment(con)).toBeLessThan(calculateUnemployment(base));
    expect(projectIndustrySupply(con)).toBeGreaterThan(1);
    expect(industryRatio(con.ministries, projectIndustrySupply(con))).toBeGreaterThan(industryRatio(base.ministries));
  });

  it("el puerto y la pesca suben la competitividad exportadora; el puerto mueve también el PIB", () => {
    const base = estado();
    expect(exportCompetitiveness(estado([obra("LOGISTICS_PORT")]))).toBeGreaterThan(exportCompetitiveness(base));
    expect(exportCompetitiveness(estado([obra("INDUSTRIAL_FISHING")]))).toBeGreaterThan(exportCompetitiveness(base));
    expect(calculateGDP(estado([obra("LOGISTICS_PORT")]))).toBeGreaterThan(calculateGDP(base));
  });

  it("la pesca industrial sube la seguridad alimentaria (acotada a 100)", () => {
    const base = estado();
    expect(calculateFoodSecurity(estado([obra("INDUSTRIAL_FISHING")]))).toBeCloseTo(calculateFoodSecurity(base) + BALANCE.ECONOMY_PROJECTS.INDUSTRIAL_FISHING.effects.foodSecurity!, 10);
    expect(calculateFoodSecurity(estado([obra("INDUSTRIAL_FISHING")]))).toBeLessThanOrEqual(100);
  });

  it("la reforma tributaria baja la evasión", () => {
    const s = estado([obra("TAX_REFORM")]);
    const sin = evasionRate(s.officials, s.organisms);
    expect(evasionRate(s.officials, s.organisms, projectEvasionReduction(s))).toBeCloseTo(sin - BALANCE.ECONOMY_PROJECTS.TAX_REFORM.effects.evasionReduction!, 12);
  });

  it("el fondo de estabilización amortigua la recesión, con tope total", () => {
    const recesion = { phase: "DEPRESION", monthsInPhase: 2, phaseLength: 6, index: -1 } as const;
    const sin = estado([], { businessCycle: { ...recesion } });
    const con = estado([obra("STABILIZATION_FUND")], { businessCycle: { ...recesion } });
    expect(cycleDamping(con)).toBeGreaterThan(cycleDamping(sin));
    expect(cycleGdpPct(con)).toBeGreaterThan(cycleGdpPct(sin));
    // con la política al máximo, el total no pasa de CYCLE_FUND_MAX_TOTAL
    const tope = estado([obra("STABILIZATION_FUND")], {
      businessCycle: { ...recesion },
      organisms: [{ id: "o", type: "CENTRAL_BANK", name: "BC", monthlyBudget: 1, staff: 10, effectiveness: 100, autonomyLevel: 100, headOfficialId: null }] as never,
    });
    tope.ministries.find((m) => m.key === "ECONOMY")!.subDecisions = { ...tope.ministries.find((m) => m.key === "ECONOMY")!.subDecisions, tasaInteres: 1 };
    expect(cycleDamping(tope)).toBeLessThanOrEqual(BALANCE.CYCLE_FUND_MAX_TOTAL);
    expect(cycleDamping(tope)).toBeGreaterThan(BALANCE.CYCLE_MAX_DAMPING);
  });
});

describe("proyectos de Economía: iniciar obras", () => {
  it("el costo y la duración los fija el motor y escalan con la población", () => {
    for (const type of ECONOMY_PROJECT_TYPES) {
      const def = BALANCE.ECONOMY_PROJECTS[type];
      const built = buildDecision(estado(), { type, parameters: { monthlyCost: 1, totalMonths: 1 } });
      expect(built.ok).toBe(true);
      if (built.ok) {
        expect(built.decision.monthlyCost).toBe(def.monthlyCost);
        expect(built.decision.totalMonths).toBe(def.months);
        expect(built.decision.name).toBe(def.name);
      }
    }
    const grande = buildDecision(estado([], { population: 40_000_000 }), { type: "INDUSTRIAL_PARK" });
    expect(grande.ok && grande.decision.monthlyCost).toBe(scaleCost(BALANCE.ECONOMY_PROJECTS.INDUSTRIAL_PARK.monthlyCost, 40_000_000));
  });

  it("las obras únicas se rechazan si ya están construidas o en curso; las repetibles llegan a 3", () => {
    expect(projectLimitReason(estado(), "TAX_REFORM")).toBeNull();
    expect(projectLimitReason(estado([obra("TAX_REFORM", "IN_PROGRESS")]), "TAX_REFORM")).toMatch(/ya está construido o en curso/);
    expect(projectLimitReason(estado([obra("TAX_REFORM")]), "TAX_REFORM")).toMatch(/ya está construido o en curso/);
    expect(projectLimitReason(estado([obra("TAX_REFORM", "CANCELLED")]), "TAX_REFORM")).toBeNull();
    const dos = [obra("INDUSTRIAL_PARK", "COMPLETED", 0), obra("INDUSTRIAL_PARK", "IN_PROGRESS", 1)];
    expect(projectLimitReason(estado(dos), "INDUSTRIAL_PARK")).toBeNull();
    expect(projectLimitReason(estado([...dos, obra("INDUSTRIAL_PARK", "IN_PROGRESS", 2)]), "INDUSTRIAL_PARK")).toMatch(/máximo de 3/);
  });

  it("en un mismo lote no se duplica una obra única, pero sí se aceptan varias repetibles hasta el tope", () => {
    const s = estado();
    const unico = createNewDecisions(s, { newLongRunningDecisions: [{ type: "TAX_REFORM" }, { type: "TAX_REFORM" }] } as never);
    expect(unico.decisions).toHaveLength(1);
    expect(unico.rejections).toHaveLength(1);
    const cuatro = createNewDecisions(s, { newLongRunningDecisions: Array.from({ length: 4 }, () => ({ type: "INDUSTRIAL_PARK" })) } as never);
    expect(cuatro.decisions).toHaveLength(3);
    expect(cuatro.rejections).toHaveLength(1);
    expect(new Set(cuatro.decisions.map((d) => d.id)).size).toBe(3);
  });

  it("un tipo desconocido se rechaza", () => {
    expect(buildDecision(estado(), { type: "NO_EXISTE" as never }).ok).toBe(false);
  });
});

describe("proyectos de Economía: en el turno", () => {
  it("la obra descuenta su costo cada mes, se completa en la fecha prevista y desde entonces da su efecto", () => {
    let s = estado();
    const costo = scaleCost(BALANCE.ECONOMY_PROJECTS.TAX_REFORM.monthlyCost, s.population);
    let out = processTurn(s, { newLongRunningDecisions: [{ type: "TAX_REFORM" }] }, createRNG("p-1"));
    s = out.newState;
    let obraNueva = s.longRunningDecisions.find((d) => d.type === "TAX_REFORM")!;
    expect(obraNueva.status).toBe("IN_PROGRESS");
    expect(obraNueva.monthsRemaining).toBe(BALANCE.ECONOMY_PROJECTS.TAX_REFORM.months);
    expect(obraNueva.monthlyCost).toBe(costo);
    const meses = BALANCE.ECONOMY_PROJECTS.TAX_REFORM.months;
    for (let m = 1; m <= meses; m++) {
      out = processTurn(s, {}, createRNG(`p-${m + 1}`));
      s = out.newState;
    }
    obraNueva = s.longRunningDecisions.find((d) => d.type === "TAX_REFORM")!;
    expect(obraNueva.status).toBe("COMPLETED");
    expect(projectEvasionReduction(s)).toBeGreaterThan(0);
    expect(out.notifications.some((n) => n.title === "Decisión completada")).toBe(true);
  });

  it("un cliente no puede abaratar la obra mandando otro costo", () => {
    const s = estado();
    const a = processTurn(s, { newLongRunningDecisions: [{ type: "INDUSTRIAL_FISHING", parameters: { monthlyCost: 1, totalMonths: 1 } }] }, createRNG("p"));
    const o = a.newState.longRunningDecisions.find((d) => d.type === "INDUSTRIAL_FISHING")!;
    expect(o.monthlyCost).toBe(scaleCost(BALANCE.ECONOMY_PROJECTS.INDUSTRIAL_FISHING.monthlyCost, s.population));
    expect(o.totalMonths).toBe(BALANCE.ECONOMY_PROJECTS.INDUSTRIAL_FISHING.months);
  });

  it("la misma semilla con la lista vacía y sin ella da el mismo turno (la entrega no mueve el equilibrio)", () => {
    const con = processTurn(estado([]), {}, createRNG("eq"));
    const sin = estado();
    delete (sin as Partial<GameState>).longRunningDecisions;
    const b = processTurn(sin, {}, createRNG("eq"));
    expect(b.newState.gdp).toBe(con.newState.gdp);
    expect(b.newState.treasury).toBe(con.newState.treasury);
  });
});
