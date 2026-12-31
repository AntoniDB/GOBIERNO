import { describe, it, expect } from "vitest";
import type { MinistryState } from "@/lib/engine/types";
import { BALANCE } from "@/lib/balance";
import { generateMinistries, initialMinistryBudgetTotal } from "@/lib/game-factory";
import {
  applyIndustrialSupply, industryDemandShare, industryDeviation, industryExportEffect, industryFactor, industryProtection,
  industryRatio, industrySupplyShare,
} from "@/lib/engine/industry";

function ministerios(economia: Record<string, number | boolean> = {}, eficiencia = 55, presupuestos: Record<string, number> = {}): MinistryState[] {
  return generateMinistries(initialMinistryBudgetTotal(10_000_000, 9)).map((m, i) => ({
    id: `m${i}`, key: m.key, budgetPercent: presupuestos[m.key] ?? m.budgetPercent, efficiency: eficiencia, internalCorruption: 5,
    subDecisions: { ...m.subDecisions, ...(m.key === "ECONOMY" ? economia : {}) }, ministerOfficialId: null,
    producedResources: {}, consumedResources: {}, healthBudgetSplit: {},
  })) as MinistryState[];
}

describe("producción industrial: equilibrio inicial", () => {
  it("con los presupuestos iniciales y Economía al 55 % la razón queda en la banda neutral (≈ 1,05)", () => {
    for (const pop of [2_000_000, 10_000_000, 60_000_000]) {
      const ms = generateMinistries(initialMinistryBudgetTotal(pop, 9)).map((m) => ({ ...m, efficiency: 55 })) as never;
      const r = industryRatio(ms);
      expect(r).toBeGreaterThanOrEqual(BALANCE.INDUSTRY_BAND_LOW);
      expect(r).toBeLessThanOrEqual(BALANCE.INDUSTRY_BAND_HIGH);
      expect(industryFactor(r)).toBe(1);
      expect(industryExportEffect(ms)).toBe(1);
    }
  });

  it("sin ministerios (estados mínimos, partidas viejas) no hay bono ni penalización", () => {
    expect(industryFactor(industryRatio([]))).toBe(1);
    expect(industryExportEffect([])).toBe(1);
  });

  it("applyIndustrialSupply no toca la eficiencia en el equilibrio inicial", () => {
    const ms = ministerios();
    applyIndustrialSupply(ms);
    expect(ms.every((m) => m.efficiency === 55)).toBe(true);
  });
});

describe("producción industrial: oferta y demanda", () => {
  it("la oferta crece con la eficiencia de Economía y con el proteccionismo, y baja con la apertura", () => {
    const base = industrySupplyShare(ministerios());
    expect(industrySupplyShare(ministerios({}, 70))).toBeGreaterThan(base);
    expect(industrySupplyShare(ministerios({ politicaIndustrial: 0 }))).toBeGreaterThan(base);
    expect(industrySupplyShare(ministerios({ politicaIndustrial: 100 }))).toBeLessThan(base);
    expect(industryProtection(ministerios({ politicaIndustrial: 50 }))).toBe(1);
  });

  it("la demanda crece con el presupuesto de Defensa, Agricultura y Salud, no con el de otros ministerios", () => {
    const base = industryDemandShare(ministerios());
    expect(industryDemandShare(ministerios({}, 55, { DEFENSE: 20 }))).toBeGreaterThan(base);
    expect(industryDemandShare(ministerios({}, 55, { EDUCATION: 30 }))).toBe(base);
  });

  it("un presupuesto militar enorme crea escasez industrial y baja la eficiencia de los consumidores", () => {
    const ms = ministerios({}, 55, { DEFENSE: 35 });
    expect(industryRatio(ms)).toBeLessThan(BALANCE.INDUSTRY_BAND_LOW);
    applyIndustrialSupply(ms);
    const por = Object.fromEntries(ms.map((m) => [m.key, m.efficiency]));
    expect(por.DEFENSE).toBeLessThan(55);
    expect(por.HEALTH).toBeLessThan(55);
    expect(por.AGRICULTURE).toBeLessThan(55);
    expect(por.ECONOMY).toBe(55); // Economía produce, no consume
    expect(por.EDUCATION).toBe(55);
  });

  it("apertura total sin industria propia penaliza a los consumidores; el proteccionismo les da un bono", () => {
    expect(industryFactor(industryRatio(ministerios({ politicaIndustrial: 100 })))).toBeLessThan(1);
    expect(industryFactor(industryRatio(ministerios({ politicaIndustrial: 0 })))).toBeGreaterThan(1);
  });
});

