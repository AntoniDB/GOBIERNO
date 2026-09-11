// ─── Decisiones bloqueantes ante crisis (F2.1, SPEC §7.10) ───────────────────
// "Hay un brote de epidemia, ¿declarás cuarentena nacional?" — a diferencia
// de un Event pasivo (que se resuelve solo y solo se lee en notificaciones),
// una PendingDecision bloquea advanceMonth hasta que el jugador elige una
// opcion del catalogo CRISIS_DECISIONS (balance.ts).
//
// Funciones puras. La orquestacion (PASO 11e) esta en turn.ts; la
// persistencia y el bloqueo de advanceMonth estan en app/actions/turn.ts.

import type { EventState, PendingDecisionState, RegimeMetricsState } from "./types";
import { CRISIS_DECISIONS, type DecisionOption } from "../balance";

/**
 * Revisa los eventos generados este mes y crea una PendingDecisionState por
 * cada uno cuyo tipo tenga entrada en CRISIS_DECISIONS. No distingue que
 * sistema genero el evento (CRISIS_DETECTORS de health-crises.ts o el
 * sistema general de events.ts) — cualquier EventType puede bloquear con
 * solo añadirse al catalogo.
 */
export function detectNewPendingDecisions(
  events: EventState[],
): PendingDecisionState[] {
  const out: PendingDecisionState[] = [];
  for (const ev of events) {
    const spec = CRISIS_DECISIONS[ev.type];
    if (!spec) continue;
    out.push({
      id: `decision-${ev.type}-${ev.id}`,
      decisionKey: spec.decisionKey,
      eventType: ev.type,
      // Reutiliza la descripcion ya interpolada del evento (nombres de
      // enfermedad/region ya resueltos por el detector) en vez de mantener
      // una segunda plantilla que duplicaria ese lookup.
      context: {
        eventDescription: ev.description,
        eventSeverity: ev.severity,
      },
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      chosenOptionKey: null,
    });
  }
  return out;
}

/** Busca una opcion por decisionKey + optionKey. Null si no existe (input invalido). */
export function findDecisionOption(
  decisionKey: string,
  optionKey: string,
): DecisionOption | null {
  const spec = Object.values(CRISIS_DECISIONS).find((s) => s.decisionKey === decisionKey);
  if (!spec) return null;
  return spec.options.find((o) => o.key === optionKey) ?? null;
}

/**
 * Aplica los efectos numericos de una opcion elegida sobre metricas de
 * regimen y tesoreria. Pura: devuelve los nuevos valores, no muta los
 * parametros. Clampa metricas de regimen a [0, 100].
 */
export function applyDecisionOptionEffects(
  regimeMetrics: RegimeMetricsState,
  treasury: number,
  option: DecisionOption,
): { regimeMetrics: RegimeMetricsState; treasury: number } {
  const newMetrics = { ...regimeMetrics };
  if (option.effects.regimeMetrics) {
    for (const [key, delta] of Object.entries(option.effects.regimeMetrics)) {
      const k = key as keyof RegimeMetricsState;
      newMetrics[k] = Math.max(0, Math.min(100, newMetrics[k] + (delta ?? 0)));
    }
  }
  const newTreasury = treasury + (option.effects.treasuryDelta ?? 0);
  return { regimeMetrics: newMetrics, treasury: newTreasury };
}
