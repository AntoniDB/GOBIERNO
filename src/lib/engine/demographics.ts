// ─── Demografía detallada (PHASE2.md §6) ───────────────────────────────────────
// Único ítem de PHASE2.md que requiere un modelo nuevo (`PopulationSegment`,
// migración) en vez de reutilizar algo ya sembrado — quedó fuera de alcance
// de F5.3 por tamaño (5 ministerios de una vez ya era suficiente para esa
// sesión). Catálogo de 3 tramos etarios (CHILDREN 0-14/WORKING_AGE 15-64/
// ELDERLY 65+) que mapea con los grupos de `SocialProgramCoverage` (F3.7):
// CHILDREN/ELDERLY, conectando Salud y Desarrollo Social como pide PHASE2.md.
//
// Sin ministerio propio: es una mecánica automática, sin panel de
// decisiones, mismo espíritu que `Country`/`geopolitics.ts` (F5.2).
//
// `updatePopulationSegments` NO usa el patrón "drift hacia fórmula" de la
// Fase 3 — ningún programa toca este catálogo directamente en PASO 4c, es
// un flujo demográfico autocontenido: envejecimiento entre tramos +
// nacimientos + muertes, cada mes, con renormalización a 100%. La tasa de
// transición ENTRE tramos (1/años-en-el-tramo) ya es la pacing mechanism
// natural — no hace falta un mecanismo de convergencia adicional.
//
// Fuera de alcance deliberado: modificar `state.population` real
// (crecimiento/decrecimiento poblacional efectivo cambiaría el escalado de
// TODO el motor — REFERENCE_POPULATION, demandPerCapita, etc. — demasiado
// riesgo estructural). Este catálogo es descriptivo/analítico y alimenta
// `calculateLifeExpectancyWithDemographics`, no reemplaza `state.population`.

import type { GameState, PopulationSegmentState } from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact, calculateLifeExpectancy } from "./indicators";

const AGE_GROUPS: PopulationSegmentState["ageGroup"][] = ["CHILDREN", "WORKING_AGE", "ELDERLY"];

function coverageFor(state: GameState, group: "CHILDREN" | "ELDERLY"): number {
  const coverage = (state.socialProgramCoverages ?? []).find((c) => c.group === group);
  return coverage?.coverageRate ?? 0;
}

/** Tasa de natalidad anual (por mil habitantes en edad de trabajar): sube con eficiencia de Salud y cobertura de programas para la niñez. */
export function calculateBirthRate(state: GameState): number {
  const healthImpact = getMinistryImpact(state, "salud");
  const childCoverage = coverageFor(state, "CHILDREN");

  const raw =
    BALANCE.DEMOGRAPHICS_BIRTH_RATE_BASE +
    BALANCE.DEMOGRAPHICS_BIRTH_RATE_HEALTH_FACTOR * healthImpact +
    BALANCE.DEMOGRAPHICS_BIRTH_RATE_CHILD_COVERAGE_FACTOR * childCoverage;

  return Math.max(0, raw);
}

/** Tasa de mortalidad anual (por mil) de un tramo etario: baja con eficiencia de Salud y, en CHILDREN/ELDERLY, con la cobertura de Desarrollo Social de ese grupo. */
export function calculateDeathRate(state: GameState, ageGroup: PopulationSegmentState["ageGroup"]): number {
  const healthImpact = getMinistryImpact(state, "salud");

  let base: number;
  let coverage = 0;
  if (ageGroup === "CHILDREN") {
    base = BALANCE.DEMOGRAPHICS_CHILDREN_DEATH_RATE_BASE;
    coverage = coverageFor(state, "CHILDREN");
  } else if (ageGroup === "ELDERLY") {
    base = BALANCE.DEMOGRAPHICS_ELDERLY_DEATH_RATE_BASE;
    coverage = coverageFor(state, "ELDERLY");
  } else {
    base = BALANCE.DEMOGRAPHICS_WORKING_AGE_DEATH_RATE_BASE;
  }

  const raw =
    base -
    BALANCE.DEMOGRAPHICS_DEATH_RATE_HEALTH_FACTOR * healthImpact -
    BALANCE.DEMOGRAPHICS_DEATH_RATE_COVERAGE_FACTOR * coverage;

  return Math.max(0.5, raw);
}

