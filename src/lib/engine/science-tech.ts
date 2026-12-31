// ─── Ministerio de Ciencia y Tecnología — núcleo común (profundización de F5.3, sept 2026) ──
// La integración ligera original (calculateEngineerProductionFromScienceTech,
// segundo productor de `engineers`) se mantiene como función pero pasa a leer
// el catálogo nuevo en vez de solo ministryImpact/vinculacionUniversidades
// crudos — mismo patrón de "el legacy sigue existiendo, esta capa lo alimenta
// con datos mejores" que el resto del proyecto. Las 4 piezas del núcleo común
// (contrato de BALANCE.md "Cómo profundizar un ministerio"):
//
//  1. Catálogo propio — ScienceFieldState (BASIC/APPLIED, excepción de 2
//     categorías igual que LaborSegmentState/AgricultureSectorState). Tensión
//     real: la investigación básica alimenta el TECHO de la aplicada vía un
//     spillover que lee el outputIndex de BASIC del turno ANTERIOR.
//  2. Programas — RESEARCH_GRANTS_PROGRAM, TECH_TRANSFER_OFFICE_PROGRAM,
//     INTERNATIONAL_COLLABORATION_PROGRAM.
//  3. Recursos cross-ministry — consume `industrial_output` (equipo de
//     laboratorio, reutiliza el recurso de Economía en vez de crear uno
//     nuevo), proporcional al outputIndex de APPLIED.
//  4. Crisis — RESEARCH_STAGNATION, PATENT_FRAUD_SCANDAL.
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import type { GameState, ScienceFieldState, EventState } from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";
import type { CrisisDetector } from "./health-crises";

function findScienceTechMinistry(state: GameState) {
  return state.ministries.find((m) => m.key === "SCIENCE_TECH" || m.key === "ciencia_tecnologia");
}

function universityLinkage(ministry: ReturnType<typeof findScienceTechMinistry>): number {
  const raw = ministry?.subDecisions?.vinculacionUniversidades;
  return typeof raw === "number" ? raw : 40;
}

function researchInvestment(ministry: ReturnType<typeof findScienceTechMinistry>): number {
  const raw = ministry?.subDecisions?.inversionInvestigacion;
  return typeof raw === "number" ? raw : 40;
}

/** % del presupuesto asignado a APPLIED (0=100% básica, 100=100% aplicada). BASIC = 100 - esto. */
function appliedShare(ministry: ReturnType<typeof findScienceTechMinistry>): number {
  const raw = ministry?.subDecisions?.enfoqueAplicado;
  return typeof raw === "number" ? raw : 50;
}

function findField(state: GameState, field: "BASIC" | "APPLIED"): ScienceFieldState | undefined {
  return (state.scienceFields ?? []).find((f) => f.field === field);
}

/** Converge `prev` hacia `target` a razon de `rate` por turno. Mismo patron que driftToward en education.ts/labor.ts. */
function driftToward(prev: number | undefined, target: number, rate: number): number {
  if (prev === undefined) return target;
  return prev + (target - prev) * rate;
}

// ─── Catálogo: recalculo mensual ────────────────────────────────────────────

/**
 * outputIndex objetivo de un campo. APPLIED recibe ademas un termino de
 * "spillover" proporcional al outputIndex de BASIC del turno ANTERIOR
 * (`prevBasicOutput`, no el mismo turno — evita dependencia circular dentro
 * del mismo recalculo): la investigacion aplicada depende de una base de
 * conocimiento que la basica provee, asi que descuidar BASIC durante mucho
 * tiempo termina bajando el TECHO de APPLIED aunque se le destine todo el
 * presupuesto.
 */
function calculateTargetOutputIndex(
  state: GameState,
  field: "BASIC" | "APPLIED",
  prevBasicOutput: number,
): number {
  const ministry = findScienceTechMinistry(state);
  const ministryImpact = getMinistryImpact(state, "ciencia_tecnologia");
  const investment = researchInvestment(ministry) / 100;
  const share = field === "APPLIED" ? appliedShare(ministry) : 100 - appliedShare(ministry);
  const shareFactor = share / BALANCE.SCIENCE_FIELD_SHARE_BASELINE;

  let raw = BALANCE.SCIENCE_OUTPUT_BASE + BALANCE.SCIENCE_INVESTMENT_FACTOR * investment * ministryImpact * shareFactor;
  if (field === "APPLIED") {
    raw += BALANCE.SCIENCE_BASIC_TO_APPLIED_SPILLOVER * (prevBasicOutput / 100) * ministryImpact;
  }

  return Math.max(0, Math.min(100, raw));
}

