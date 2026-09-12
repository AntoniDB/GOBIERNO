// ─── Ministerio de Justicia — núcleo común (F3.5, Fase 3) ──────────────────────
// Quinto ministerio profundizado con el patrón de registros de la Fase 1.
// Las 4 piezas del núcleo común:
//
//  1. Catálogo propio — JusticeCaseload (CORRUPTION/CRIMINAL/CIVIL, mismos
//     valores que el enum CaseType ya existente), sustituye el uso inerte
//     de juecesContratados/prioridadCorrupcion/durezaPenal (declaradas
//     desde la seed, leídas por ningún cálculo del motor). NO reescribe
//     `generateVerdict`/`getPhaseThreshold` (justice.ts, el sistema de
//     simulación caso-por-caso con tests extensos ya calibrados) — el
//     catálogo es una capa nueva encima, que además LEE datos reales de
//     `state.judicialCases` (caseload real), no solo fórmulas ministeriales.
//  2. Programas — ANTI_CORRUPTION_TASKFORCE, FAST_TRACK_COURTS,
//     JUDICIAL_TRAINING_PROGRAM.
//  3. Recursos cross-ministry — Justicia CONSUME `prison_capacity`
//     (producido por Seguridad desde F3.3, sin consumidor hasta ahora —
//     resuelve el TODO explícito dejado en esa sesión).
//  4. Crisis — JUDICIAL_BACKLOG_CRISIS, IMPUNITY_SCANDAL.
//
// backlogRate/convictionRate usan DRIFT desde el día 1 (lección del bugfix
// de F3.1/F3.2, ver EDUCATION_CATALOG_DRIFT_RATE en balance.ts) para que el
// bono de los programas no se borre en el mismo turno cuando PASO 8
// recalcula el catálogo.
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import type {
  GameState,
  JusticeCaseloadState,
  MinistryState,
  EventState,
} from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";
import type { CrisisDetector } from "./health-crises";

const CASE_TYPES: JusticeCaseloadState["caseType"][] = ["CORRUPTION", "CRIMINAL", "CIVIL"];

function findJusticeMinistry(state: GameState): MinistryState | undefined {
  return state.ministries.find((m) => m.key === "JUSTICE" || m.key === "justicia");
}

function corruptionPriority(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.prioridadCorrupcion;
  return typeof raw === "number" ? raw : 50; // 0 = crimen comun, 100 = corrupcion
}

function penalHarshness(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.durezaPenal;
  return typeof raw === "number" ? raw : 50;
}

/**
 * Fracción de la atención judicial que recibe cada tipo de caso: CORRUPTION
 * y CRIMINAL compiten por la misma dotación de jueces vía prioridadCorrupcion
 * (SPEC §4.1: "prioridad corrupción vs crimen común"); CIVIL no compite —
 * recibe una asignación fija, ajena al slider.
 */
function allocationFactor(caseType: JusticeCaseloadState["caseType"], priority: number): number {
  if (caseType === "CORRUPTION") return priority / 100;
  if (caseType === "CRIMINAL") return (100 - priority) / 100;
  return 0.5;
}

function findCaseload(state: GameState, caseType: JusticeCaseloadState["caseType"]): JusticeCaseloadState | undefined {
  return (state.justiceCaseloads ?? []).find((c) => c.caseType === caseType);
}

function activeCaseCount(state: GameState, caseType: JusticeCaseloadState["caseType"]): number {
  return (state.judicialCases ?? []).filter((c) => c.caseType === caseType && c.currentPhase !== "CLOSED").length;
}

/** Penalidad temporal activa sobre un tipo de caso, por mora judicial este mes. */
function activeCrisisPenalty(state: GameState, caseType: JusticeCaseloadState["caseType"]): number {
  let penalty = 0;
  for (const ev of state.events) {
    if (ev.resolvedAt) continue;
    const fx = ev.effectsApplied as Record<string, unknown>;
    if (ev.type === "JUDICIAL_BACKLOG_CRISIS" && fx.caseType === caseType && (fx.remainingMonths as number) > 0) {
      penalty += (fx.convictionPenalty as number) ?? 0;
    }
  }
  return penalty;
}

/**
 * Backlog objetivo de un tipo de caso (0-100, más alto es peor): baja con
 * la dotación judicial efectiva asignada a ese tipo, sube con la cantidad
 * real de casos activos pendientes en `state.judicialCases`.
 */
