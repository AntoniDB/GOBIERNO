// ─── Producción industrial (Economía, Fase 4: entrega A) ───
// Economía produce `industrial_output` y Salud, Defensa y Agricultura lo consumen (equipamiento, maquinaria,
// insumos). Es un recurso de FLUJO como los profesionales médicos de Salud: no se acumula en stock; cada mes se
// compara la oferta con la demanda y la razón mueve la eficiencia de los consumidores (ver BALANCE.md,
// "Producción industrial"):
//   razón = INDUSTRY_SUPPLY_FACTOR × (eficiencia Economía / referencia) × protección
//           / Σ (presupuesto% del consumidor / 100 × INDUSTRY_DEMAND_SHARE)
// El PIB y la recaudación se cancelan (oferta y demanda escalan igual con ellos): la razón depende solo de la
// eficiencia de Economía, de la política industrial y de los presupuestos de los consumidores. Eso evita el círculo
// PIB → exportaciones → PIB y permite usar la razón dentro de calculateGDP.

import { BALANCE, SUB_DECISION_EFFECTS } from "../balance";
import type { MinistryState } from "./types";

type MinistryLike = Pick<MinistryState, "key" | "subDecisions"> & Partial<Pick<MinistryState, "efficiency" | "budgetPercent">>;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Ministerios que consumen producción industrial. */
export const INDUSTRY_CONSUMERS = Object.keys(BALANCE.INDUSTRY_DEMAND_SHARE);

const NEUTRAL_POLICY = SUB_DECISION_EFFECTS.ECONOMY.politicaIndustrial.neutral as number;

/** Protección industrial: 1 con la política inicial, más con proteccionismo (0) y menos con apertura total (100). */
export function industryProtection(ministries: readonly MinistryLike[]): number {
  const value = ministries.find((m) => m.key === "ECONOMY" || m.key === "economia")?.subDecisions?.politicaIndustrial;
  const policy = typeof value === "number" && Number.isFinite(value) ? clamp(value, 0, 100) : NEUTRAL_POLICY;
  return 1 + BALANCE.INDUSTRY_PROTECTION_EFFECT * (50 - policy) / 50;
}

/** Oferta industrial en unidades de PIB mensual (PIB/12 × esto = producción del mes). `supplyBoost` = parques industriales (economy-projects.ts), 1 sin obras. */
export function industrySupplyShare(ministries: readonly MinistryLike[], supplyBoost = 1): number {
  const eco = ministries.find((m) => m.key === "ECONOMY" || m.key === "economia");
  const efficiency = eco?.efficiency ?? BALANCE.EXPORT_REFERENCE_EFFICIENCY;
  return BALANCE.INDUSTRY_SUPPLY_FACTOR * (Math.max(0, efficiency) / BALANCE.EXPORT_REFERENCE_EFFICIENCY) * industryProtection(ministries) * supplyBoost;
}

/** Demanda industrial en unidades de PIB mensual: Σ presupuesto del consumidor × su participación. */
export function industryDemandShare(ministries: readonly MinistryLike[]): number {
  let demand = 0;
  for (const m of ministries) {
    const share = BALANCE.INDUSTRY_DEMAND_SHARE[m.key];
    if (share !== undefined) demand += (Math.max(0, m.budgetPercent ?? 0) / 100) * share;
  }
  return demand;
}

/** Centro de la banda neutral: la razón que se usa cuando no hay datos. */
const NEUTRAL_RATIO = (BALANCE.INDUSTRY_BAND_LOW + BALANCE.INDUSTRY_BAND_HIGH) / 2;

/**
 * Razón oferta/demanda. Sin ministerios o sin demanda (estados mínimos de tests, partidas viejas) vale el
 * centro de la banda neutral: ni bono ni penalización.
 */
export function industryRatio(ministries: readonly MinistryLike[], supplyBoost = 1): number {
  if (ministries.length === 0) return NEUTRAL_RATIO;
  const demand = industryDemandShare(ministries);
  if (demand <= 0) return NEUTRAL_RATIO;
  return industrySupplyShare(ministries, supplyBoost) / demand;
}

/** Desviación de la razón respecto de la banda neutral: negativa bajo la banda, positiva sobre ella, 0 dentro. */
export function industryDeviation(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0;
  if (ratio < BALANCE.INDUSTRY_BAND_LOW) return ratio - BALANCE.INDUSTRY_BAND_LOW;
  if (ratio > BALANCE.INDUSTRY_BAND_HIGH) return ratio - BALANCE.INDUSTRY_BAND_HIGH;
  return 0;
}

/**
 * Factor sobre la eficiencia de un ministerio consumidor:
 *  - razón < 1: razón^INDUSTRY_DEFICIT_EXPONENT, con piso RESOURCE_EFFICIENCY_FLOOR (falta equipamiento);
 *  - dentro de la banda neutral [BAND_LOW, BAND_HIGH]: 1 (el equilibrio inicial no se mueve);
 *  - razón > BAND_HIGH: 1 + CAP × (1 − exp(−(razón − BAND_HIGH)/X)) (excedente con rendimientos decrecientes).
 */
export function industryFactor(ratio: number): number {
  if (!Number.isFinite(ratio)) return 1;
  if (ratio < BALANCE.INDUSTRY_BAND_LOW) return Math.max(BALANCE.RESOURCE_EFFICIENCY_FLOOR, Math.pow(Math.max(0, ratio), BALANCE.INDUSTRY_DEFICIT_EXPONENT));
  if (ratio <= BALANCE.INDUSTRY_BAND_HIGH) return 1;
  return 1 + BALANCE.INDUSTRY_SURPLUS_BONUS_CAP * (1 - Math.exp(-(ratio - BALANCE.INDUSTRY_BAND_HIGH) / BALANCE.INDUSTRY_SURPLUS_X));
}

/** Efecto sobre la competitividad exportadora: 1 dentro de la banda neutral; ±INDUSTRY_EXPORT_EFFECT por punto de razón fuera de ella. */
export function industryExportEffect(ministries: readonly MinistryLike[], supplyBoost = 1): number {
  const ratio = clamp(industryRatio(ministries, supplyBoost), 0.5, 1.5);
  return Math.max(0, 1 + BALANCE.INDUSTRY_EXPORT_EFFECT * industryDeviation(ratio));
}

/**
 * Aplica el factor industrial a la eficiencia de Salud, Defensa y Agricultura (paso 5b del turno, después de
 * calcular las eficiencias). Muta los ministerios. Devuelve la razón usada.
 */
export function applyIndustrialSupply(ministries: MinistryState[], supplyBoost = 1): number {
  const ratio = industryRatio(ministries, supplyBoost);
  const factor = industryFactor(ratio);
  if (factor !== 1) {
    for (const m of ministries) {
      if (BALANCE.INDUSTRY_DEMAND_SHARE[m.key] !== undefined) m.efficiency = Math.round(m.efficiency * factor * 100) / 100;
    }
  }
  return ratio;
}
