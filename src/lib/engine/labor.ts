// ─── Ministerio de Trabajo — núcleo común (profundización de F5.3, sept 2026) ──
// La integración ligera original (calculateUnemploymentWithLabor, un wrapper
// sobre el `unemploymentRate` legacy) se mantiene sin cambios — el catálogo
// nuevo es una capa ADICIONAL, mismo patrón de cadena que el resto del
// proyecto (GDP, crimen, educación, calidad ambiental, etc.): el legacy y su
// primer wrapper siguen calculando la base, esta capa aporta el término que
// faltaba. Las 4 piezas del núcleo común (contrato de BALANCE.md "Cómo
// profundizar un ministerio"):
//
//  1. Catálogo propio — LaborSegmentState (FORMAL/INFORMAL, excepción de 2
//     categorías igual que AgricultureSectorState F3.6: el ministerio solo
//     tiene 2 sub-decisiones reales). Tensión real: regulación protectora
//     mejora el segmento FORMAL pero empuja actividad hacia el INFORMAL;
//     capacitación contrarresta formalizando trabajadores.
//  2. Programas — FORMALIZATION_INCENTIVE_PROGRAM, UNEMPLOYMENT_INSURANCE_
//     PROGRAM, VOCATIONAL_TRAINING_PROGRAM.
//  3. Recursos cross-ministry — consume `teachers` (instructores de
//     capacitación vocacional, compite con la demanda propia de Educación).
//  4. Crisis — LABOR_STRIKE_WAVE, INFORMALITY_SURGE.
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import type { GameState, LaborSegmentState, EventState } from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact, calculateUnemployment } from "./indicators";
import type { CrisisDetector } from "./health-crises";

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

// ─── Recurso cross-ministry: instructores de capacitación ──────────────────

/**
 * demanda_instructores = inversionCapacitacion% × poblacion × FACTOR
 * Analogo a calculateTeacherDemand (education.ts) — la capacitación
 * vocacional de Trabajo compite por la MISMA planta docente que la escuela
 * secundaria/primaria, no un recurso propio.
 */
export function calculateVocationalTrainerDemand(state: GameState): number {
  const ministry = findLaborMinistry(state);
  if (!ministry) return 0;
  const training = trainingInvestment(ministry);
  return training * state.population * BALANCE.LABOR_TRAINER_DEMAND_FACTOR;
}

/**
 * Factor de escasez de instructores en [0.5, 1.0] — analogo a
 * calculateTeacherFactor (education.ts). Sin stock registrado (partida sin
 * backfill aun) devuelve 1.0 (sin penalidad).
 */
export function calculateLaborTrainingFactor(state: GameState): number {
  const demand = calculateVocationalTrainerDemand(state);
  if (demand <= 0) return 1.0;

  const stock = (state.resourceStocks ?? []).find((s) => s.resourceType === "teachers")?.quantity ?? demand;
  if (stock >= demand) return 1.0;

  return Math.max(0.5, stock / demand);
}

// ─── Catálogo: recalculo mensual ────────────────────────────────────────────

function findSegment(state: GameState, segment: "FORMAL" | "INFORMAL"): LaborSegmentState | undefined {
  return (state.laborSegments ?? []).find((s) => s.segment === segment);
}

/** Converge `prev` hacia `target` a razon de `rate` por turno. Sin valor previo
 *  (catalogo recien sembrado), usa el objetivo directo — mismo patron que
 *  driftToward en education.ts. */
function driftToward(prev: number | undefined, target: number, rate: number): number {
  if (prev === undefined) return target;
  return prev + (target - prev) * rate;
}

/**
 * % de la fuerza laboral en el segmento FORMAL. Capacitación (atenuada por
 * escasez de instructores) formaliza trabajadores; regulación muy protectora
 * encarece el empleo formal y empuja actividad hacia el INFORMAL — la MISMA
 * tensión cualitativa que ya usaba el wrapper legacy de arriba, ahora con un
 * segundo efecto real (no solo el desempleo agregado).
 */
