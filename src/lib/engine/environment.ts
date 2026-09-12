// ─── Ministerio de Medio Ambiente — integración ligera (F5.3, Fase 5) ──────────
// Quinto ministerio de PHASE2.md §4, con integración deliberadamente más
// liviana que los 7 de la Fase 3 (ver balance.ts § "Resto de Fase 2"):
// conecta a UN indicador existente (Agricultura, F3.6) en vez de un núcleo
// común completo. PHASE2.md §8: "contaminación, emisiones... conectar a
// salud, agricultura, eventos" — se conecta a Agricultura, no a Salud, para
// no tocar el sistema de enfermedades (mucho más sensible y con tests
// extensos que este alcance ligero no justifica arriesgar).

import type { GameState, AgricultureSectorState } from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";
import { calculateFoodSecurityWithTrade } from "./agriculture";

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
