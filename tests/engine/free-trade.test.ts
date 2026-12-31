import { describe, it, expect } from "vitest";
import type { GameState, LongRunningDecisionState, MinistryState } from "@/lib/engine/types";
import { BALANCE } from "@/lib/balance";
import { createRNG } from "@/lib/rng";
import { generateMinistries, initialMinistryBudgetTotal } from "@/lib/game-factory";
import { processTurn } from "@/lib/engine/turn";
import { scaleCost } from "@/lib/engine/cost-scale";
import { buildDecision, createNewDecisions } from "@/lib/engine/long-running-decisions";
import {
  exportCompetitiveness, exportTariffRate, exportTaxRevenue, monthlyExports, monthlyOtherImports, tariffRevenueDelta,
} from "@/lib/engine/foreign-trade";
import { FREE_TRADE_AGREEMENT, ftaCoverage, negotiationBlock, partnerCondition, partnerById, signedPartners } from "@/lib/engine/free-trade";

function acuerdo(partnerId: string, status: LongRunningDecisionState["status"] = "COMPLETED"): LongRunningDecisionState {
  return {
    id: `a-${partnerId}-${status}`, type: FREE_TRADE_AGREEMENT, name: partnerId, monthsRemaining: status === "IN_PROGRESS" ? 3 : 0, totalMonths: 12, monthlyCost: 1,
    parameters: { partnerId }, status, startedAt: "x", completedAt: null, cancelledAt: null, progressLog: [], effectOnCompletion: {},
  };
}

