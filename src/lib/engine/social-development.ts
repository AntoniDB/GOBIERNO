// ─── Ministerio de Desarrollo Social — núcleo común (F3.7, Fase 3) ─────────────
// Séptimo y último ministerio de la Fase 3. Las 4 piezas del núcleo común:
//
//  1. Catálogo propio — SocialProgramCoverage (CHILDREN/ELDERLY/WOMEN, 1:1
//     con las 3 sub-decisiones de prioridad demográfica), sustituye el uso
//     inerte de focalizacion/prioridadNinos/prioridadAdultosMayores/
//     prioridadMujeres. Tensión "focalización vs universalidad" real (SPEC
//     §4.1): universal (focalizacion alta, ver UI: rightLabel="Universal")
//     amplía coverageRate pero diluye effectivenessRate por persona;
//     focalizado (focalizacion baja, leftLabel="Focalizado") hace lo
//     opuesto — clásico trade-off de política social.
//  2. Programas — CHILD_WELFARE_PROGRAM, ELDERLY_PENSION_PROGRAM,
//     WOMEN_EMPOWERMENT_PROGRAM.
//  3. Recursos cross-ministry — Desarrollo Social CONSUME `engineers`
//     (producido por Educación desde F3.1, sin consumidor hasta ahora):
//     construcción/mantenimiento de infraestructura social.
//  4. Crisis — WELFARE_FRAUD_SCANDAL, MARGINALIZED_GROUP_PROTEST.
//
// coverageRate/effectivenessRate usan DRIFT desde el día 1 (lección del
// bugfix de F3.1/F3.2, ver EDUCATION_CATALOG_DRIFT_RATE en balance.ts).
//
// calculatePovertyWithSocialPrograms extiende `calculatePoverty` (legacy,
// indicators.ts — ya lee getMinistryImpact("desarrollo_social"), pero
// ignoraba las sub-decisiones) con un segundo término derivado del
// catálogo, mismo patrón que calculateFoodSecurityWithTrade en Agricultura.
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import type {
  GameState,
  SocialProgramCoverageState,
  MinistryState,
  EventState,
} from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact, calculatePoverty } from "./indicators";
import type { CrisisDetector } from "./health-crises";

const GROUPS: SocialProgramCoverageState["group"][] = ["CHILDREN", "ELDERLY", "WOMEN"];

const PRIORITY_KEY: Record<SocialProgramCoverageState["group"], string> = {
  CHILDREN: "prioridadNinos",
  ELDERLY: "prioridadAdultosMayores",
  WOMEN: "prioridadMujeres",
};

function findSocialMinistry(state: GameState): MinistryState | undefined {
  return state.ministries.find((m) => m.key === "SOCIAL_DEVELOPMENT" || m.key === "desarrollo_social");
}

function universality(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.focalizacion;
  return typeof raw === "number" ? raw : 50; // 0 = focalizado, 100 = universal
}

function groupPriority(ministry: MinistryState | undefined, group: SocialProgramCoverageState["group"]): number {
  const raw = ministry?.subDecisions?.[PRIORITY_KEY[group]];
  return typeof raw === "number" ? raw : 25; // 25 = valor de siembra por defecto
}

function findCoverage(state: GameState, group: SocialProgramCoverageState["group"]): SocialProgramCoverageState | undefined {
  return (state.socialProgramCoverages ?? []).find((c) => c.group === group);
}

/** Penalidad temporal activa sobre un grupo/todos los grupos, por fraude o protesta este mes. */
function activeCoveragePenalty(state: GameState, group: SocialProgramCoverageState["group"]): number {
  let penalty = 0;
  for (const ev of state.events) {
    if (ev.resolvedAt) continue;
    const fx = ev.effectsApplied as Record<string, unknown>;
    if (ev.type === "WELFARE_FRAUD_SCANDAL" && (fx.remainingMonths as number) > 0) {
      penalty += (fx.coveragePenalty as number) ?? 0;
    }
  }
  return penalty;
}