export function calculateCaseloadBacklog(state: GameState, caseType: JusticeCaseloadState["caseType"]): number {
  const ministry = findJusticeMinistry(state);
  const ministryImpact = getMinistryImpact(state, "justicia");
  const allocation = allocationFactor(caseType, corruptionPriority(ministry));
  const caseload = activeCaseCount(state, caseType);

  const raw =
    BALANCE.JUSTICE_BACKLOG_BASE -
    BALANCE.JUSTICE_BACKLOG_EFFICIENCY_FACTOR * ministryImpact * allocation +
    BALANCE.JUSTICE_BACKLOG_CASELOAD_FACTOR * caseload;

  return Math.max(0, Math.min(100, raw));
}

/** Tasa de condena objetivo: sube con la dotación efectiva y (solo en tipos penales) con durezaPenal. */
export function calculateCaseloadConviction(state: GameState, caseType: JusticeCaseloadState["caseType"], penalty = 0): number {
  const ministry = findJusticeMinistry(state);
  const ministryImpact = getMinistryImpact(state, "justicia");
  const allocation = allocationFactor(caseType, corruptionPriority(ministry));
  const durezaBonus = caseType === "CIVIL" ? 0 : BALANCE.JUSTICE_CONVICTION_DUREZA_FACTOR * penalHarshness(ministry);

  const raw =
    BALANCE.JUSTICE_CONVICTION_BASE +
    BALANCE.JUSTICE_CONVICTION_EFFICIENCY_FACTOR * ministryImpact * allocation +
    durezaBonus;

  return Math.max(0, Math.min(100, raw - penalty));
}

/**
 * Recalcula el catálogo completo de tipos de caso. backlogRate/
 * convictionRate CONVERGEN (drift) hacia el objetivo de fórmula en vez de
 * saltar de golpe — ver JUSTICE_CATALOG_DRIFT_RATE en balance.ts.
 */
export function updateJusticeCaseloads(state: GameState): JusticeCaseloadState[] {
  const existing = new Map((state.justiceCaseloads ?? []).map((c) => [c.caseType, c]));
  const rate = BALANCE.JUSTICE_CATALOG_DRIFT_RATE;

  return CASE_TYPES.map((caseType) => {
    const prev = existing.get(caseType);

    const targetBacklog = calculateCaseloadBacklog(state, caseType);
    const backlogRate = prev?.backlogRate === undefined ? targetBacklog : prev.backlogRate + (targetBacklog - prev.backlogRate) * rate;

    const targetConviction = calculateCaseloadConviction(state, caseType, activeCrisisPenalty(state, caseType));
    const convictionRate =
      prev?.convictionRate === undefined ? targetConviction : prev.convictionRate + (targetConviction - prev.convictionRate) * rate;

    return {
      id: prev?.id ?? `justice-caseload-${caseType}`,
      caseType,
      backlogRate: Math.round(backlogRate * 100) / 100,
      convictionRate: Math.round(convictionRate * 100) / 100,
    };
  });
}

// ─── Recurso cross-ministry: consumo de prison_capacity ────────────────────

/** Demanda de `prison_capacity`: condenas pendientes de alojar, proporcional al backlog penal (CORRUPTION+CRIMINAL) y su tasa de condena. */
export function calculatePrisonCapacityDemand(state: GameState): number {
  const ministry = findJusticeMinistry(state);
  if (!ministry) return 0;
  const corruption = findCaseload(state, "CORRUPTION");
  const criminal = findCaseload(state, "CRIMINAL");
  const load =
    ((corruption?.backlogRate ?? 0) * (corruption?.convictionRate ?? 0) +
      (criminal?.backlogRate ?? 0) * (criminal?.convictionRate ?? 0)) /
    100;
  return Math.max(0, load * BALANCE.JUSTICE_PRISON_CAPACITY_DEMAND_FACTOR);
}

// ─── Programas: ANTI_CORRUPTION_TASKFORCE, FAST_TRACK_COURTS, JUDICIAL_TRAINING_PROGRAM ──

/** Fuerza de tarea anticorrupción: baja backlogRate de CORRUPTION hacia un mínimo. */
export function applyAntiCorruptionTaskforceProgram(state: GameState): void {
  const caseload = findCaseload(state, "CORRUPTION");
  if (!caseload) return;
  caseload.backlogRate = Math.max(
    BALANCE.ANTI_CORRUPTION_TASKFORCE_BACKLOG_MIN,
    caseload.backlogRate - BALANCE.ANTI_CORRUPTION_TASKFORCE_BACKLOG_DECREASE,
  );
}

