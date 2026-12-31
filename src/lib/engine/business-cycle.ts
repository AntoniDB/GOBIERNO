// ─── Ciclo económico (Economía, Fase 4: entrega A) ───
// Un índice cíclico en [−1, 1] recorre las fases EXPANSION → AUGE → RECESION → DEPRESION → EXPANSION…
// Cada fase dura un número de meses sorteado y el índice se acerca al objetivo de la fase con inercia
// (ver BALANCE.md, "Ciclo económico"). Efectos como términos aditivos del PIB (%) y del desempleo (puntos).
//
// Determinismo: el sorteo de la duración de cada fase usa un RNG propio derivado de la semilla, el año y el mes
// (`createRNG`), independiente del RNG compartido del turno. Así el ciclo es reproducible y agregarlo no desplaza
// los sorteos de eventos ni los tests con semilla.

import { BALANCE, SUB_DECISION_EFFECTS } from "../balance";
import { createRNG } from "../rng";
import { monetaryCredibility, policyRate } from "./monetary";
import { projectCycleDamping } from "./economy-projects";
import type { GameState, TurnNotification } from "./types";

export type CyclePhase = "EXPANSION" | "AUGE" | "RECESION" | "DEPRESION";

export interface BusinessCycleState {
  phase: CyclePhase;
  /** Meses transcurridos en la fase actual */
  monthsInPhase: number;
  /** Duración sorteada de la fase actual (meses) */
  phaseLength: number;
  /** Índice cíclico en [−1, 1]: positivo = por encima de la tendencia */
  index: number;
}

export const CYCLE_PHASE_LABELS: Record<CyclePhase, string> = {
  EXPANSION: "Expansión", AUGE: "Auge", RECESION: "Recesión", DEPRESION: "Depresión",
};

const NEXT_PHASE: Record<CyclePhase, CyclePhase> = {
  EXPANSION: "AUGE", AUGE: "RECESION", RECESION: "DEPRESION", DEPRESION: "EXPANSION",
};

const PHASES: readonly CyclePhase[] = ["EXPANSION", "AUGE", "RECESION", "DEPRESION"];
const NEUTRAL_RATE = SUB_DECISION_EFFECTS.ECONOMY.tasaInteres.neutral as number;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Ciclo neutro de una partida nueva: expansión con índice 0 (la economía arranca en su tendencia). */
export function initialCycle(): BusinessCycleState {
  const [min, max] = BALANCE.CYCLE_PHASE_MONTHS.EXPANSION;
  return { phase: "EXPANSION", monthsInPhase: 0, phaseLength: Math.round((min + max) / 2), index: 0 };
}

/** ¿El estado trae un ciclo guardado válido? (false = partida nueva o anterior al ciclo) */
function hasStoredCycle(state: Pick<GameState, "businessCycle">): boolean {
  const c = state.businessCycle;
  return !!c && PHASES.includes(c.phase) && Number.isFinite(c.index) && Number.isFinite(c.monthsInPhase) && Number.isFinite(c.phaseLength);
}

/** Ciclo vigente del estado; ausente o inválido (partidas viejas, tests) = neutro. */
export function cycleOf(state: Pick<GameState, "businessCycle">): BusinessCycleState {
  const c = state.businessCycle;
  if (
    c && PHASES.includes(c.phase) && Number.isFinite(c.index) && Number.isFinite(c.monthsInPhase) && Number.isFinite(c.phaseLength)
  ) {
    return { phase: c.phase, monthsInPhase: c.monthsInPhase, phaseLength: Math.max(1, c.phaseLength), index: clamp(c.index, -1, 1) };
  }
  return initialCycle();
}