function activeEffectivenessPenalty(state: GameState, group: SocialProgramCoverageState["group"]): number {
  let penalty = 0;
  for (const ev of state.events) {
    if (ev.resolvedAt) continue;
    const fx = ev.effectsApplied as Record<string, unknown>;
    if (ev.type === "MARGINALIZED_GROUP_PROTEST" && fx.group === group && (fx.remainingMonths as number) > 0) {
      penalty += (fx.effectivenessPenalty as number) ?? 0;
    }
  }
  return penalty;
}

/** Cobertura objetivo de un grupo (0-100): sube con su prioridad y con universalidad (focalización alta). */
export function calculateGroupCoverage(state: GameState, group: SocialProgramCoverageState["group"], penalty = 0): number {
  const ministry = findSocialMinistry(state);
  const ministryImpact = getMinistryImpact(state, "desarrollo_social");
  const priority = groupPriority(ministry, group);
  const universal = universality(ministry);

  const raw =
    BALANCE.SOCIAL_COVERAGE_BASE +
    BALANCE.SOCIAL_COVERAGE_EFFICIENCY_FACTOR * ministryImpact * (priority / 100) +
    BALANCE.SOCIAL_COVERAGE_UNIVERSAL_BONUS * universal;

  return Math.max(0, Math.min(100, raw - penalty));
}

/** Efectividad objetivo de un grupo (0-100): sube con la eficiencia ministerial y con focalización (universalidad baja). */
export function calculateGroupEffectiveness(state: GameState, group: SocialProgramCoverageState["group"], penalty = 0): number {
  const ministry = findSocialMinistry(state);
  const ministryImpact = getMinistryImpact(state, "desarrollo_social");
  const targeting = 100 - universality(ministry);

  const raw =
    BALANCE.SOCIAL_EFFECTIVENESS_BASE +
    BALANCE.SOCIAL_EFFECTIVENESS_EFFICIENCY_FACTOR * ministryImpact +
    BALANCE.SOCIAL_EFFECTIVENESS_TARGETING_BONUS * targeting;

  return Math.max(0, Math.min(100, raw - penalty));
}

/**
 * Recalcula el catálogo completo de cobertura por grupo demográfico.
 * coverageRate/effectivenessRate CONVERGEN (drift) hacia el objetivo de
 * fórmula en vez de saltar de golpe — ver SOCIAL_CATALOG_DRIFT_RATE.
 */
export function updateSocialProgramCoverages(state: GameState): SocialProgramCoverageState[] {
  const existing = new Map((state.socialProgramCoverages ?? []).map((c) => [c.group, c]));
  const rate = BALANCE.SOCIAL_CATALOG_DRIFT_RATE;

  return GROUPS.map((group) => {
    const prev = existing.get(group);

    const targetCoverage = calculateGroupCoverage(state, group, activeCoveragePenalty(state, group));
    const coverageRate =
      prev?.coverageRate === undefined ? targetCoverage : prev.coverageRate + (targetCoverage - prev.coverageRate) * rate;

    const targetEffectiveness = calculateGroupEffectiveness(state, group, activeEffectivenessPenalty(state, group));
    const effectivenessRate =
      prev?.effectivenessRate === undefined
        ? targetEffectiveness
        : prev.effectivenessRate + (targetEffectiveness - prev.effectivenessRate) * rate;

    return {
      id: prev?.id ?? `social-coverage-${group}`,
      group,
      coverageRate: Math.round(coverageRate * 100) / 100,
      effectivenessRate: Math.round(effectivenessRate * 100) / 100,
    };
  });
}

/**
 * Pobreza con impacto real de programas sociales: extiende `calculatePoverty`
 * (legacy, ya lee la eficiencia ministerial pero ignoraba focalización/
 * prioridad) con un segundo término derivado del catálogo — mismo patrón
 * que `calculateFoodSecurityWithTrade` en Agricultura.
 */
export function calculatePovertyWithSocialPrograms(state: GameState, coverages?: SocialProgramCoverageState[]): number {
  const basePoverty = calculatePoverty(state);
  const resolvedCoverages = coverages ?? state.socialProgramCoverages ?? [];

  if (resolvedCoverages.length === 0) return basePoverty;

  const avgImpact =
    resolvedCoverages.reduce((acc, c) => acc + (c.coverageRate / 100) * (c.effectivenessRate / 100), 0) / resolvedCoverages.length;

  return Math.max(0, Math.min(100, basePoverty - BALANCE.SOCIAL_POVERTY_REDUCTION_FACTOR * avgImpact * 100));
}

