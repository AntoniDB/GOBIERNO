// ─── Ministerio de Trabajo — integración ligera (F5.3, Fase 5) ─────────────────
// Sexto ministerio de PHASE2.md §4, integración ligera (ver balance.ts §
// "Resto de Fase 2"): conecta a UN indicador existente — extiende
// `calculateUnemployment` (legacy, indicators.ts) igual que Agricultura
// extendió `calculateFoodSecurity` en F3.6.

import type { GameState } from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact, calculateUnemployment } from "./indicators";

function findLaborMinistry(state: GameState) {
  return state.ministries.find((m) => m.key === "LABOR" || m.key === "trabajo");
}

function trainingInvestment(ministry: ReturnType<typeof findLaborMinistry>): number {
  const raw = ministry?.subDecisions?.inversionCapacitacion;
  return typeof raw === "number" ? raw : 40;
}

function regulationRigidity(ministry: ReturnType<typeof findLaborMinistry>): number {
  const raw = ministry?.subDecisions?.regulacionLaboral;
  return typeof raw === "number" ? raw : 50; // 0 = flexible, 100 = protector/rigido
}

/**
 * Desempleo con efecto del Ministerio de Trabajo: extiende
 * `calculateUnemployment` (legacy) — la capacitación mejora la
 * empleabilidad real (baja desempleo); una regulación muy protectora
 * rigidiza el mercado y lo sube un poco, tensión real entre protección
 * laboral y flexibilidad de contratación.
 */
export function calculateUnemploymentWithLabor(state: GameState): number {
  const baseUnemployment = calculateUnemployment(state);
  const ministry = findLaborMinistry(state);
  const ministryImpact = getMinistryImpact(state, "trabajo");
  const training = trainingInvestment(ministry) / 100;
  const rigidity = regulationRigidity(ministry) / 100;

  const adjustment =
    -BALANCE.LABOR_UNEMPLOYMENT_EFFICIENCY_FACTOR * ministryImpact -
    BALANCE.LABOR_TRAINING_UNEMPLOYMENT_REDUCTION * training +
    BALANCE.LABOR_REGULATION_RIGIDITY_PENALTY * rigidity;

  return Math.max(2, Math.min(50, baseUnemployment + adjustment));
}
