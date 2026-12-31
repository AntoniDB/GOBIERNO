import { describe, it, expect } from "vitest";
import type { GameState, MinistryState } from "@/lib/engine/types";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";
import { generateMinistries, initialMinistryBudgetTotal } from "@/lib/game-factory";
import { processTurn } from "@/lib/engine/turn";
import { calculateGDP } from "@/lib/engine/economy";
import { calculateUnemployment } from "@/lib/engine/indicators";
import {
  fdiClimate, fdiDelta, fdiGdpPct, fdiIndexOf, fdiTarget, fdiUnemployment, incentiveCost, monthlyRemittances, nextFdi,
} from "@/lib/engine/foreign-investment";

function estado(economia: Record<string, number | boolean> = {}, extra: Partial<GameState> = {}, corrupcion = 15): GameState {
  const ministries = generateMinistries(initialMinistryBudgetTotal(10_000_000, 9)).map((m, i) => ({
    id: `m${i}`, key: m.key, budgetPercent: m.budgetPercent, efficiency: 55, internalCorruption: 5,
    subDecisions: { ...m.subDecisions, ...(m.key === "ECONOMY" ? economia : {}) }, ministerOfficialId: null,
    producedResources: {}, consumedResources: {}, healthBudgetSplit: {},
  })) as unknown as MinistryState[];
  return {
    gameId: "g", countryName: "Prueba", currentYear: 1, currentMonth: 3, treasury: 5e11, population: 10_000_000, seed: "inversion", gdp: 0,
    povertyRate: 25, unemploymentRate: 8, sickRate: 5, crimeRate: 15, foodSecurity: 60, educationLevel: 50, inflation: 3, lifeExpectancy: 68,
    ministries, creditScore: BALANCE.FDI_RATING_REF,
    officials: [{
      id: "o1", name: "F", role: "MINISTER", specialty: null, ministryId: null, partyId: null, loyalty: 50, ambition: 30,
      wealth: 1, ideology: { economic: 0, social: 0, authority: 0 }, corruption: corrupcion, skill: 50, reputation: 50, status: "ACTIVE",
    }],
    parties: [], senators: [], activeLaws: [], judicialCases: [], organisms: [],
    socialClasses: [{ id: "s1", key: "MIDDLE", populationPercent: 100, averageIncome: 2000, approval: 50, demands: [], educationLevel: 60, healthAccess: 70 }],
    regimeMetrics: { powerConcentration: 30, pressFreedom: 80, judicialIndependence: 80, politicalPluralism: 80, civilLiberties: 80, transparency: 75, militarySubordination: 85 },
    media: [], events: [], longRunningDecisions: [], programs: [], resourceStocks: [], regions: [], diseases: [], diseasePrevalences: [],
    diseaseMortality: 0, consecutiveLowApprovalMonths: 0, healthEfficiencyStreak: 0, consecutiveSaturationMonths: {}, sanctionsMultiplier: 1,
    tradeGoods: [], tradeFlows: [], tradeBalance: 0, totalImports: 0, totalExports: 0, ...extra,
  } as unknown as GameState;
}

describe("inversión extranjera: estado inicial neutro", () => {
  it("sin dato el índice es 100 y no hay efectos ni remesas", () => {
    const s = estado();
    expect(fdiIndexOf(s)).toBe(100);
    expect(fdiDelta(s)).toBe(0);
    expect(fdiGdpPct(s)).toBe(0);
    expect(fdiUnemployment(s)).toBeCloseTo(0, 12);
    expect(monthlyRemittances(s, 1e10)).toBe(0);
    expect(calculateGDP(s)).toBe(calculateGDP(estado({}, { foreignInvestment: 100 })));
  });

  it("un valor inválido se trata como 100 y se acota al rango", () => {
    expect(fdiIndexOf({ foreignInvestment: Number.NaN })).toBe(100);
    expect(fdiIndexOf({ foreignInvestment: -5 })).toBe(100);
    expect(fdiIndexOf({ foreignInvestment: 9999 })).toBe(BALANCE.FDI_MAX);
  });

  it("incentivos 0 (inicial) no cuestan; con incentivos cuestan proporcional al PIB mensual", () => {
    expect(incentiveCost(estado().ministries, 1e10)).toBe(0);
    expect(incentiveCost(estado({ incentivosInversion: 100 }).ministries, 1e10)).toBeCloseTo(BALANCE.FDI_INCENTIVE_COST * 1e10, 4);
  });
});

