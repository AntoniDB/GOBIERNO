// ─── Ministerio de Cultura — integración ligera (F5.3, Fase 5) ─────────────────
// Séptimo ministerio de PHASE2.md §4, integración ligera (ver balance.ts §
// "Resto de Fase 2"): la inversión cultural actúa como pluralismo blando,
// tocando `regimeMetrics.politicalPluralism` directamente — campo
// acumulativo vía deltas, mismo patrón seguro que
// `applyDrugPolicyRegimePressure` (security.ts, F3.3). Deliberadamente NO
// se envuelve `calculateGeneralApproval`: se usa en múltiples puntos
// sensibles de `turn.ts` (mociones de censura, resultado electoral) —
// demasiado riesgo para una sesión de alcance ligero.

import type { GameState } from "./types";
import { BALANCE } from "../balance";

function findCultureMinistry(state: GameState) {
  return state.ministries.find((m) => m.key === "CULTURE" || m.key === "cultura");
}

function culturalInvestment(ministry: ReturnType<typeof findCultureMinistry>): number {
  const raw = ministry?.subDecisions?.inversionCultural;
  return typeof raw === "number" ? raw : 30;
}

/**
 * Presión mensual de la inversión cultural sobre el pluralismo político.
 * Inversión alta y sostenida fomenta voces diversas (pluralismo blando);
 * desinversión sostenida lo erosiona levemente.
 */
export function applyCulturalInvestmentRegimePressure(state: GameState): void {
  const ministry = findCultureMinistry(state);
  const investment = culturalInvestment(ministry);

  if (investment >= BALANCE.CULTURE_INVESTMENT_THRESHOLD) {
    state.regimeMetrics.politicalPluralism = Math.min(
      100,
      state.regimeMetrics.politicalPluralism + BALANCE.CULTURE_PLURALISM_BONUS,
    );
  } else if (investment < BALANCE.CULTURE_DISINVESTMENT_THRESHOLD) {
    state.regimeMetrics.politicalPluralism = Math.max(
      0,
      state.regimeMetrics.politicalPluralism + BALANCE.CULTURE_PLURALISM_PENALTY,
    );
  }
}
