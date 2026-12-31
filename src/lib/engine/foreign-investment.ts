// ─── Inversión extranjera (Economía, Fase 4: entrega C) ───
// El país atrae capital según su clima de negocios; lo que ya entró se acumula en un índice (100 = inicial) que se
// acerca con inercia a un objetivo. Ver BALANCE.md, "Inversión extranjera":
//   clima    = 1 + W_RATING × (calificación − REF)/100 + W_CORRUPTION × (REF − corrupción)/100 + W_OPENNESS × (apertura − 50)/50
//              + W_TAX × (25 − impuesto de sociedades)/100 + W_INCENTIVE × incentivos/100 + W_REGIME × factor del régimen político
//   objetivo = clamp(100 × clima, FDI_MIN, FDI_MAX);   índice += FDI_ADJUST × (objetivo − índice)
// Con d = índice/100 − 1 (0 en el estado inicial, así que el equilibrio no cambia):
//   PIB × (1 + FDI_GDP_EFFECT × d)   desempleo −FDI_UNEMPLOYMENT_EFFECT × d   remesas = FDI_YIELD × d × PIB/12 (suman a las importaciones)
//   incentivos: costo mensual = FDI_INCENTIVE_COST × incentivos/100 × PIB/12

import { BALANCE, SUB_DECISION_EFFECTS } from "../balance";
import { calculateGlobalCorruption } from "./corruption";
import { economyDecision } from "./economy-decisions";
import type { GameState } from "./types";

type MinistriesOf = Pick<GameState, "ministries">;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const NEUTRAL_SOCIEDADES = SUB_DECISION_EFFECTS.ECONOMY.impuestoSociedades.neutral as number;

/** Índice vigente de inversión extranjera; ausente o inválido = inicial (100). */
export function fdiIndexOf(state: Pick<GameState, "foreignInvestment">): number {
  const v = state.foreignInvestment;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? clamp(v, BALANCE.FDI_MIN, BALANCE.FDI_MAX) : BALANCE.FDI_BASE;
}

/** Desviación respecto del índice inicial (0 = inicial; +1 = el doble de inversión). */
export const fdiDelta = (state: Pick<GameState, "foreignInvestment">): number => fdiIndexOf(state) / BALANCE.FDI_BASE - 1;

/** Clima de negocios (1 = neutro de referencia). */
export function fdiClimate(state: MinistriesOf & Pick<GameState, "officials" | "creditScore">, regimeType?: string): number {
  const ministries = state.ministries ?? [];
  const score = typeof state.creditScore === "number" && Number.isFinite(state.creditScore) ? state.creditScore : BALANCE.FDI_RATING_REF;
  const corruption = calculateGlobalCorruption(state.officials ?? []);
  return 1
    + BALANCE.FDI_W_RATING * (score - BALANCE.FDI_RATING_REF) / 100
    + BALANCE.FDI_W_CORRUPTION * (BALANCE.FDI_CORRUPTION_REF - corruption) / 100
    + BALANCE.FDI_W_OPENNESS * (economyDecision(ministries, "politicaIndustrial") - 50) / 50
    + BALANCE.FDI_W_TAX * (NEUTRAL_SOCIEDADES - economyDecision(ministries, "impuestoSociedades")) / 100
    + BALANCE.FDI_W_INCENTIVE * economyDecision(ministries, "incentivosInversion") / 100
    + BALANCE.FDI_W_REGIME * regimeFdiFactor(regimeType);
}

/**
 * Efecto del régimen político sobre la inversión extranjera (SPEC §4.6: "Democracia plena: inversión extranjera +20 %").
 * Sin régimen conocido (estados mínimos, proyecciones sin clasificar) vale 0: no mueve el clima.
 */
export function regimeFdiFactor(regimeType?: string): number {
  if (!regimeType) return 0;
  return (BALANCE.GEOPOLITICS_FOREIGN_INVESTMENT_BY_REGIME as Record<string, number>)[regimeType] ?? 0;
}

/** Índice al que tiende la inversión con el clima actual. */
export function fdiTarget(state: MinistriesOf & Pick<GameState, "officials" | "creditScore">, regimeType?: string): number {
  return clamp(BALANCE.FDI_BASE * fdiClimate(state, regimeType), BALANCE.FDI_MIN, BALANCE.FDI_MAX);
}

/** Próximo índice: recorre FDI_ADJUST de la distancia al objetivo. */
export function nextFdi(current: number, target: number): number {
  return clamp(current + BALANCE.FDI_ADJUST * (target - current), BALANCE.FDI_MIN, BALANCE.FDI_MAX);
}

/** Efecto sobre el PIB (%). */
export const fdiGdpPct = (state: Pick<GameState, "foreignInvestment">): number => 100 * BALANCE.FDI_GDP_EFFECT * fdiDelta(state);

/** Efecto sobre el desempleo (puntos; negativo = baja). */
export const fdiUnemployment = (state: Pick<GameState, "foreignInvestment">): number => -BALANCE.FDI_UNEMPLOYMENT_EFFECT * fdiDelta(state);

/** Remesas de utilidades del mes sobre el nivel inicial (negativas si la inversión cayó bajo el inicial). */
export const monthlyRemittances = (state: Pick<GameState, "foreignInvestment">, monthlyGdp: number): number =>
  BALANCE.FDI_YIELD * fdiDelta(state) * Math.max(0, monthlyGdp);

/** Costo mensual de las exenciones a la inversión (al tesoro). */
export function incentiveCost(ministries: MinistriesOf["ministries"], monthlyGdp: number): number {
  return BALANCE.FDI_INCENTIVE_COST * economyDecision(ministries ?? [], "incentivosInversion") / 100 * Math.max(0, monthlyGdp);
}
