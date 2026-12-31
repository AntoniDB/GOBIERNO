// ─── Proyectos de larga duración de Economía (Fase 4: entrega B) ───
// Obras de varios meses (LRD) que el jugador inicia desde la ficha de Economía: parque industrial, puerto y corredor
// logístico, fondo de estabilización, reforma tributaria y pesca industrial. Cada una cuesta `monthlyCost` por mes durante
// `months` (lo descuenta el motor de LRD) y, al completarse, deja un efecto permanente.
//
// Los efectos se DERIVAN de las LRD completadas que ya viajan en `state.longRunningDecisions` (no hay estado nuevo ni
// migración) y una partida que no construye nada queda exactamente igual: el equilibrio inicial no se mueve. Las obras en
// curso o canceladas no dan efecto. Las repetibles rinden menos cada vez (rendimientos decrecientes), ver BALANCE.md.

import { BALANCE } from "../balance";
import type { GameState, LongRunningDecisionState } from "./types";

export type EconomyProjectType = "INDUSTRIAL_PARK" | "LOGISTICS_PORT" | "STABILIZATION_FUND" | "TAX_REFORM" | "INDUSTRIAL_FISHING";

export const ECONOMY_PROJECT_TYPES = Object.keys(BALANCE.ECONOMY_PROJECTS) as EconomyProjectType[];

type WithLrd = Partial<Pick<GameState, "longRunningDecisions">>;
type EffectKey = keyof (typeof BALANCE.ECONOMY_PROJECTS)[string]["effects"];

export function isEconomyProject(type: unknown): type is EconomyProjectType {
  return typeof type === "string" && type in BALANCE.ECONOMY_PROJECTS;
}

const lrds = (state: WithLrd): readonly LongRunningDecisionState[] => state.longRunningDecisions ?? [];

/** Obras de este tipo ya completadas. */
export function completedCount(state: WithLrd, type: EconomyProjectType): number {
  return lrds(state).filter((d) => d.type === type && d.status === "COMPLETED").length;
}

/** Obras de este tipo en curso. */
export function inProgressCount(state: WithLrd, type: EconomyProjectType): number {
  return lrds(state).filter((d) => d.type === type && d.status === "IN_PROGRESS").length;
}

/** Factor de efecto con n obras completadas: Σ PROJECT_DECAY^i (i < n), con n acotado al máximo del tipo. */
export function projectFactor(state: WithLrd, type: EconomyProjectType): number {
  const n = Math.min(completedCount(state, type), BALANCE.ECONOMY_PROJECTS[type].max);
  let factor = 0;
  for (let i = 0; i < n; i++) factor += Math.pow(BALANCE.PROJECT_DECAY, i);
  return factor;
}

/** Motivo de rechazo si ya no se puede iniciar otra obra de este tipo (null = se puede). `pending` = obras del mismo lote. */
export function projectLimitReason(state: WithLrd, type: EconomyProjectType, pending: readonly string[] = []): string | null {
  const def = BALANCE.ECONOMY_PROJECTS[type];
  const taken = completedCount(state, type) + inProgressCount(state, type) + pending.filter((t) => t === type).length;
  if (taken < def.max) return null;
  return def.max === 1 ? `${def.name} ya está construido o en curso` : `${def.name}: máximo de ${def.max} obras alcanzado`;
}

/** Suma de un efecto sobre todos los tipos de obra: Σ efecto × factor. */
function total(state: WithLrd, key: EffectKey): number {
  let sum = 0;
  for (const type of ECONOMY_PROJECT_TYPES) {
    const value = BALANCE.ECONOMY_PROJECTS[type].effects[key];
    if (value) sum += value * projectFactor(state, type);
  }
  return sum;
}

/** Efecto sobre el PIB (%). */
export const projectGdpPct = (state: WithLrd): number => total(state, "gdpPct");
/** Efecto sobre el desempleo (puntos, negativo = baja). */
export const projectUnemployment = (state: WithLrd): number => -total(state, "unemployment");
/** Reducción de la evasión fiscal (fracción, 0,012 = 1,2 puntos). */
export const projectEvasionReduction = (state: WithLrd): number => total(state, "evasionReduction");
/** Multiplicador de la competitividad exportadora (1 = sin obras). */
export const projectExportEffect = (state: WithLrd): number => 1 + total(state, "exportEffect");
/** Puntos de seguridad alimentaria. */
export const projectFoodSecurity = (state: WithLrd): number => total(state, "foodSecurity");
/** Multiplicador de la oferta industrial (1 = sin obras). */
export const projectIndustrySupply = (state: WithLrd): number => 1 + total(state, "industrySupply");
/** Amortiguación de la recesión que aporta el fondo de estabilización. */
export const projectCycleDamping = (state: WithLrd): number => total(state, "fundDamping");