/** Tribunales de vía rápida: baja backlogRate de CRIMINAL hacia un mínimo. */
export function applyFastTrackCourtsProgram(state: GameState): void {
  const caseload = findCaseload(state, "CRIMINAL");
  if (!caseload) return;
  caseload.backlogRate = Math.max(
    BALANCE.FAST_TRACK_COURTS_BACKLOG_MIN,
    caseload.backlogRate - BALANCE.FAST_TRACK_COURTS_BACKLOG_DECREASE,
  );
}

/** Formación judicial: sube convictionRate en los 3 tipos de caso hacia un máximo. */
export function applyJudicialTrainingProgram(state: GameState): void {
  for (const caseload of state.justiceCaseloads ?? []) {
    caseload.convictionRate = Math.min(
      BALANCE.JUDICIAL_TRAINING_CONVICTION_MAX,
      caseload.convictionRate + BALANCE.JUDICIAL_TRAINING_CONVICTION_INCREASE,
    );
  }
}

// ─── Crisis: JUDICIAL_BACKLOG_CRISIS e IMPUNITY_SCANDAL ────────────────────

/**
 * Colapso de mora judicial: backlog crítico en algún tipo de caso + baja
 * eficiencia ministerial. Penaliza convictionRate de ese tipo temporalmente
 * (casos caen por prescripción), mismo patrón remainingMonths que
 * TEACHER_STRIKE/CAPITAL_FLIGHT.
 */
export function detectJudicialBacklogCrisis(state: GameState, rng: () => number): EventState[] {
  const ministryImpact = getMinistryImpact(state, "justicia");
  if (ministryImpact >= BALANCE.JUDICIAL_BACKLOG_CRISIS_EFFICIENCY_THRESHOLD) return [];

  const worst = (state.justiceCaseloads ?? []).reduce(
    (a, b) => (b.backlogRate > (a?.backlogRate ?? -1) ? b : a),
    undefined as JusticeCaseloadState | undefined,
  );
  if (!worst || worst.backlogRate < BALANCE.JUDICIAL_BACKLOG_CRISIS_THRESHOLD) return [];

  if (rng() >= BALANCE.JUDICIAL_BACKLOG_CRISIS_BASE_PROB) return [];

  return [{
    id: `judicial-backlog-${state.currentYear}-${state.currentMonth}`,
    type: "JUDICIAL_BACKLOG_CRISIS",
    severity: Math.round(worst.backlogRate),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Colapso de mora judicial: la acumulación de casos de tipo ${worst.caseType.toLowerCase()} supera la capacidad del sistema — varios expedientes caen por prescripción.`,
    effectsApplied: {
      caseType: worst.caseType,
      convictionPenalty: BALANCE.JUDICIAL_BACKLOG_CRISIS_CONVICTION_PENALTY,
      durationMonths: BALANCE.JUDICIAL_BACKLOG_CRISIS_DURATION_MONTHS,
      remainingMonths: BALANCE.JUDICIAL_BACKLOG_CRISIS_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Decrementa la duración de crisis de mora activas; resuelve al llegar a 0. */
export function applyJudicialBacklogCrisisEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "JUDICIAL_BACKLOG_CRISIS" && !e.resolvedAt);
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
 * Escándalo de impunidad: tasa de condena de CORRUPTION muy baja +
 * independencia judicial ya débil. Efecto inmediato (sin duración, como
 * BANK_RUN/EQUIPMENT_CRISIS): golpe puntual a independencia judicial
 * (regimeMetrics, campo acumulativo — seguro tocarlo directo).
 */
export function detectImpunityScandal(state: GameState, rng: () => number): EventState[] {
  if (state.regimeMetrics.judicialIndependence >= BALANCE.IMPUNITY_SCANDAL_JUDICIAL_INDEPENDENCE_THRESHOLD) return [];

  const corruption = findCaseload(state, "CORRUPTION");
  if (!corruption || corruption.convictionRate >= BALANCE.IMPUNITY_SCANDAL_CONVICTION_THRESHOLD) return [];

  if (rng() >= BALANCE.IMPUNITY_SCANDAL_BASE_PROB) return [];

  state.regimeMetrics.judicialIndependence = Math.max(
    0,
    state.regimeMetrics.judicialIndependence + BALANCE.IMPUNITY_SCANDAL_JUDICIAL_INDEPENDENCE_PENALTY,
  );

  return [{
    id: `impunity-scandal-${state.currentYear}-${state.currentMonth}`,
    type: "IMPUNITY_SCANDAL",
    severity: Math.round(100 - corruption.convictionRate),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Escándalo de impunidad: se revela que una red de casos de corrupción fue sistemáticamente archivada. La confianza en la independencia judicial se derrumba.`,
    effectsApplied: { judicialIndependencePenalty: BALANCE.IMPUNITY_SCANDAL_JUDICIAL_INDEPENDENCE_PENALTY },
    resolvedAt: null,
  }];
}