describe("inversión extranjera: clima y dinámica", () => {
  it("con la referencia neutra el clima vale 1 y el objetivo 100", () => {
    const s = estado({}, { creditScore: BALANCE.FDI_RATING_REF }, BALANCE.FDI_CORRUPTION_REF);
    expect(fdiClimate(s)).toBeCloseTo(1, 10);
    expect(fdiTarget(s)).toBeCloseTo(100, 8);
  });

  it("mejor calificación, menos corrupción, más apertura, menos impuestos y más incentivos suben el objetivo", () => {
    const base = fdiTarget(estado());
    expect(fdiTarget(estado({}, { creditScore: 90 }))).toBeGreaterThan(base);
    expect(fdiTarget(estado({}, {}, 5))).toBeGreaterThan(base);
    expect(fdiTarget(estado({ politicaIndustrial: 90 }))).toBeGreaterThan(base);
    expect(fdiTarget(estado({ impuestoSociedades: 10 }))).toBeGreaterThan(base);
    expect(fdiTarget(estado({ incentivosInversion: 80 }))).toBeGreaterThan(base);
    expect(fdiTarget(estado({}, { creditScore: 20 }, 60))).toBeLessThan(base);
  });

  it("el régimen político mueve el clima según GEOPOLITICS_FOREIGN_INVESTMENT_BY_REGIME (SPEC §4.6) y sin régimen no lo toca", () => {
    const s = estado({}, { creditScore: BALANCE.FDI_RATING_REF }, BALANCE.FDI_CORRUPTION_REF);
    expect(fdiTarget(s, "Democracia plena")).toBeCloseTo(100 * (1 + BALANCE.GEOPOLITICS_FOREIGN_INVESTMENT_BY_REGIME["Democracia plena"] * BALANCE.FDI_W_REGIME), 8);
    expect(fdiTarget(s, "Dictadura")).toBeLessThan(fdiTarget(s, "Régimen híbrido"));
    expect(fdiTarget(s, "Régimen híbrido")).toBeCloseTo(100, 8);
    expect(fdiTarget(s)).toBeCloseTo(100, 8);
    expect(fdiTarget(s, "Régimen inexistente")).toBeCloseTo(100, 8);
  });

  it("el objetivo está acotado y el índice se acerca con inercia", () => {
    expect(fdiTarget(estado({ incentivosInversion: 100, politicaIndustrial: 100, impuestoSociedades: 0 }, { creditScore: 100 }, 0))).toBeLessThanOrEqual(BALANCE.FDI_MAX);
    expect(fdiTarget(estado({ politicaIndustrial: 0, impuestoSociedades: 45 }, { creditScore: 0 }, 100))).toBeGreaterThanOrEqual(BALANCE.FDI_MIN);
    expect(nextFdi(100, 150)).toBeCloseTo(100 + BALANCE.FDI_ADJUST * 50, 10);
    let v = 100;
    for (let i = 0; i < 60; i++) v = nextFdi(v, 150);
    expect(v).toBeGreaterThan(145);
    expect(v).toBeLessThanOrEqual(150);
  });
});

describe("inversión extranjera: efectos", () => {
  it("más inversión sube el PIB, baja el desempleo y genera remesas; menos inversión hace lo contrario", () => {
    const base = estado();
    const mas = estado({}, { foreignInvestment: 150 });
    const menos = estado({}, { foreignInvestment: 70 });
    expect(calculateGDP(mas)).toBeGreaterThan(calculateGDP(base));
    expect(calculateGDP(menos)).toBeLessThan(calculateGDP(base));
    expect(calculateUnemployment(mas)).toBeLessThan(calculateUnemployment(base));
    expect(calculateUnemployment(menos)).toBeGreaterThan(calculateUnemployment(base));
    expect(monthlyRemittances(mas, 1e10)).toBeGreaterThan(0);
    expect(monthlyRemittances(menos, 1e10)).toBeLessThan(0);
    expect(fdiGdpPct(mas)).toBeCloseTo(100 * BALANCE.FDI_GDP_EFFECT * 0.5, 10);
  });
});

describe("inversión extranjera en el turno", () => {
  it("el turno mueve el índice hacia el objetivo y los incentivos cuestan tesoro", () => {
    const sin = processTurn(estado(), {}, createRNG("inv"));
    const con = processTurn(estado(), { subDecisionChanges: { ECONOMY: { incentivosInversion: 100 } } } as never, createRNG("inv"));
    expect(con.newState.foreignInvestment!).toBeGreaterThan(sin.newState.foreignInvestment!);
    expect(con.newState.treasury).toBeLessThan(sin.newState.treasury);
  });

  it("avisa si el capital se va (índice cruza el umbral bajo)", () => {
    const s = estado({ politicaIndustrial: 0, impuestoSociedades: 45 }, { foreignInvestment: BALANCE.FDI_WARN_LOW + 0.1, creditScore: 5 }, 90);
    const out = processTurn(s, {}, createRNG("fuga"));
    expect(out.notifications.some((n) => n.title === "Fuga de inversión extranjera")).toBe(true);
  });

  it("una partida vieja (sin el campo) y una con 100 dan el mismo PIB inicial", () => {
    const a = processTurn(estado(), {}, createRNG("v"));
    const b = processTurn(estado({}, { foreignInvestment: 100 }), {}, createRNG("v"));
    expect(a.newState.gdp).toBe(b.newState.gdp);
    expect(a.newState.treasury).toBe(b.newState.treasury);
  });
});