function calculateTargetFormalShare(state: GameState, trainingFactor: number): number {
  const ministry = findLaborMinistry(state);
  const ministryImpact = getMinistryImpact(state, "trabajo");
  const training = trainingInvestment(ministry) / 100;
  const rigidity = regulationRigidity(ministry) / 100;

  const raw =
    BALANCE.LABOR_FORMAL_SHARE_BASE +
    BALANCE.LABOR_FORMALIZATION_TRAINING_FACTOR * training * ministryImpact * trainingFactor -
    BALANCE.LABOR_INFORMALITY_RIGIDITY_PENALTY * rigidity;

  return Math.max(BALANCE.LABOR_FORMAL_SHARE_MIN, Math.min(BALANCE.LABOR_FORMAL_SHARE_MAX, raw));
}

function calculateTargetProtection(state: GameState, segment: "FORMAL" | "INFORMAL"): number {
  const ministryImpact = getMinistryImpact(state, "trabajo");
  if (segment === "INFORMAL") {
    return BALANCE.LABOR_INFORMAL_PROTECTION_BASE + BALANCE.LABOR_INFORMAL_PROTECTION_MINISTRY_FACTOR * ministryImpact;
  }
  const rigidity = regulationRigidity(findLaborMinistry(state)) / 100;
  return BALANCE.LABOR_FORMAL_PROTECTION_BASE + BALANCE.LABOR_RIGIDITY_PROTECTION_FACTOR * rigidity * ministryImpact;
}

function calculateTargetProductivity(state: GameState, segment: "FORMAL" | "INFORMAL", trainingFactor: number): number {
  const ministryImpact = getMinistryImpact(state, "trabajo");
  if (segment === "INFORMAL") {
    return BALANCE.LABOR_INFORMAL_PRODUCTIVITY_BASE + BALANCE.LABOR_INFORMAL_PRODUCTIVITY_MINISTRY_FACTOR * ministryImpact;
  }
  const training = trainingInvestment(findLaborMinistry(state)) / 100;
  return (
    BALANCE.LABOR_FORMAL_PRODUCTIVITY_BASE +
    BALANCE.LABOR_PRODUCTIVITY_TRAINING_FACTOR * training * ministryImpact * trainingFactor
  );
}

/**
 * Recalcula el catálogo de segmentos laborales. Se llama una vez por turno
 * (turn.ts) después de que la eficiencia ministerial ya está actualizada.
 *
 * share/protectionCoverage/productivity CONVERGEN hacia el objetivo de
 * fórmula (drift) en vez de saltar de golpe — misma regla que todo catálogo
 * desde el bugfix de F3.1/F3.2 (54c7fa4): un programa activo (PASO 4c, antes)
 * que acabe de subir alguno de estos campos no debe verse revertido de golpe
 * por este recálculo. `share` de INFORMAL se deriva como complemento exacto
 * de FORMAL (100 - share), nunca se driftea por separado, para que la suma
 * de ambos segmentos siga sumando 100 siempre.
 */
export function updateLaborSegments(state: GameState): LaborSegmentState[] {
  const trainingFactor = calculateLaborTrainingFactor(state);
  const rate = BALANCE.LABOR_CATALOG_DRIFT_RATE;

  const prevFormal = findSegment(state, "FORMAL");
  const targetFormalShare = calculateTargetFormalShare(state, trainingFactor);
  const formalShare = driftToward(prevFormal?.share, targetFormalShare, rate);

  const result: LaborSegmentState[] = [];
  for (const segment of ["FORMAL", "INFORMAL"] as const) {
    const prev = findSegment(state, segment);
    const targetProtection = calculateTargetProtection(state, segment);
    const targetProductivity = calculateTargetProductivity(state, segment, trainingFactor);

    result.push({
      id: prev?.id ?? `labor-segment-${segment}`,
      segment,
      share: Math.round((segment === "FORMAL" ? formalShare : 100 - formalShare) * 100) / 100,
      protectionCoverage: Math.round(driftToward(prev?.protectionCoverage, targetProtection, rate) * 100) / 100,
      productivity: Math.round(driftToward(prev?.productivity, targetProductivity, rate) * 100) / 100,
    });
  }
  return result;
}