// ─── Recurso cross-ministry: consumo de engineers ──────────────────────────

/** Demanda de `engineers`: infraestructura social (centros comunitarios, guarderías, centros de día), proporcional a la cobertura total. */
export function calculateEngineersDemand(state: GameState): number {
  const ministry = findSocialMinistry(state);
  if (!ministry) return 0;
  const totalCoverage = (state.socialProgramCoverages ?? []).reduce((acc, c) => acc + c.coverageRate, 0);
  return Math.max(0, totalCoverage * BALANCE.SOCIAL_ENGINEERS_DEMAND_FACTOR);
}

// ─── Programas: CHILD_WELFARE_PROGRAM, ELDERLY_PENSION_PROGRAM, WOMEN_EMPOWERMENT_PROGRAM ──

/** Programa de bienestar infantil: sube coverageRate de CHILDREN hacia un máximo. */
export function applyChildWelfareProgram(state: GameState): void {
  const coverage = findCoverage(state, "CHILDREN");
  if (!coverage) return;
  coverage.coverageRate = Math.min(BALANCE.CHILD_WELFARE_COVERAGE_MAX, coverage.coverageRate + BALANCE.CHILD_WELFARE_COVERAGE_INCREASE);
}

/** Programa de pensiones para adultos mayores: sube coverageRate de ELDERLY hacia un máximo. */
export function applyElderlyPensionProgram(state: GameState): void {
  const coverage = findCoverage(state, "ELDERLY");
  if (!coverage) return;
  coverage.coverageRate = Math.min(BALANCE.ELDERLY_PENSION_COVERAGE_MAX, coverage.coverageRate + BALANCE.ELDERLY_PENSION_COVERAGE_INCREASE);
}

/** Programa de empoderamiento de mujeres: sube coverageRate de WOMEN hacia un máximo. */
export function applyWomenEmpowermentProgram(state: GameState): void {
  const coverage = findCoverage(state, "WOMEN");
  if (!coverage) return;
  coverage.coverageRate = Math.min(BALANCE.WOMEN_EMPOWERMENT_COVERAGE_MAX, coverage.coverageRate + BALANCE.WOMEN_EMPOWERMENT_COVERAGE_INCREASE);
}

// ─── Crisis: WELFARE_FRAUD_SCANDAL y MARGINALIZED_GROUP_PROTEST ────────────

/**
 * Escándalo de fraude en programas sociales: corrupción interna alta +
 * efectividad promedio baja (fondos que no llegan). Penaliza coverageRate
 * de los 3 grupos temporalmente y presiona transparencia de inmediato
 * (regimeMetrics, campo acumulativo — mismo patrón que IMPUNITY_SCANDAL).
 */
