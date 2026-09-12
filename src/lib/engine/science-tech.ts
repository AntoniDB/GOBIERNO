// ─── Ministerio de Ciencia y Tecnología — integración ligera (F5.3, Fase 5) ────
// Octavo y último ministerio de PHASE2.md §4, integración ligera (ver
// balance.ts § "Resto de Fase 2"): produce `engineers` (ya declarado en
// RESOURCE_TYPES desde F3.1) como un segundo productor — el motor ya suma
// producción del mismo tipo de recurso across ministerios
// (`calculateResourceFlows`, resource-balance.ts), así que esta entrada se
// integra sin tocar el perfil de Educación. `vinculacionUniversidades`
// premia la sinergia con Educación (más vínculo, más producción efectiva).

import type { GameState } from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";

function findScienceTechMinistry(state: GameState) {
  return state.ministries.find((m) => m.key === "SCIENCE_TECH" || m.key === "ciencia_tecnologia");
}

function universityLinkage(ministry: ReturnType<typeof findScienceTechMinistry>): number {
  const raw = ministry?.subDecisions?.vinculacionUniversidades;
  return typeof raw === "number" ? raw : 40;
}

/** Producción adicional de `engineers` vía investigación aplicada — segundo productor del mismo recurso que Educación. */
export function calculateEngineerProductionFromScienceTech(state: GameState): number {
  const ministry = findScienceTechMinistry(state);
  if (!ministry) return 0;
  const ministryImpact = getMinistryImpact(state, "ciencia_tecnologia");
  const linkage = universityLinkage(ministry) / 100;
  return Math.max(0, ministryImpact * (0.5 + linkage) * BALANCE.SCIENCE_TECH_ENGINEER_PRODUCTION_FACTOR);
}