// ─── Justicia Capa A — regional (Fase 4, sept 2026) ─────────────────────────
// Justicia no tiene un "aggregate scalar" propio como crimeRate/education
// Level/povertyRate que envolver (confirmado: JusticeCaseload solo lo lee
// este mismo módulo, ningún otro sistema lo consume) — mismo caso que
// Defensa (F4.9), que usó un término aditivo sobre coupRisk en vez de un
// wrapper multiplicativo. Aquí el hook real es regimeMetrics.judicial
// Independence: campo delta-acumulante (calculateRegimeMetrics SUMA
// deltas, no recalcula desde cero — mismo patrón ya usado por
// applyDrugPolicyRegimePressure/applyCulturalInvestmentRegimePressure),
// así que es seguro tocarlo directo.

/**
 * Presión mensual sobre la independencia judicial por dificultad de acceso
 * estatal regional promedio (accessModifier ponderado por población, mismo
 * campo que ya leen Seguridad F4.5 y Defensa F4.9): territorio mal
 * conectado tiene peor acceso a la justicia — juzgados lejanos, procesos
 * que no avanzan — lo que erosiona la independencia judicial efectiva más
 * allá de lo que el catálogo de casos por sí solo captura. Solo penaliza
 * (nunca bonifica) — mismo espíritu asimétrico que
 * calculateRegionalDefenseCoupRiskModifier. Acotado a
 * JUSTICE_REGIONAL_ACCESS_CAP.
 */
export function calculateRegionalJusticeAccessPressure(state: GameState): number {
  const regions = state.regions ?? [];
  if (regions.length === 0) return 0;
  const totalPop = regions.reduce((acc, r) => acc + r.populationPercent, 0) || 100;
  const weightedAccess = regions.reduce(
    (acc, r) => acc + (r.accessModifier ?? 0.5) * (r.populationPercent / totalPop),
    0
  );
  const excess = Math.max(0, weightedAccess - 0.5);
  if (excess === 0) return 0;
  return Math.max(-BALANCE.JUSTICE_REGIONAL_ACCESS_CAP, -excess * BALANCE.JUSTICE_REGIONAL_ACCESS_FACTOR);
}

/**
 * Aplica la presión regional a regimeMetrics.judicialIndependence — se
 * llama DESPUÉS de regenerateRegimeMetrics en turn.ts (mismo orden que
 * applyDrugPolicyRegimePressure/applyCulturalInvestmentRegimePressure:
 * lee el régimen YA regenerado de este turno, para que la regeneración
 * del PRÓXIMO turno no la trate como "sin cambios" y la cancele).
 */
export function applyRegionalJusticeAccessPressure(state: GameState): void {
  const pressure = calculateRegionalJusticeAccessPressure(state);
  if (pressure === 0) return;
  state.regimeMetrics.judicialIndependence = Math.max(
    0,
    Math.min(100, state.regimeMetrics.judicialIndependence + pressure)
  );
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const JUSTICE_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "JUDICIAL_BACKLOG_CRISIS",
    notificationType: "crisis",
    notificationTitle: "Colapso de mora judicial",
    detect: (state, rng) => detectJudicialBacklogCrisis(state, rng),
    applyEffects: (state) => {
      applyJudicialBacklogCrisisEffects(state);
      return [];
    },
  },
  {
    eventType: "IMPUNITY_SCANDAL",
    notificationType: "crisis",
    notificationTitle: "Escándalo de impunidad",
    detect: (state, rng) => detectImpunityScandal(state, rng),
  },
];
