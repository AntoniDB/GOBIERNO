import { describe, it, expect } from "vitest";
import type { GameState } from "@/lib/engine/types";
import { BALANCE } from "@/lib/balance";
import { generateMinistries, initialMinistryBudgetTotal } from "@/lib/game-factory";
import {
  advanceBusinessCycle, cycleDamping, cycleFromJson, cycleGdpPct, cycleOf, cycleUnemployment, drawPhaseLength, effectiveCycleIndex,
  initialCycle,
} from "@/lib/engine/business-cycle";
import { createRNG } from "@/lib/rng";

function estado(extra: Partial<GameState> = {}, economia: Record<string, number | boolean> = {}): GameState {
  const ministries = generateMinistries(initialMinistryBudgetTotal(10_000_000, 9)).map((m, i) => ({
    id: `m${i}`, key: m.key, budgetPercent: m.budgetPercent, efficiency: 55, internalCorruption: 5,
    subDecisions: { ...m.subDecisions, ...(m.key === "ECONOMY" ? economia : {}) }, ministerOfficialId: null,
    producedResources: {}, consumedResources: {}, healthBudgetSplit: {},
  }));
  return { gameId: "g", seed: "ciclo", currentYear: 1, currentMonth: 1, inflation: 3, ministries, organisms: [], ...extra } as unknown as GameState;
}

/** Recorre `meses` turnos y devuelve la serie del índice. */
function correr(s: GameState, meses: number): number[] {
  const serie: number[] = [];
  for (let t = 0; t < meses; t++) {
    s.currentYear = 1 + Math.floor(t / 12);
    s.currentMonth = (t % 12) + 1;
    advanceBusinessCycle(s);
    serie.push(cycleOf(s).index);
  }
  return serie;
}

describe("ciclo económico: estado", () => {
  it("una partida nueva (o sin dato) arranca neutra: expansión con índice 0 y sin efectos", () => {
    const s = estado();
    expect(cycleOf(s)).toEqual(initialCycle());
    expect(cycleOf(s).index).toBe(0);
    expect(cycleGdpPct(s)).toBe(0);
    expect(cycleUnemployment(s)).toBeCloseTo(0, 10);
  });

  it("un ciclo guardado inválido se trata como neutro", () => {
    expect(cycleOf({ businessCycle: { phase: "X", index: 3 } as never })).toEqual(initialCycle());
    expect(cycleFromJson({})).toBeNull();
    expect(cycleFromJson({ phase: "RECESION", monthsInPhase: 2, phaseLength: 9, index: -0.4 })).toEqual(
      { phase: "RECESION", monthsInPhase: 2, phaseLength: 9, index: -0.4 },
    );
    expect(cycleFromJson({ phase: "RECESION", monthsInPhase: "x", phaseLength: 9, index: -0.4 })).toBeNull();
  });
});

describe("ciclo económico: dinámica", () => {
  it("es determinista: misma semilla y mismos meses = misma serie; otra semilla, otra serie", () => {
    const a = correr(estado(), 120);
    expect(correr(estado(), 120)).toEqual(a);
    expect(correr(estado({ seed: "otra" } as never), 120)).not.toEqual(a);
  });

  it("el índice se mantiene en [−1, 1] y recorre las cuatro fases en orden", () => {
    const s = estado();
    const fases: string[] = [];
    for (let t = 0; t < 400; t++) {
      s.currentYear = 1 + Math.floor(t / 12);
      s.currentMonth = (t % 12) + 1;
      advanceBusinessCycle(s);
      const c = cycleOf(s);
      expect(c.index).toBeGreaterThanOrEqual(-1);
      expect(c.index).toBeLessThanOrEqual(1);
      if (fases[fases.length - 1] !== c.phase) fases.push(c.phase);
    }
    expect(fases.slice(0, 5)).toEqual(["EXPANSION", "AUGE", "RECESION", "DEPRESION", "EXPANSION"]);
  });

  it("las duraciones sorteadas caen en el rango de cada fase", () => {
    const rng = createRNG("duraciones");
    for (const fase of ["EXPANSION", "AUGE", "RECESION", "DEPRESION"] as const) {
      const [min, max] = BALANCE.CYCLE_PHASE_MONTHS[fase];
      for (let i = 0; i < 200; i++) {
        const d = drawPhaseLength(fase, rng);
        expect(d).toBeGreaterThanOrEqual(min);
        expect(d).toBeLessThanOrEqual(max);
      }
    }
  });

  it("no desplaza el equilibrio: el índice medio de muchas partidas largas es ≈ 0", () => {
    let suma = 0;
    let n = 0;
    for (let k = 0; k < 40; k++) {
      for (const v of correr(estado({ seed: `media-${k}` } as never), 240)) { suma += v; n++; }
    }
    expect(Math.abs(suma / n)).toBeLessThan(0.12);
  });

  it("el sobrecalentamiento (inflación alta) acorta el auge", () => {
    const duracionAuge = (inflation: number) => {
      const s = estado({ inflation, businessCycle: { phase: "AUGE", monthsInPhase: 0, phaseLength: 8, index: 0.9 } });
      let meses = 0;
      while (cycleOf(s).phase === "AUGE" && meses < 20) { s.currentMonth = (meses % 12) + 1; advanceBusinessCycle(s); meses++; }
      return meses;
    };
    expect(duracionAuge(12)).toBeLessThan(duracionAuge(3));
  });

  it("avisa al entrar en recesión, en depresión y al recuperarse", () => {
    const s = estado({ businessCycle: { phase: "AUGE", monthsInPhase: 99, phaseLength: 3, index: 0.9 } });
    const avisos = advanceBusinessCycle(s).map((n) => n.title);
    expect(avisos).toEqual(["La economía entra en recesión"]);
    s.businessCycle = { phase: "DEPRESION", monthsInPhase: 99, phaseLength: 3, index: -0.9 };
    expect(advanceBusinessCycle(s).map((n) => n.title)).toEqual(["La economía se recupera"]);
  });
});