/**
 * Desempleo con el catálogo de segmentos: extiende
 * `calculateUnemploymentWithLabor` (que sigue sin cambios) — el segmento
 * INFORMAL absorbe buscadores de empleo que de otro modo estarían
 * desempleados, lo que baja el desempleo MEDIDO sin "resolverlo" de verdad
 * (esos empleos no pagan impuestos ni tienen protección — ver
 * `protectionCoverage` del propio catálogo). Nuevo final de la cadena; los
 * call sites (turn.ts, snapshot.ts) migran a esta función.
 *
 * `segments` opcional (mismo patrón que calculateEducationLevelWithRegions,
 * infrastructure.ts): turn.ts ya mutó `state.laborSegments` antes de llamar,
 * así que puede omitirlo; snapshot.ts (solo lectura, no muta `state`) pasa
 * el catálogo recién calculado sin persistirlo.
 */
export function calculateUnemploymentWithLaborSegments(
  state: GameState,
  segments?: LaborSegmentState[],
): number {
  const base = calculateUnemploymentWithLabor(state);
  const informal = (segments ?? state.laborSegments ?? []).find((s) => s.segment === "INFORMAL");
  const informalShare = informal?.share ?? 100 - BALANCE.LABOR_FORMAL_SHARE_BASE;
  const adjustment = -BALANCE.LABOR_INFORMALITY_ABSORPTION_FACTOR * (informalShare / 100);
  return Math.max(2, Math.min(50, base + adjustment));
}

// ─── Programas operativos ───────────────────────────────────────────────────

/** Incentivos a la formalización: sube share FORMAL hacia un máximo. */
export function applyFormalizationIncentiveProgram(state: GameState): void {
  const formal = findSegment(state, "FORMAL");
  const informal = findSegment(state, "INFORMAL");
  if (!formal || !informal) return;
  const increase = Math.min(
    BALANCE.FORMALIZATION_INCENTIVE_SHARE_INCREASE,
    BALANCE.FORMALIZATION_INCENTIVE_SHARE_MAX - formal.share,
  );
  if (increase <= 0) return;
  formal.share += increase;
  informal.share -= increase;
}

/** Seguro de desempleo: sube protectionCoverage FORMAL hacia un máximo (requiere registro formal). */
export function applyUnemploymentInsuranceProgram(state: GameState): void {
  const formal = findSegment(state, "FORMAL");
  if (!formal) return;
  formal.protectionCoverage = Math.min(
    BALANCE.UNEMPLOYMENT_INSURANCE_PROTECTION_MAX,
    formal.protectionCoverage + BALANCE.UNEMPLOYMENT_INSURANCE_PROTECTION_INCREASE,
  );
}

/** Formación vocacional: sube productivity en AMBOS segmentos hacia un máximo. */
export function applyVocationalTrainingProgram(state: GameState): void {
  for (const segment of state.laborSegments ?? []) {
    segment.productivity = Math.min(
      BALANCE.VOCATIONAL_TRAINING_PRODUCTIVITY_MAX,
      segment.productivity + BALANCE.VOCATIONAL_TRAINING_PRODUCTIVITY_INCREASE,
    );
  }
}

// ─── Crisis: LABOR_STRIKE_WAVE e INFORMALITY_SURGE ──────────────────────────

/**
 * Ola de huelgas: protección FORMAL muy erosionada + desempleo alto
 * detonan huelgas que golpean la productividad FORMAL temporalmente
 * (mismo patrón de duración que TEACHER_STRIKE, education.ts).
 */
