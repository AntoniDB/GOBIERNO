// ─── Lectura de las sub-decisiones de Economía que usan el comercio y la inversión (Fase 4) ───
// Valor vigente acotado a su rango; sin valor (partidas viejas, estados mínimos de tests) vale el neutral sembrado.

import { SUB_DECISION_EFFECTS } from "../balance";
import type { MinistryState } from "./types";

export type EconomyMinistryLike = Pick<MinistryState, "key" | "subDecisions"> & { efficiency?: number };

export type EconomyDecisionKey =
  | "aranceles" | "arancelesExportacion" | "intervencionCambiaria" | "politicaIndustrial" | "impuestoSociedades" | "incentivosInversion";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const economyMinistry = (ministries: readonly EconomyMinistryLike[]) =>
  ministries.find((m) => m.key === "ECONOMY" || m.key === "economia");

/** Valor vigente de una sub-decisión de Economía, acotado a su rango; sin valor, el neutral (sembrado). */
export function economyDecision(ministries: readonly EconomyMinistryLike[], key: EconomyDecisionKey): number {
  const effect = SUB_DECISION_EFFECTS.ECONOMY[key];
  const [lo, hi] = effect.range ?? [0, 100];
  const value = economyMinistry(ministries)?.subDecisions?.[key];
  return typeof value === "number" && Number.isFinite(value) ? clamp(value, lo, hi) : (effect.neutral as number);
}