function estado(lrds: LongRunningDecisionState[] = [], economia: Record<string, number | boolean> = {}, extra: Partial<GameState> = {}): GameState {
  const ministries = generateMinistries(initialMinistryBudgetTotal(10_000_000, 9)).map((m, i) => ({
    id: `m${i}`, key: m.key, budgetPercent: m.budgetPercent, efficiency: 55, internalCorruption: 5,
    subDecisions: { ...m.subDecisions, ...(m.key === "ECONOMY" ? economia : {}) }, ministerOfficialId: null,
    producedResources: {}, consumedResources: {}, healthBudgetSplit: {},
  })) as unknown as MinistryState[];
  return {
    gameId: "g", countryName: "Prueba", currentYear: 1, currentMonth: 3, treasury: 5e11, population: 10_000_000, seed: "comercio", gdp: 0,
    povertyRate: 25, unemploymentRate: 8, sickRate: 5, crimeRate: 15, foodSecurity: 60, educationLevel: 50, inflation: 3, lifeExpectancy: 68,
    ministries, creditScore: 70,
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

describe("aranceles separados", () => {
  it("el arancel de exportación inicial es 0: sin ingreso ni efecto", () => {
    const s = estado();
    expect(exportTariffRate(s.ministries)).toBe(0);
    expect(exportTaxRevenue(s.ministries, 1e9)).toBe(0);
    expect(exportCompetitiveness(s)).toBeCloseTo(1, 10);
  });

  it("subir el arancel de exportación da ingreso pero baja la competitividad; el de importación no lo toca", () => {
    const base = estado();
    const con = estado([], { arancelesExportacion: 10 });
    expect(exportTaxRevenue(con.ministries, 1e9)).toBeCloseTo(1e8, 4);
    expect(exportCompetitiveness(con)).toBeCloseTo(1 - BALANCE.EXPORT_TAX_ELASTICITY * 0.1, 10);
    expect(exportCompetitiveness(con)).toBeLessThan(exportCompetitiveness(base));
    // con 30 % las exportaciones caen pero el sistema no produce valores negativos
    expect(exportCompetitiveness(estado([], { arancelesExportacion: 30 }))).toBeGreaterThanOrEqual(0);
  });

  it("el arancel de importación sigue dando ingreso y bajando importaciones, sin tocar el de exportación", () => {
    const base = estado();
    const alto = estado([], { aranceles: 25 });
    const g = 1e10;
    expect(monthlyOtherImports(alto, g)).toBeLessThan(monthlyOtherImports(base, g));
    expect(tariffRevenueDelta(alto.ministries, monthlyOtherImports(alto, g))).toBeGreaterThan(0);
    expect(exportTaxRevenue(alto.ministries, 1e9)).toBe(0);
    // la represalia hace caer las exportaciones
    expect(exportCompetitiveness(alto)).toBeLessThan(exportCompetitiveness(base));
  });
});

describe("libre comercio: efectos", () => {
  it("sin acuerdos la cobertura es 0 y nada cambia; las negociaciones en curso o canceladas no cuentan", () => {
    expect(ftaCoverage(estado())).toBe(0);
    expect(ftaCoverage(estado([acuerdo("UNION_AUSTRAL", "IN_PROGRESS"), acuerdo("LIGA_BOREAL", "CANCELLED")]))).toBe(0);
    const s = estado();
    delete (s as Partial<GameState>).longRunningDecisions;
    expect(ftaCoverage(s)).toBe(0);
  });

  it("los 6 socios suman 100 % del comercio y la cobertura nunca pasa de 1", () => {
    expect(BALANCE.FREE_TRADE_PARTNERS.reduce((sum, p) => sum + p.share, 0)).toBeCloseTo(1, 10);
    const todos = estado(BALANCE.FREE_TRADE_PARTNERS.map((p) => acuerdo(p.id)));
    expect(ftaCoverage(todos)).toBeCloseTo(1, 10);
    expect(signedPartners(todos)).toHaveLength(6);
  });

  it("un acuerdo sube exportaciones e importaciones y rebaja el ingreso arancelario", () => {
    const base = estado();
    const con = estado([acuerdo("UNION_AUSTRAL")]);
    const g = 1e10;
    expect(monthlyExports(con, g)).toBeGreaterThan(monthlyExports(base, g));
    expect(monthlyOtherImports(con, g)).toBeGreaterThan(monthlyOtherImports(base, g));
    const cob = ftaCoverage(con);
    expect(tariffRevenueDelta(con.ministries, 1e9, cob)).toBeLessThan(tariffRevenueDelta(con.ministries, 1e9, 0));
  });

  it("con un acuerdo la represalia por aranceles altos es menor", () => {
    const sin = estado([], { aranceles: 30 });
    const con = estado([acuerdo("UNION_AUSTRAL")], { aranceles: 30 });
    // la ventaja del acuerdo es mayor que su sola mejora (comercio preferencial) por la represalia evitada
    const sinBase = estado();
    const conBase = estado([acuerdo("UNION_AUSTRAL")]);
    expect(exportCompetitiveness(con) / exportCompetitiveness(sin)).toBeGreaterThan(exportCompetitiveness(conBase) / exportCompetitiveness(sinBase));
  });
});

describe("libre comercio: negociación", () => {
  it("cada socio exige su condición con el estado actual", () => {
    const s = estado();
    const [austral, boreal, pacifico, meridional, andina, mar] = BALANCE.FREE_TRADE_PARTNERS;
    expect(partnerCondition(s, austral).met).toBe(false); // apertura 50 < 60
    expect(partnerCondition(estado([], { politicaIndustrial: 70 }), austral).met).toBe(true);
    expect(partnerCondition(s, boreal).met).toBe(false); // arancel 10 > 8
    expect(partnerCondition(estado([], { aranceles: 5 }), boreal).met).toBe(true);
    expect(partnerCondition(s, pacifico).met).toBe(true); // calificación 70
    expect(partnerCondition(estado([], {}, { creditScore: 40 }), pacifico).met).toBe(false);
    expect(partnerCondition(s, meridional).met).toBe(true); // corrupción baja
    expect(partnerCondition(s, andina).met).toBe(true); // arancel de exportación 0
    expect(partnerCondition(estado([], { arancelesExportacion: 12 }), andina).met).toBe(false);
    expect(partnerCondition(s, mar).met).toBe(true);
    expect(partnerCondition(estado([], { intervencionCambiaria: 60 }), mar).met).toBe(false);
  });

  it("no se puede negociar con un socio inexistente, sin cumplir la condición, ni duplicado", () => {
    const s = estado();
    expect(negotiationBlock(s, "NO_EXISTE")).toMatch(/inexistente/);
    expect(negotiationBlock(s, "UNION_AUSTRAL")).toMatch(/exige/);
    expect(negotiationBlock(s, "MANCOMUNIDAD_ANDINA")).toBeNull();
    expect(negotiationBlock(estado([acuerdo("MANCOMUNIDAD_ANDINA", "IN_PROGRESS")]), "MANCOMUNIDAD_ANDINA")).toMatch(/ya se negocia/);
    expect(negotiationBlock(estado([acuerdo("MANCOMUNIDAD_ANDINA")]), "MANCOMUNIDAD_ANDINA")).toMatch(/ya hay un acuerdo firmado/);
    expect(negotiationBlock(estado([acuerdo("MANCOMUNIDAD_ANDINA", "CANCELLED")]), "MANCOMUNIDAD_ANDINA")).toBeNull();
    expect(negotiationBlock(s, "MANCOMUNIDAD_ANDINA", ["MANCOMUNIDAD_ANDINA"])).toMatch(/ya se negocia/);
  });

  it("el motor fija costo y duración de la negociación (escalados por población)", () => {
    const partner = partnerById("MANCOMUNIDAD_ANDINA")!;
    const built = buildDecision(estado([], {}, { population: 40_000_000 }), { type: FREE_TRADE_AGREEMENT, parameters: { partnerId: partner.id, monthlyCost: 1, totalMonths: 1 } });
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.decision.totalMonths).toBe(partner.months);
      expect(built.decision.monthlyCost).toBe(scaleCost(partner.monthlyCost, 40_000_000));
      expect(built.decision.parameters).toEqual({ partnerId: partner.id });
    }
    expect(buildDecision(estado(), { type: FREE_TRADE_AGREEMENT, parameters: {} }).ok).toBe(false);
  });

  it("en un mismo lote no se negocia dos veces con el mismo socio", () => {
    const r = createNewDecisions(estado(), {
      newLongRunningDecisions: [
        { type: FREE_TRADE_AGREEMENT, parameters: { partnerId: "MANCOMUNIDAD_ANDINA" } },
        { type: FREE_TRADE_AGREEMENT, parameters: { partnerId: "MANCOMUNIDAD_ANDINA" } },
        { type: FREE_TRADE_AGREEMENT, parameters: { partnerId: "ALIANZA_MAR_INTERIOR" } },
      ],
    } as never);
    expect(r.decisions).toHaveLength(2);
    expect(r.rejections).toHaveLength(1);
  });
});