export function detectLaborStrikeWave(state: GameState, rng: () => number): EventState[] {
  const formal = findSegment(state, "FORMAL");
  if (!formal) return [];
  if (formal.protectionCoverage >= BALANCE.LABOR_STRIKE_WAVE_PROTECTION_THRESHOLD) return [];
  if (state.unemploymentRate < BALANCE.LABOR_STRIKE_WAVE_UNEMPLOYMENT_THRESHOLD) return [];
  if (rng() >= BALANCE.LABOR_STRIKE_WAVE_BASE_PROB) return [];

  return [{
    id: `labor-strike-wave-${state.currentYear}-${state.currentMonth}`,
    type: "LABOR_STRIKE_WAVE",
    severity: Math.round(100 - formal.protectionCoverage),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Ola de huelgas: la baja protección laboral del sector formal, sumada al alto desempleo, desata paros generalizados que golpean la productividad.`,
    effectsApplied: {
      productivityPenalty: BALANCE.LABOR_STRIKE_WAVE_PRODUCTIVITY_PENALTY,
      durationMonths: BALANCE.LABOR_STRIKE_WAVE_DURATION_MONTHS,
      remainingMonths: BALANCE.LABOR_STRIKE_WAVE_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Aplica/decrementa el efecto de huelgas activas sobre productivity FORMAL. */
export function applyLaborStrikeWaveEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "LABOR_STRIKE_WAVE" && !e.resolvedAt);
  for (const strike of active) {
    const fx = strike.effectsApplied as Record<string, unknown>;
    const formal = findSegment(state, "FORMAL");
    const remaining = (fx.remainingMonths as number) ?? 0;

    if (formal && remaining > 0) {
      formal.productivity = Math.max(0, formal.productivity - (fx.productivityPenalty as number));
    }

    fx.remainingMonths = remaining - 1;
    if ((fx.remainingMonths as number) <= 0) {
      strike.resolvedAt = `${state.currentYear}-${state.currentMonth}`;
    }
  }
}

/**
 * Repunte de informalidad: el segmento INFORMAL cruza un umbral alto —
 * la economía en negro erosiona la recaudación. Efecto inmediato (sin
 * duración, mismo patrón que BANK_RUN en economic-sectors.ts): golpe
 * puntual de tesorería, proporcional al tamaño del tesoro.
 */
export function detectInformalitySurge(state: GameState, rng: () => number): EventState[] {
  const informal = findSegment(state, "INFORMAL");
  if (!informal) return [];
  if (informal.share < BALANCE.LABOR_INFORMALITY_SURGE_SHARE_THRESHOLD) return [];
  if (rng() >= BALANCE.LABOR_INFORMALITY_SURGE_BASE_PROB) return [];

  const treasuryLoss = Math.round(state.treasury * BALANCE.LABOR_INFORMALITY_SURGE_TREASURY_LOSS_RATIO);
  state.treasury = Math.max(0, state.treasury - treasuryLoss);

  return [{
    id: `informality-surge-${state.currentYear}-${state.currentMonth}`,
    type: "INFORMALITY_SURGE",
    severity: Math.round(informal.share),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Repunte de informalidad: con el ${informal.share.toFixed(0)}% de la fuerza laboral fuera del circuito formal, la recaudación se resiente. El tesoro pierde M$ ${(treasuryLoss / 1_000_000).toFixed(1)}.`,
    effectsApplied: { treasuryLoss },
    resolvedAt: null,
  }];
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const LABOR_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "LABOR_STRIKE_WAVE",
    notificationType: "crisis",
    notificationTitle: "Ola de huelgas",
    detect: (state, rng) => detectLaborStrikeWave(state, rng),
    applyEffects: (state) => {
      applyLaborStrikeWaveEffects(state);
      return [];
    },
  },
  {
    eventType: "INFORMALITY_SURGE",
    notificationType: "crisis",
    notificationTitle: "Repunte de informalidad",
    detect: (state, rng) => detectInformalitySurge(state, rng),
  },
];