describe("producción industrial: curvas", () => {
  it("el factor tiene piso, banda neutral y bono acotado", () => {
    expect(industryFactor(0)).toBe(BALANCE.RESOURCE_EFFICIENCY_FLOOR);
    expect(industryFactor(0.9)).toBeCloseTo(Math.pow(0.9, BALANCE.INDUSTRY_DEFICIT_EXPONENT), 10);
    expect(industryFactor(1.05)).toBe(1);
    expect(industryFactor(1.1)).toBe(1);
    expect(industryFactor(10)).toBeLessThanOrEqual(1 + BALANCE.INDUSTRY_SURPLUS_BONUS_CAP + 1e-9);
    expect(industryFactor(1.4)).toBeGreaterThan(industryFactor(1.2));
    expect(industryFactor(Number.NaN)).toBe(1);
  });

  it("la desviación es 0 dentro de la banda y firmada fuera de ella", () => {
    expect(industryDeviation(1.05)).toBe(0);
    expect(industryDeviation(0.8)).toBeCloseTo(-0.2, 10);
    expect(industryDeviation(1.3)).toBeCloseTo(0.2, 10);
  });

  it("la oferta sobrante abarata las exportaciones y la escasez las encarece", () => {
    expect(industryExportEffect(ministerios({ politicaIndustrial: 0 }))).toBeGreaterThan(1);
    expect(industryExportEffect(ministerios({}, 55, { DEFENSE: 35 }))).toBeLessThan(1);
  });
});

// ─── Integración con el turno (mismo estado y misma semilla: solo cambia la decisión) ───
import type { GameState } from "@/lib/engine/types";
import { createRNG } from "@/lib/rng";
import { processTurn } from "@/lib/engine/turn";
import { exportCompetitiveness } from "@/lib/engine/foreign-trade";

function estadoTurno(): GameState {
  const population = 10_000_000;
  return {
    gameId: "g", countryName: "Prueba", currentYear: 1, currentMonth: 3, treasury: 5e11, population, seed: "industria", gdp: 0,
    povertyRate: 25, unemploymentRate: 8, sickRate: 5, crimeRate: 15, foodSecurity: 60, educationLevel: 50, inflation: 3, lifeExpectancy: 68,
    ministries: ministerios(),
    officials: [{
      id: "o1", name: "F", role: "MINISTER", specialty: null, ministryId: null, partyId: null, loyalty: 50, ambition: 30,
      wealth: 1, ideology: { economic: 0, social: 0, authority: 0 }, corruption: 10, skill: 50, reputation: 50, status: "ACTIVE",
    }],
    parties: [], senators: [], activeLaws: [], judicialCases: [], organisms: [],
    socialClasses: [{ id: "s1", key: "MIDDLE", populationPercent: 100, averageIncome: 2000, approval: 50, demands: [], educationLevel: 60, healthAccess: 70 }],
    regimeMetrics: { powerConcentration: 30, pressFreedom: 80, judicialIndependence: 80, politicalPluralism: 80, civilLiberties: 80, transparency: 75, militarySubordination: 85 },
    media: [], events: [], longRunningDecisions: [], programs: [], resourceStocks: [], regions: [], diseases: [], diseasePrevalences: [],
    diseaseMortality: 0, consecutiveLowApprovalMonths: 0, healthEfficiencyStreak: 0, consecutiveSaturationMonths: {}, sanctionsMultiplier: 1,
    tradeGoods: [], tradeFlows: [], tradeBalance: 0, totalImports: 0, totalExports: 0,
  } as unknown as GameState;
}

function eficiencias(input: Parameters<typeof processTurn>[1]) {
  const out = processTurn(estadoTurno(), input, createRNG("industria-1"));
  return { por: Object.fromEntries(out.newState.ministries.map((m) => [m.key, m.efficiency])), out };
}

describe("producción industrial en el turno", () => {
  it("un gasto militar enorme baja la eficiencia de Defensa, Salud y Agricultura frente al mismo turno sin él, y avisa", () => {
    const base = eficiencias({});
    const fuerte = eficiencias({ budgetAdjustments: { DEFENSE: 35 } });
    expect(fuerte.por.DEFENSE).toBeLessThan(base.por.DEFENSE);
    expect(fuerte.por.AGRICULTURE).toBeLessThan(base.por.AGRICULTURE);
    expect(fuerte.por.HEALTH).toBeLessThan(base.por.HEALTH);
    expect(fuerte.por.EDUCATION).toBe(base.por.EDUCATION);
    expect(fuerte.out.notifications.some((n) => n.title === "Escasez de producción industrial")).toBe(true);
    expect(base.out.notifications.some((n) => n.title === "Escasez de producción industrial")).toBe(false);
  });

  it("la apertura total resta eficiencia a los consumidores y el proteccionismo se la suma, respecto de la política inicial", () => {
    const base = eficiencias({});
    const abierta = eficiencias({ subDecisionChanges: { ECONOMY: { politicaIndustrial: 100 } } });
    const cerrada = eficiencias({ subDecisionChanges: { ECONOMY: { politicaIndustrial: 0 } } });
    expect(abierta.por.DEFENSE).toBeLessThan(base.por.DEFENSE);
    expect(cerrada.por.DEFENSE).toBeGreaterThanOrEqual(base.por.DEFENSE);
  });

  it("aun así la apertura sigue favoreciendo las exportaciones (la apertura pesa más que la industria que se pierde)", () => {
    const s = estadoTurno();
    const abierta = { ...s, ministries: ministerios({ politicaIndustrial: 100 }) };
    const cerrada = { ...s, ministries: ministerios({ politicaIndustrial: 0 }) };
    expect(exportCompetitiveness(abierta)).toBeGreaterThan(exportCompetitiveness(s));
    expect(exportCompetitiveness(cerrada)).toBeLessThan(exportCompetitiveness(s));
  });
});
