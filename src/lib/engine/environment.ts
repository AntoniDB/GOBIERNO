// ─── Ministerio de Medio Ambiente — integración ligera (F5.3, Fase 5) ──────────
// Quinto ministerio de PHASE2.md §4, con integración deliberadamente más
// liviana que los 7 de la Fase 3 (ver balance.ts § "Resto de Fase 2"):
// conecta a UN indicador existente (Agricultura, F3.6) en vez de un núcleo
// común completo. PHASE2.md §8: "contaminación, emisiones... conectar a
// salud, agricultura, eventos" — se conecta a Agricultura, no a Salud, para
// no tocar el sistema de enfermedades (mucho más sensible y con tests
// extensos que este alcance ligero no justifica arriesgar).

import type { GameState, AgricultureSectorState, EventState } from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";
import { calculateFoodSecurityWithTrade } from "./agriculture";
import type { CrisisDetector } from "./health-crises";

function findEnvironmentMinistry(state: GameState) {
  return state.ministries.find((m) => m.key === "ENVIRONMENT" || m.key === "medio_ambiente");
}

function regulationStrength(ministry: ReturnType<typeof findEnvironmentMinistry>): number {
  const raw = ministry?.subDecisions?.regulacionAmbiental;
  return typeof raw === "number" ? raw : 40; // 40 = valor de siembra por defecto
}

/** Calidad ambiental 0-100: sube con eficiencia ministerial y regulación estricta. */
export function calculateEnvironmentalQuality(state: GameState): number {
  const ministry = findEnvironmentMinistry(state);
  const ministryImpact = getMinistryImpact(state, "medio_ambiente");
  const regulation = regulationStrength(ministry);

  const raw =
    BALANCE.ENVIRONMENT_QUALITY_BASE +
    BALANCE.ENVIRONMENT_QUALITY_EFFICIENCY_FACTOR * ministryImpact +
    BALANCE.ENVIRONMENT_QUALITY_REGULATION_FACTOR * regulation;

  return Math.max(0, Math.min(100, raw));
}

/**
 * Seguridad alimentaria con efecto ambiental: extiende
 * `calculateFoodSecurityWithTrade` (Agricultura, F3.6) con un bono/penalidad
 * por calidad ambiental — mismo patrón de extensión que la cadena de PIB
 * (Sectores → Infraestructura → Geopolítica).
 */
export function calculateFoodSecurityWithEnvironment(state: GameState, sectors?: AgricultureSectorState[]): number {
  const baseFoodSecurity = calculateFoodSecurityWithTrade(state, sectors);
  const quality = calculateEnvironmentalQuality(state);
  const bonus = ((quality - 50) / 50) * BALANCE.ENVIRONMENT_FOOD_SECURITY_FACTOR;
  return Math.max(0, Math.min(100, baseFoodSecurity + bonus));
}

// ─── Crisis: NATURAL_DISASTER (cierra PHASE2.md #8, sept 2026) ──────────────
// Environment era el único de los 9 ministerios sembrados sin ningún
// CrisisDetector propio. Calidad ambiental baja (subinversión sostenida)
// intensifica el riesgo de un desastre natural — efecto inmediato (sin
// duración, mismo criterio que BLACKOUT_CRISIS/BANK_RUN) sobre
// infrastructureLevel de una región RURAL al azar (las más expuestas a
// inundaciones/sequías). Se recupera con AGRICULTURE_IRRIGATION_SYSTEM_
// CONSTRUCTION o el plan nacional de modernización — cierra un loop
// temático con esas LRD.

/**
 * Desastre natural: calidad ambiental por debajo del umbral intensifica el
 * riesgo. Golpea infrastructureLevel de una región RURAL elegida al azar
 * (permanente, como BLACKOUT_CRISIS — se repara con una LRD, no decae solo).
 */
export function detectNaturalDisaster(state: GameState, rng: () => number): EventState[] {
  const quality = calculateEnvironmentalQuality(state);
  if (quality >= BALANCE.NATURAL_DISASTER_QUALITY_THRESHOLD) return [];

  const ruralRegions = (state.regions ?? []).filter((r) => r.type === "RURAL");
  if (ruralRegions.length === 0) return [];

  if (rng() >= BALANCE.NATURAL_DISASTER_BASE_PROB) return [];

  const target = ruralRegions[Math.floor(rng() * ruralRegions.length)];
  target.infrastructureLevel = Math.max(0, target.infrastructureLevel - BALANCE.NATURAL_DISASTER_INFRA_PENALTY);

  return [{
    id: `natural-disaster-${target.id}-${state.currentYear}-${state.currentMonth}`,
    type: "NATURAL_DISASTER",
    severity: Math.round(100 - quality),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Desastre natural en ${target.name}: la degradación ambiental sostenida agravó una inundación/sequía que dañó infraestructura rural. La región requiere reconstrucción.`,
    effectsApplied: { regionId: target.id, infraPenalty: BALANCE.NATURAL_DISASTER_INFRA_PENALTY },
    resolvedAt: null,
  }];
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const ENVIRONMENT_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "NATURAL_DISASTER",
    notificationType: "crisis",
    notificationTitle: "Desastre natural",
    detect: (state, rng) => detectNaturalDisaster(state, rng),
  },
];