export function detectWelfareFraudScandal(state: GameState, rng: () => number): EventState[] {
  const ministry = findSocialMinistry(state);
  if ((ministry?.internalCorruption ?? 0) < BALANCE.WELFARE_FRAUD_CORRUPTION_THRESHOLD) return [];

  const coverages = state.socialProgramCoverages ?? [];
  if (coverages.length === 0) return [];
  const avgEffectiveness = coverages.reduce((acc, c) => acc + c.effectivenessRate, 0) / coverages.length;
  if (avgEffectiveness >= BALANCE.WELFARE_FRAUD_EFFECTIVENESS_THRESHOLD) return [];

  if (rng() >= BALANCE.WELFARE_FRAUD_BASE_PROB) return [];

  state.regimeMetrics.transparency = Math.max(0, state.regimeMetrics.transparency + BALANCE.WELFARE_FRAUD_TRANSPARENCY_PENALTY);

  return [{
    id: `welfare-fraud-${state.currentYear}-${state.currentMonth}`,
    type: "WELFARE_FRAUD_SCANDAL",
    severity: Math.round(100 - avgEffectiveness),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Escándalo de fraude en programas sociales: una investigación revela que buena parte de los fondos destinados a los sectores vulnerables fue desviada. Los programas quedan bajo escrutinio.`,
    effectsApplied: {
      coveragePenalty: BALANCE.WELFARE_FRAUD_COVERAGE_PENALTY,
      durationMonths: BALANCE.WELFARE_FRAUD_DURATION_MONTHS,
      remainingMonths: BALANCE.WELFARE_FRAUD_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Decrementa la duración de escándalos de fraude activos; resuelve al llegar a 0. */
export function applyWelfareFraudScandalEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "WELFARE_FRAUD_SCANDAL" && !e.resolvedAt);
  for (const ev of active) {
    const fx = ev.effectsApplied as Record<string, unknown>;
    const remaining = (fx.remainingMonths as number) ?? 0;
    fx.remainingMonths = remaining - 1;
    if ((fx.remainingMonths as number) <= 0) {
      ev.resolvedAt = `${state.currentYear}-${state.currentMonth}`;
    }
  }
}

/**
 * Protesta de grupo marginado: el grupo con peor cobertura sostenida +
 * pobreza nacional alta. Penaliza effectivenessRate de ese grupo
 * temporalmente (el aparato estatal desvía recursos a contener la
 * protesta), mismo patrón que TEACHER_STRIKE (afecta al peor).
 */
export function detectMarginalizedGroupProtest(state: GameState, rng: () => number): EventState[] {
  if (state.povertyRate < BALANCE.MARGINALIZED_GROUP_PROTEST_POVERTY_THRESHOLD) return [];

  const worst = [...(state.socialProgramCoverages ?? [])].sort((a, b) => a.coverageRate - b.coverageRate)[0];
  if (!worst || worst.coverageRate >= BALANCE.MARGINALIZED_GROUP_PROTEST_COVERAGE_THRESHOLD) return [];

  if (rng() >= BALANCE.MARGINALIZED_GROUP_PROTEST_BASE_PROB) return [];

  return [{
    id: `marginalized-protest-${state.currentYear}-${state.currentMonth}`,
    type: "MARGINALIZED_GROUP_PROTEST",
    severity: Math.round(100 - worst.coverageRate),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Protesta social: el grupo ${worst.group.toLowerCase()}, con la cobertura más baja del país, se moviliza para exigir atención estatal. El gobierno desvía recursos a contener la protesta.`,
    effectsApplied: {
      group: worst.group,
      effectivenessPenalty: BALANCE.MARGINALIZED_GROUP_PROTEST_EFFECTIVENESS_PENALTY,
      durationMonths: BALANCE.MARGINALIZED_GROUP_PROTEST_DURATION_MONTHS,
      remainingMonths: BALANCE.MARGINALIZED_GROUP_PROTEST_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Decrementa la duración de protestas activas; resuelve al llegar a 0. */
export function applyMarginalizedGroupProtestEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "MARGINALIZED_GROUP_PROTEST" && !e.resolvedAt);
  for (const ev of active) {
    const fx = ev.effectsApplied as Record<string, unknown>;
    const remaining = (fx.remainingMonths as number) ?? 0;
    fx.remainingMonths = remaining - 1;
    if ((fx.remainingMonths as number) <= 0) {
      ev.resolvedAt = `${state.currentYear}-${state.currentMonth}`;
    }
  }
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const SOCIAL_DEVELOPMENT_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "WELFARE_FRAUD_SCANDAL",
    notificationType: "crisis",
    notificationTitle: "Escándalo de fraude social",
    detect: (state, rng) => detectWelfareFraudScandal(state, rng),
    applyEffects: (state) => {
      applyWelfareFraudScandalEffects(state);
      return [];
    },
  },
  {
    eventType: "MARGINALIZED_GROUP_PROTEST",
    notificationType: "crisis",
    notificationTitle: "Protesta de grupo marginado",
    detect: (state, rng) => detectMarginalizedGroupProtest(state, rng),
    applyEffects: (state) => {
      applyMarginalizedGroupProtestEffects(state);
      return [];
    },
  },
];