describe("libre comercio en el turno", () => {
  it("la negociación termina en la fecha prevista y el acuerdo firmado sube las exportaciones del mes", () => {
    const partner = partnerById("ALIANZA_MAR_INTERIOR")!;
    let s = estado();
    let out = processTurn(s, { newLongRunningDecisions: [{ type: FREE_TRADE_AGREEMENT, parameters: { partnerId: partner.id } }] } as never, createRNG("fta-1"));
    s = out.newState;
    const exportsBefore = s.totalExports;
    for (let m = 1; m <= partner.months; m++) {
      out = processTurn(s, {}, createRNG(`fta-${m + 1}`));
      s = out.newState;
    }
    const obra = s.longRunningDecisions.find((d) => d.type === FREE_TRADE_AGREEMENT)!;
    expect(obra.status).toBe("COMPLETED");
    expect(ftaCoverage(s)).toBeCloseTo(partner.share, 10);
    expect(s.totalExports).toBeGreaterThan(exportsBefore);
  });

  it("el arancel de exportación da ingreso al tesoro en el turno", () => {
    const base = processTurn(estado(), {}, createRNG("ax"));
    const con = processTurn(estado(), { subDecisionChanges: { ECONOMY: { arancelesExportacion: 10 } } } as never, createRNG("ax"));
    expect(exportTariffRate(con.newState.ministries)).toBe(10);
    expect(con.newState.totalExports).toBeLessThan(base.newState.totalExports);
    expect(con.newState.treasury).toBeGreaterThan(base.newState.treasury);
  });
});