function calculateTargetCommercializationRate(state: GameState, field: "BASIC" | "APPLIED"): number {
  if (field === "BASIC") return BALANCE.SCIENCE_BASIC_COMMERCIALIZATION_BASE;
  const ministry = findScienceTechMinistry(state);
  const ministryImpact = getMinistryImpact(state, "ciencia_tecnologia");
  const linkage = universityLinkage(ministry) / 100;
  const raw =
    BALANCE.SCIENCE_APPLIED_COMMERCIALIZATION_BASE +
    BALANCE.SCIENCE_UNIVERSITY_LINKAGE_COMMERCIALIZATION_FACTOR * linkage * ministryImpact;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Recalcula el catálogo de campos de investigación. Se llama una vez por
 * turno (turn.ts) después de que la eficiencia ministerial ya está
 * actualizada. outputIndex/commercializationRate CONVERGEN hacia el
 * objetivo de fórmula (drift) en vez de saltar de golpe — misma regla desde
 * el bugfix de F3.1/F3.2 (54c7fa4).
 */
export function updateScienceFields(state: GameState): ScienceFieldState[] {
  const rate = BALANCE.SCIENCE_FIELD_CATALOG_DRIFT_RATE;
  // outputIndex de BASIC ANTES de recalcular nada — es el que alimenta el
  // spillover de APPLIED este turno (mismo espíritu que leer el catálogo
  // "viejo" antes de mutarlo).
  const prevBasicOutput = findField(state, "BASIC")?.outputIndex ?? BALANCE.SCIENCE_OUTPUT_BASE;

  return (["BASIC", "APPLIED"] as const).map((field) => {
    const prev = findField(state, field);
    const targetOutput = calculateTargetOutputIndex(state, field, prevBasicOutput);
    const targetCommercialization = calculateTargetCommercializationRate(state, field);

    return {
      id: prev?.id ?? `science-field-${field}`,
      field,
      outputIndex: Math.round(driftToward(prev?.outputIndex, targetOutput, rate) * 100) / 100,
      commercializationRate: Math.round(driftToward(prev?.commercializationRate, targetCommercialization, rate) * 100) / 100,
    };
  });
}

/**
 * Producción adicional de `engineers` vía investigación aplicada — segundo
 * productor del mismo recurso que Educación. Extiende la integración
 * ligera original: ahora lee el outputIndex de APPLIED del catálogo (si
 * existe) en vez de solo ministryImpact/vinculacionUniversidades crudos.
 * `fields` opcional (mismo patrón que calculateEducationLevelWithRegions,
 * infrastructure.ts) para uso sin mutar `state` desde snapshot.ts.
 */
export function calculateEngineerProductionFromScienceTech(
  state: GameState,
  fields?: ScienceFieldState[],
): number {
  const ministry = findScienceTechMinistry(state);
  if (!ministry) return 0;
  const ministryImpact = getMinistryImpact(state, "ciencia_tecnologia");
  const linkage = universityLinkage(ministry) / 100;
  const base = Math.max(0, ministryImpact * (0.5 + linkage) * BALANCE.SCIENCE_TECH_ENGINEER_PRODUCTION_FACTOR);

  const applied = (fields ?? state.scienceFields ?? []).find((f) => f.field === "APPLIED");
  if (!applied) return base;
  // outputIndex 50 (el punto de partida por defecto) no cambia nada; por
  // encima/debajo de eso escala la producción hacia arriba/abajo.
  return Math.max(0, base * (applied.outputIndex / 50));
}

// ─── Recurso cross-ministry: equipo de laboratorio ─────────────────────────

/**
 * demanda_equipo = outputIndex(APPLIED) × FACTOR — reutiliza `industrial_output`
 * (Economía, F3.2), ya con 1 consumidor (Agricultura, F3.6) — este es el
 * SEGUNDO. La investigación básica necesita mucho menos equipo físico que la
 * aplicada (laboratorios de prototipado, ensayos, etc.).
 */
export function calculateLabEquipmentDemand(state: GameState): number {
  const applied = findField(state, "APPLIED");
  if (!applied) return 0;
  return Math.max(0, applied.outputIndex * BALANCE.SCIENCE_LAB_EQUIPMENT_DEMAND_FACTOR);
}

// ─── Programas operativos ───────────────────────────────────────────────────

/** Subsidios a investigación básica: sube outputIndex BASIC hacia un máximo. */
export function applyResearchGrantsProgram(state: GameState): void {
  const basic = findField(state, "BASIC");
  if (!basic) return;
  basic.outputIndex = Math.min(BALANCE.RESEARCH_GRANTS_OUTPUT_MAX, basic.outputIndex + BALANCE.RESEARCH_GRANTS_OUTPUT_INCREASE);
}

/** Oficina de transferencia tecnológica: sube commercializationRate APPLIED hacia un máximo. */
export function applyTechTransferOfficeProgram(state: GameState): void {
  const applied = findField(state, "APPLIED");
  if (!applied) return;
  applied.commercializationRate = Math.min(
    BALANCE.TECH_TRANSFER_OFFICE_COMMERCIALIZATION_MAX,
    applied.commercializationRate + BALANCE.TECH_TRANSFER_OFFICE_COMMERCIALIZATION_INCREASE,
  );
}

/** Colaboración internacional: sube outputIndex en AMBOS campos hacia un máximo. */
export function applyInternationalCollaborationProgram(state: GameState): void {
  for (const field of state.scienceFields ?? []) {
    field.outputIndex = Math.min(
      BALANCE.INTERNATIONAL_COLLABORATION_OUTPUT_MAX,
      field.outputIndex + BALANCE.INTERNATIONAL_COLLABORATION_OUTPUT_INCREASE,
    );
  }
}

// ─── Crisis: RESEARCH_STAGNATION y PATENT_FRAUD_SCANDAL ────────────────────

/**
 * Estancamiento científico: BASIC muy descuidado dispara un colapso del
 * spillover que golpea temporalmente el outputIndex de APPLIED (mismo
 * patrón de duración que TEACHER_STRIKE/LABOR_STRIKE_WAVE).
 */
export function detectResearchStagnation(state: GameState, rng: () => number): EventState[] {
  const basic = findField(state, "BASIC");
  if (!basic) return [];
  if (basic.outputIndex >= BALANCE.RESEARCH_STAGNATION_BASIC_THRESHOLD) return [];
  if (rng() >= BALANCE.RESEARCH_STAGNATION_BASE_PROB) return [];

  return [{
    id: `research-stagnation-${state.currentYear}-${state.currentMonth}`,
    type: "RESEARCH_STAGNATION",
    severity: Math.round(100 - basic.outputIndex),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Estancamiento científico: años de desinversión en investigación básica agotan la base de conocimiento — la investigación aplicada pierde tracción.`,
    effectsApplied: {
      appliedPenalty: BALANCE.RESEARCH_STAGNATION_APPLIED_PENALTY,
      durationMonths: BALANCE.RESEARCH_STAGNATION_DURATION_MONTHS,
      remainingMonths: BALANCE.RESEARCH_STAGNATION_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Aplica/decrementa el efecto de estancamientos activos sobre outputIndex APPLIED. */
export function applyResearchStagnationEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "RESEARCH_STAGNATION" && !e.resolvedAt);
  for (const ev of active) {
    const fx = ev.effectsApplied as Record<string, unknown>;
    const applied = findField(state, "APPLIED");
    const remaining = (fx.remainingMonths as number) ?? 0;

    if (applied && remaining > 0) {
      applied.outputIndex = Math.max(0, applied.outputIndex - (fx.appliedPenalty as number));
    }

    fx.remainingMonths = remaining - 1;
    if ((fx.remainingMonths as number) <= 0) {
      ev.resolvedAt = `${state.currentYear}-${state.currentMonth}`;
    }
  }
}

/**
 * Escándalo de fraude de patentes: corrupción interna alta + comercialización
 * APPLIED muy acelerada (patentes apuradas sin validación real). Efecto
 * inmediato (sin duración, mismo patrón que WELFARE_FRAUD_SCANDAL): golpea
 * transparencia de inmediato y resetea de un tirón la comercialización.
 */
export function detectPatentFraudScandal(state: GameState, rng: () => number): EventState[] {
  const ministry = findScienceTechMinistry(state);
  if ((ministry?.internalCorruption ?? 0) < BALANCE.PATENT_FRAUD_CORRUPTION_THRESHOLD) return [];

  const applied = findField(state, "APPLIED");
  if (!applied) return [];
  if (applied.commercializationRate < BALANCE.PATENT_FRAUD_COMMERCIALIZATION_THRESHOLD) return [];

  if (rng() >= BALANCE.PATENT_FRAUD_BASE_PROB) return [];

  state.regimeMetrics.transparency = Math.max(0, state.regimeMetrics.transparency + BALANCE.PATENT_FRAUD_TRANSPARENCY_PENALTY);
  applied.commercializationRate = Math.max(0, applied.commercializationRate - BALANCE.PATENT_FRAUD_COMMERCIALIZATION_RESET);

  return [{
    id: `patent-fraud-scandal-${state.currentYear}-${state.currentMonth}`,
    type: "PATENT_FRAUD_SCANDAL",
    severity: Math.round(applied.commercializationRate),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Escándalo de fraude de patentes: la corrupción interna del ministerio y la comercialización acelerada de investigación sin validación adecuada estallan en un escándalo público.`,
    effectsApplied: { transparencyPenalty: BALANCE.PATENT_FRAUD_TRANSPARENCY_PENALTY },
    resolvedAt: null,
  }];
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const SCIENCE_TECH_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "RESEARCH_STAGNATION",
    notificationType: "crisis",
    notificationTitle: "Estancamiento científico",
    detect: (state, rng) => detectResearchStagnation(state, rng),
    applyEffects: (state) => {
      applyResearchStagnationEffects(state);
      return [];
    },
  },
  {
    eventType: "PATENT_FRAUD_SCANDAL",
    notificationType: "crisis",
    notificationTitle: "Escándalo de fraude de patentes",
    detect: (state, rng) => detectPatentFraudScandal(state, rng),
  },
];