/** Duración sorteada (entera, ambos extremos incluidos) de una fase. */
export function drawPhaseLength(phase: CyclePhase, rng: () => number): number {
  const [min, max] = BALANCE.CYCLE_PHASE_MONTHS[phase];
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * Amortiguación de la recesión (0 … CYCLE_MAX_DAMPING): una tasa de interés por debajo de la neutral y un Banco Central creíble
 * suavizan la caída; con la tasa neutral o más alta y sin banco no hay amortiguación. Un Fondo de estabilización completado
 * (economy-projects.ts) suma su aporte por encima de ese tope, hasta CYCLE_FUND_MAX_TOTAL.
 */
type CycleEconomy = Pick<GameState, "ministries" | "organisms"> & Partial<Pick<GameState, "longRunningDecisions">>;

export function cycleDamping(state: CycleEconomy): number {
  const rateRoom = clamp((NEUTRAL_RATE - policyRate(state.ministries ?? [])) / NEUTRAL_RATE, 0, 1);
  const credibility = clamp(
    (monetaryCredibility(state.organisms ?? []) - BALANCE.MONETARY_CRED_MIN) / (BALANCE.MONETARY_CRED_MAX - BALANCE.MONETARY_CRED_MIN),
    0,
    1,
  );
  const policy = clamp(BALANCE.CYCLE_RATE_DAMPING * rateRoom + BALANCE.CYCLE_CREDIBILITY_DAMPING * credibility, 0, BALANCE.CYCLE_MAX_DAMPING);
  return clamp(policy + projectCycleDamping(state), 0, BALANCE.CYCLE_FUND_MAX_TOTAL);
}

/** Índice con el que el ciclo golpea a la economía: la recesión se amortigua con la política; el auge, no. */
export function effectiveCycleIndex(state: Pick<GameState, "businessCycle"> & CycleEconomy): number {
  const index = cycleOf(state).index;
  return index < 0 ? index * (1 - cycleDamping(state)) : index;
}

/** Efecto del ciclo sobre el PIB (%). */
export function cycleGdpPct(state: Pick<GameState, "businessCycle"> & CycleEconomy): number {
  return BALANCE.CYCLE_GDP_AMPLITUDE * effectiveCycleIndex(state);
}

/** Efecto del ciclo sobre el desempleo (puntos): sube con la recesión y baja con el auge. */
export function cycleUnemployment(state: Pick<GameState, "businessCycle"> & CycleEconomy): number {
  return -BALANCE.CYCLE_UNEMPLOYMENT_AMPLITUDE * effectiveCycleIndex(state);
}

/**
 * Avanza el ciclo un mes (muta `state.businessCycle`). Con inflación alta (sobrecalentamiento) el auge se agota el doble
 * de rápido. Devuelve el aviso al jugador cuando la economía entra en recesión/depresión o se recupera.
 */
export function advanceBusinessCycle(state: GameState): TurnNotification[] {
  const t = `${state.currentYear}-${state.currentMonth}`;
  const rng = createRNG(`${state.seed ?? state.gameId ?? "ciclo"}-ciclo-${t}`);
  let cycle = cycleOf(state);
  if (!hasStoredCycle(state)) {
    // Primer turno (o partida anterior al ciclo): arranca neutra, pero la primera expansión dura entre 4 y 28 meses para que la
    // primera recesión no llegue al mismo mes en todas las partidas
    const [min, max] = BALANCE.CYCLE_FIRST_EXPANSION_MONTHS;
    cycle = { ...cycle, phaseLength: min + Math.floor(rng() * (max - min + 1)) };
  }
  const notifications: TurnNotification[] = [];

  // Se acerca al objetivo de la fase actual
  let index = cycle.index + BALANCE.CYCLE_SPEED * (BALANCE.CYCLE_TARGETS[cycle.phase] - cycle.index);
  let monthsInPhase = cycle.monthsInPhase + 1;
  const overheated = cycle.phase === "AUGE"
    && Number.isFinite(state.inflation)
    && state.inflation > BALANCE.INFLATION_TARGET + BALANCE.CYCLE_OVERHEAT_MARGIN;
  if (overheated) monthsInPhase += 1;

  let phase = cycle.phase;
  let phaseLength = cycle.phaseLength;
  if (monthsInPhase >= phaseLength) {
    phase = NEXT_PHASE[phase];
    phaseLength = drawPhaseLength(phase, rng);
    monthsInPhase = 0;
    if (phase === "RECESION") {
      notifications.push({
        type: "warning",
        title: "La economía entra en recesión",
        description: `El ciclo económico gira a la baja: el PIB y el empleo se resentirán unos ${phaseLength} meses. Una tasa de interés baja y un Banco Central creíble amortiguan la caída.`,
      });
    } else if (phase === "DEPRESION") {
      notifications.push({
        type: "warning",
        title: "La recesión se profundiza",
        description: "El ciclo económico toca fondo: caída fuerte del PIB y del empleo antes de recuperarse.",
      });
    } else if (phase === "EXPANSION") {
      notifications.push({
        type: "info",
        title: "La economía se recupera",
        description: "Termina la recesión: el ciclo económico vuelve a la expansión.",
      });
    }
  }

  index = clamp(index, -1, 1);
  state.businessCycle = { phase, monthsInPhase, phaseLength, index: Math.round(index * 1000) / 1000 };
  return notifications;
}

/** Ciclo guardado en Game.businessCycle (JSON). `{}` o un valor inválido = null (neutro). */
export function cycleFromJson(value: unknown): BusinessCycleState | null {
  if (!value || typeof value !== "object") return null;
  const c = value as Partial<BusinessCycleState>;
  if (!PHASES.includes(c.phase as CyclePhase)) return null;
  const state: Pick<GameState, "businessCycle"> = { businessCycle: c as BusinessCycleState };
  const valid = cycleOf(state);
  // cycleOf cae al neutro si algún número es inválido: se detecta comparando
  return Number.isFinite(c.index) && Number.isFinite(c.monthsInPhase) && Number.isFinite(c.phaseLength) ? valid : null;
}