/**
 * Recalcula el catálogo completo de tramos etarios: aplica el flujo
 * demográfico mensual (envejecimiento entre tramos + nacimientos + muertes)
 * y renormaliza a 100%. Determinista y puro — mismos insumos, mismo
 * resultado.
 */
export function updatePopulationSegments(state: GameState): PopulationSegmentState[] {
  const existing = new Map((state.populationSegments ?? []).map((s) => [s.ageGroup, s]));

  const children = existing.get("CHILDREN")?.populationPercent ?? 25;
  const workingAge = existing.get("WORKING_AGE")?.populationPercent ?? 60;
  const elderly = existing.get("ELDERLY")?.populationPercent ?? 15;

  const birthRate = calculateBirthRate(state);
  const childrenDeathRate = calculateDeathRate(state, "CHILDREN");
  const workingAgeDeathRate = calculateDeathRate(state, "WORKING_AGE");
  const elderlyDeathRate = calculateDeathRate(state, "ELDERLY");

  const childToWorkingRate = 1 / (BALANCE.DEMOGRAPHICS_CHILDHOOD_YEARS * 12);
  const workingToElderlyRate = 1 / (BALANCE.DEMOGRAPHICS_WORKING_AGE_YEARS * 12);

  const childrenAgingOut = children * childToWorkingRate;
  const workingAgingOut = workingAge * workingToElderlyRate;

  const births = (birthRate / 1000 / 12) * workingAge;
  const childrenDeaths = children * (childrenDeathRate / 1000 / 12);
  const workingDeaths = workingAge * (workingAgeDeathRate / 1000 / 12);
  const elderlyDeaths = elderly * (elderlyDeathRate / 1000 / 12);

  let newChildren = Math.max(0, children - childrenAgingOut - childrenDeaths + births);
  let newWorking = Math.max(0, workingAge + childrenAgingOut - workingAgingOut - workingDeaths);
  let newElderly = Math.max(0, elderly + workingAgingOut - elderlyDeaths);

  const total = newChildren + newWorking + newElderly;
  if (total > 0) {
    newChildren = (newChildren / total) * 100;
    newWorking = (newWorking / total) * 100;
    newElderly = (newElderly / total) * 100;
  }

  const targets: Record<PopulationSegmentState["ageGroup"], { populationPercent: number; deathRate: number }> = {
    CHILDREN: { populationPercent: newChildren, deathRate: childrenDeathRate },
    WORKING_AGE: { populationPercent: newWorking, deathRate: workingAgeDeathRate },
    ELDERLY: { populationPercent: newElderly, deathRate: elderlyDeathRate },
  };

  return AGE_GROUPS.map((ageGroup) => {
    const prev = existing.get(ageGroup);
    const target = targets[ageGroup];
    return {
      id: prev?.id ?? `population-segment-${ageGroup}`,
      ageGroup,
      populationPercent: Math.round(target.populationPercent * 100) / 100,
      birthRate: Math.round(birthRate * 100) / 100,
      deathRate: Math.round(target.deathRate * 100) / 100,
    };
  });
}

/** Mortalidad ponderada por tramo etario (por mil), proxy de calidad demográfica general. */
export function calculateWeightedDeathRate(segments: PopulationSegmentState[]): number {
  if (segments.length === 0) return BALANCE.DEMOGRAPHICS_LE_BASELINE_WEIGHTED_DEATH_RATE;
  return segments.reduce((acc, s) => acc + (s.populationPercent / 100) * s.deathRate, 0);
}

/**
 * Esperanza de vida con calidad demográfica: extiende `calculateLifeExpectancy`
 * (legacy, indicators.ts) — mismo patrón de cadena de wrappers que PIB/
 * seguridad alimentaria/desempleo. Una mortalidad ponderada por encima del
 * baseline implícito resta esperanza de vida; por debajo (mejor calidad
 * demográfica), la suma.
 */
export function calculateLifeExpectancyWithDemographics(state: GameState, segments?: PopulationSegmentState[]): number {
  const baseLifeExpectancy = calculateLifeExpectancy(state);
  const weightedDeathRate = calculateWeightedDeathRate(segments ?? state.populationSegments ?? []);
  const adjustment = (BALANCE.DEMOGRAPHICS_LE_BASELINE_WEIGHTED_DEATH_RATE - weightedDeathRate) * BALANCE.DEMOGRAPHICS_LE_FACTOR;

  return Math.max(0, baseLifeExpectancy + adjustment);
}