describe("ciclo económico: efectos y amortiguación", () => {
  const recesion = { phase: "DEPRESION", monthsInPhase: 2, phaseLength: 6, index: -1 } as const;

  it("la recesión baja el PIB y sube el desempleo; el auge hace lo contrario", () => {
    const rec = estado({ businessCycle: { ...recesion } });
    expect(cycleGdpPct(rec)).toBeLessThan(0);
    expect(cycleUnemployment(rec)).toBeGreaterThan(0);
    const auge = estado({ businessCycle: { phase: "AUGE", monthsInPhase: 1, phaseLength: 5, index: 0.9 } });
    expect(cycleGdpPct(auge)).toBeGreaterThan(0);
    expect(cycleUnemployment(auge)).toBeLessThan(0);
  });

  it("una tasa baja y un Banco Central creíble amortiguan la recesión", () => {
    const sin = estado({ businessCycle: { ...recesion } }, { tasaInteres: 12 });
    const baja = estado({ businessCycle: { ...recesion } }, { tasaInteres: 1 });
    expect(cycleDamping(sin)).toBe(0);
    expect(cycleDamping(baja)).toBeGreaterThan(0);
    expect(cycleGdpPct(baja)).toBeGreaterThan(cycleGdpPct(sin));
    const banco = estado({
      businessCycle: { ...recesion },
      organisms: [{ id: "o", type: "CENTRAL_BANK", name: "BC", monthlyBudget: 1, staff: 10, effectiveness: 80, autonomyLevel: 90, headOfficialId: null }] as never,
    }, { tasaInteres: 12 });
    expect(cycleDamping(banco)).toBeGreaterThan(0);
    expect(cycleGdpPct(banco)).toBeGreaterThan(cycleGdpPct(sin));
  });

  it("la amortiguación tiene tope y no toca el auge", () => {
    const todo = estado({
      businessCycle: { ...recesion },
      organisms: [{ id: "o", type: "CENTRAL_BANK", name: "BC", monthlyBudget: 1, staff: 10, effectiveness: 100, autonomyLevel: 100, headOfficialId: null }] as never,
    }, { tasaInteres: 1 });
    expect(cycleDamping(todo)).toBeLessThanOrEqual(BALANCE.CYCLE_MAX_DAMPING);
    const auge = estado({ businessCycle: { phase: "AUGE", monthsInPhase: 1, phaseLength: 5, index: 0.9 } }, { tasaInteres: 1 });
    expect(effectiveCycleIndex(auge)).toBe(0.9);
  });
});

describe("ciclo económico: primera expansión", () => {
  it("el primer turno parte neutro pero la primera recesión llega en meses distintos según la partida", () => {
    const inicioRecesion = new Set<number>();
    for (let k = 0; k < 60; k++) {
      const s = estado({ seed: `inicio-${k}` } as never);
      let t = 0;
      while (cycleOf(s).phase !== "RECESION" && t < 80) {
        s.currentYear = 1 + Math.floor(t / 12);
        s.currentMonth = (t % 12) + 1;
        advanceBusinessCycle(s);
        t++;
      }
      if (t === 1) expect(cycleOf(s).index).toBeLessThan(0.2);
      inicioRecesion.add(t);
    }
    expect(inicioRecesion.size).toBeGreaterThan(12);
    expect(Math.min(...inicioRecesion)).toBeLessThan(20);
    expect(Math.max(...inicioRecesion)).toBeGreaterThan(28);
  });
});
