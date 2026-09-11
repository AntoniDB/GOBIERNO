// ─── Ministerio de Educación — núcleo común (F3.1, Fase 3) ────────────────────
// Primer ministerio profundizado siguiendo el patrón que dejó lista la
// Fase 1 (registros en programs.ts/long-running-decisions.ts/health-crises.ts)
// más el ya existente resource-balance.ts. Las 4 piezas del núcleo común:
//
//  1. Catálogo propio — EducationLevel (PRIMARY/SECONDARY/TERTIARY), sustituye
//     al `educationLevel` agregado (solo eficiencia×presupuesto) que nunca
//     leyó las sub-decisiones primaria/secundaria/superior ni enfoqueSTEM.
//  2. Programas — SCHOLARSHIP_PROGRAM, LITERACY_CAMPAIGN, TEACHER_TRAINING.
//  3. Recursos cross-ministry — produce `teachers` (autoconsumido: primaria/
//     secundaria necesitan planta docente) y `engineers` (sin consumidor
//     aún, igual que medical_professionals antes de que existiera Salud).
//  4. Crisis — TEACHER_STRIKE, BRAIN_DRAIN.
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import type {
  GameState,
  EducationLevelState,
  MinistryState,
  EventState,
} from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";
import type { CrisisDetector, CrisisContext } from "./health-crises";

const LEVELS: EducationLevelState["level"][] = ["PRIMARY", "SECONDARY", "TERTIARY"];

/** Clave de sub-decision (0-100, suman 100) por nivel. */
const SHARE_KEY: Record<EducationLevelState["level"], string> = {
  PRIMARY: "primaria",
  SECONDARY: "secundaria",
  TERTIARY: "superior",
};

function findEducationMinistry(state: GameState): MinistryState | undefined {
  return state.ministries.find((m) => m.key === "EDUCATION" || m.key === "educacion");
}

function levelShare(ministry: MinistryState | undefined, level: EducationLevelState["level"]): number {
  const raw = ministry?.subDecisions?.[SHARE_KEY[level]];
  if (typeof raw === "number") return raw;
  return 100 / LEVELS.length; // reparto igualitario si nunca se toco el slider
}

// ─── Catálogo: recalculo mensual ────────────────────────────────────────────

/**
 * Calidad educativa de un nivel: base + impacto del ministerio ponderado por
 * la proporcion del presupuesto que ese nivel recibe (relativa a un reparto
 * igualitario de 33.33%), atenuada por escasez de docentes.
 *
 * Con reparto perfectamente balanceado (33/33/34) y sin escasez de
 * docentes, converge al mismo valor que el calculo legacy
 * (indicators.ts:calculateEducation) — ver calculateAggregateEducationLevel.
 */
export function calculateLevelQuality(
  state: GameState,
  level: EducationLevelState["level"],
  teacherFactor: number,
): number {
  const ministry = findEducationMinistry(state);
  const ministryImpact = getMinistryImpact(state, "educacion");
  const share = levelShare(ministry, level);
  const shareFactor = share / BALANCE.EDUCATION_LEVEL_SHARE_BASELINE;

  const raw =
    BALANCE.EDUCATION_BASE + BALANCE.EDUCATION_EDU_FACTOR * ministryImpact * shareFactor;

  return Math.max(0, Math.min(100, raw * teacherFactor));
}

/** Matrícula: sube con calidad, baja con pobreza nacional. */
export function calculateEnrollmentRate(qualityIndex: number, povertyRate: number): number {
  const raw =
    BALANCE.EDUCATION_ENROLLMENT_BASE +
    BALANCE.EDUCATION_ENROLLMENT_QUALITY_FACTOR * qualityIndex +
    BALANCE.EDUCATION_ENROLLMENT_POVERTY_FACTOR * povertyRate;
  return Math.max(0, Math.min(100, raw));
}

/** Deserción: baja con calidad, sube con pobreza nacional. */
export function calculateDropoutRate(qualityIndex: number, povertyRate: number): number {
  const raw =
    BALANCE.EDUCATION_DROPOUT_BASE +
    BALANCE.EDUCATION_DROPOUT_QUALITY_FACTOR * qualityIndex +
    BALANCE.EDUCATION_DROPOUT_POVERTY_FACTOR * povertyRate;
  return Math.max(0, Math.min(100, raw));
}

/** Finalización: de los matriculados, cuántos no desertan. */
export function calculateCompletionRate(enrollmentRate: number, dropoutRate: number): number {
  return Math.max(0, Math.min(100, enrollmentRate * (1 - dropoutRate / 100)));
}

/**
 * Factor de escasez de docentes en [0.5, 1.0] — analogo a
 * calculateHospitalOperationalFactor en medical-professionals.ts. Sin
 * stock registrado (partida sin backfill aun) devuelve 1.0 (sin penalidad).
 */
export function calculateTeacherFactor(state: GameState): number {
  const demand = calculateTeacherDemand(state);
  if (demand <= 0) return 1.0;

  const stock = (state.resourceStocks ?? []).find((s) => s.resourceType === "teachers")?.quantity ?? demand;
  if (stock >= demand) return 1.0;

  const ratio = stock / demand;
  return Math.max(0.5, ratio);
}

/** Converge `prev` hacia `target` a razon de `rate` por turno. Sin valor previo
 *  (catalogo recien sembrado), usa el objetivo directo — ver EDUCATION_CATALOG_DRIFT_RATE. */
function driftToward(prev: number | undefined, target: number, rate: number): number {
  if (prev === undefined) return target;
  return prev + (target - prev) * rate;
}

/**
 * Recalcula el catálogo completo de niveles educativos. Se llama una vez
 * por turno (turn.ts) después de que la eficiencia ministerial y la
 * pobreza del mes ya están actualizadas.
 *
 * qualityIndex/enrollmentRate/dropoutRate CONVERGEN hacia el objetivo de
 * formula (drift) en vez de saltar de golpe — de lo contrario, PASO 8
 * (que llama a esta funcion) borraria en el mismo turno cualquier bono que
 * un programa (PASO 4c, antes) acabe de aplicar sobre estos mismos campos.
 * Ver EDUCATION_CATALOG_DRIFT_RATE en balance.ts para el postmortem completo.
 */
export function updateEducationLevels(state: GameState): EducationLevelState[] {
  const teacherFactor = calculateTeacherFactor(state);
  const existing = new Map((state.educationLevels ?? []).map((l) => [l.level, l]));
  const rate = BALANCE.EDUCATION_CATALOG_DRIFT_RATE;

  return LEVELS.map((level) => {
    const prev = existing.get(level);

    const targetQuality = calculateLevelQuality(state, level, teacherFactor);
    const qualityIndex = driftToward(prev?.qualityIndex, targetQuality, rate);

    const targetEnrollment = calculateEnrollmentRate(qualityIndex, state.povertyRate);
    const enrollmentRate = driftToward(prev?.enrollmentRate, targetEnrollment, rate);

    const targetDropout = calculateDropoutRate(qualityIndex, state.povertyRate);
    const dropoutRate = driftToward(prev?.dropoutRate, targetDropout, rate);

    const completionRate = calculateCompletionRate(enrollmentRate, dropoutRate);

    return {
      id: prev?.id ?? `edu-level-${level}`,
      level,
      enrollmentRate: Math.round(enrollmentRate * 100) / 100,
      dropoutRate: Math.round(dropoutRate * 100) / 100,
      completionRate: Math.round(completionRate * 100) / 100,
      qualityIndex: Math.round(qualityIndex * 100) / 100,
    };
  });
}

/**
 * Agrega el catálogo a un solo número para mantener `state.educationLevel`
 * (leído por otros sistemas que no conocen el catálogo). Promedio simple —
 * los 3 niveles pesan igual, independiente de su enrollment relativo.
 */
export function calculateAggregateEducationLevel(levels: EducationLevelState[]): number {
  if (levels.length === 0) return 0;
  const sum = levels.reduce((acc, l) => acc + l.qualityIndex, 0);
  return Math.round((sum / levels.length) * 100) / 100;
}

// ─── Recursos cross-ministry: docentes e ingenieros ────────────────────────

/**
 * output_docentes = (shareSuperior/100) × (efficiency/100) × population × factor
 * Análogo a calculateMedicalProduction (medical-professionals.ts).
 */
export function calculateTeacherProduction(state: GameState): number {
  const edu = findEducationMinistry(state);
  if (!edu) return 0;
  const share = levelShare(edu, "TERTIARY");
  return (
    (share / 100) * (edu.efficiency / 100) * state.population * BALANCE.TEACHER_PRODUCTION_FACTOR
  );
}

/**
 * demanda_docentes = Σ(enrollmentRate% × poblacion × shareDemografico) / ratio
 * Primaria y secundaria son las que consumen planta docente (superior forma
 * a los propios docentes, no los consume masivamente en el aula).
 */
export function calculateTeacherDemand(state: GameState): number {
  const primary = (state.educationLevels ?? []).find((l) => l.level === "PRIMARY");
  const secondary = (state.educationLevels ?? []).find((l) => l.level === "SECONDARY");

  const primaryStudents =
    ((primary?.enrollmentRate ?? 70) / 100) *
    state.population *
    BALANCE.EDUCATION_PRIMARY_POPULATION_SHARE;
  const secondaryStudents =
    ((secondary?.enrollmentRate ?? 70) / 100) *
    state.population *
    BALANCE.EDUCATION_SECONDARY_POPULATION_SHARE;

  return (primaryStudents + secondaryStudents) / BALANCE.STUDENTS_PER_TEACHER_RATIO;
}

/**
 * output_ingenieros = (shareSuperior/100) × (enfoqueSTEM/100) × (efficiency/100) × population × factor
 * Sin consumidor todavía — se acumula en stock nacional a la espera de
 * Economía-3/Infraestructura, igual que medical_professionals esperó a
 * que existiera Salud.
 */
export function calculateEngineerProduction(state: GameState): number {
  const edu = findEducationMinistry(state);
  if (!edu) return 0;
  const share = levelShare(edu, "TERTIARY");
  const stemFocus = (edu.subDecisions?.enfoqueSTEM as number | undefined) ?? 50;
  return (
    (share / 100) *
    (stemFocus / 100) *
    (edu.efficiency / 100) *
    state.population *
    BALANCE.ENGINEER_PRODUCTION_FACTOR
  );
}

// ─── Programas operativos ───────────────────────────────────────────────────

function findLevel(state: GameState, level: EducationLevelState["level"]): EducationLevelState | undefined {
  return (state.educationLevels ?? []).find((l) => l.level === level);
}

/** Becas estudiantiles: baja dropoutRate en TERTIARY hacia un minimo. */
export function applyScholarshipProgram(state: GameState): void {
  const level = findLevel(state, "TERTIARY");
  if (!level) return;
  const min = level.dropoutRate * BALANCE.SCHOLARSHIP_DROPOUT_MIN_RATIO;
  level.dropoutRate = Math.max(min, level.dropoutRate - BALANCE.SCHOLARSHIP_DROPOUT_REDUCTION);
}

/** Alfabetización: sube enrollmentRate en PRIMARY hacia un maximo. */
export function applyLiteracyCampaign(state: GameState): void {
  const level = findLevel(state, "PRIMARY");
  if (!level) return;
  level.enrollmentRate = Math.min(
    BALANCE.LITERACY_ENROLLMENT_MAX,
    level.enrollmentRate + BALANCE.LITERACY_ENROLLMENT_INCREASE,
  );
}

/** Formación docente: sube qualityIndex en los 3 niveles hacia un maximo. */
export function applyTeacherTrainingProgram(state: GameState): void {
  for (const level of state.educationLevels ?? []) {
    level.qualityIndex = Math.min(
      BALANCE.TEACHER_TRAINING_QUALITY_MAX,
      level.qualityIndex + BALANCE.TEACHER_TRAINING_QUALITY_INCREASE,
    );
  }
}

// ─── Crisis: TEACHER_STRIKE y BRAIN_DRAIN ──────────────────────────────────

/**
 * Huelga docente: el nivel peor pagado (menor qualityIndex, proxy de
 * subinversión sostenida) puede entrar en huelga. Penaliza su qualityIndex
 * temporalmente (revertido en applyTeacherStrikeEffects tras la duracion).
 */
export function detectTeacherStrike(state: GameState, rng: () => number): EventState[] {
  const worst = [...(state.educationLevels ?? [])].sort((a, b) => a.qualityIndex - b.qualityIndex)[0];
  if (!worst || worst.qualityIndex >= BALANCE.TEACHER_STRIKE_QUALITY_THRESHOLD) return [];
  if (rng() >= BALANCE.TEACHER_STRIKE_BASE_PROB) return [];

  const levelLabel = LEVEL_LABEL[worst.level];
  return [{
    id: `teacher-strike-${worst.level}-${state.currentYear}-${state.currentMonth}`,
    type: "TEACHER_STRIKE",
    severity: Math.round(100 - worst.qualityIndex),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Huelga docente en el nivel ${levelLabel}: la calidad educativa lleva meses por debajo del umbral aceptable. Las clases se suspenden temporalmente.`,
    effectsApplied: {
      level: worst.level,
      qualityPenalty: BALANCE.TEACHER_STRIKE_QUALITY_PENALTY,
      durationMonths: BALANCE.TEACHER_STRIKE_DURATION_MONTHS,
      remainingMonths: BALANCE.TEACHER_STRIKE_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Aplica/decrementa el efecto de huelgas activas sobre el nivel afectado. */
export function applyTeacherStrikeEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "TEACHER_STRIKE" && !e.resolvedAt);
  for (const strike of active) {
    const fx = strike.effectsApplied as Record<string, unknown>;
    const level = findLevel(state, fx.level as EducationLevelState["level"]);
    const remaining = (fx.remainingMonths as number) ?? 0;

    if (level && remaining > 0) {
      level.qualityIndex = Math.max(0, level.qualityIndex - (fx.qualityPenalty as number));
    }

    fx.remainingMonths = remaining - 1;
    if ((fx.remainingMonths as number) <= 0) {
      strike.resolvedAt = `${state.currentYear}-${state.currentMonth}`;
    }
  }
}

/**
 * Fuga de cerebros: con aprobación general baja, parte del stock de
 * profesionales formados (engineers/teachers) emigra en vez de quedarse.
 */
export function detectBrainDrain(
  state: GameState,
  rng: () => number,
  generalApproval: number,
): EventState[] {
  if (generalApproval >= BALANCE.BRAIN_DRAIN_APPROVAL_THRESHOLD) return [];
  if (rng() >= BALANCE.BRAIN_DRAIN_BASE_PROB) return [];

  const engineersStock = (state.resourceStocks ?? []).find((s) => s.resourceType === "engineers")?.quantity ?? 0;
  const teachersStock = (state.resourceStocks ?? []).find((s) => s.resourceType === "teachers")?.quantity ?? 0;
  if (engineersStock <= 0 && teachersStock <= 0) return [];

  return [{
    id: `brain-drain-${state.currentYear}-${state.currentMonth}`,
    type: "BRAIN_DRAIN",
    severity: Math.round(100 - generalApproval),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Fuga de cerebros: la baja aprobación al gobierno empuja a profesionales formados a emigrar en busca de mejores oportunidades.`,
    effectsApplied: {
      engineersLost: Math.round(engineersStock * BALANCE.BRAIN_DRAIN_STOCK_LOSS_RATIO),
      teachersLost: Math.round(teachersStock * BALANCE.BRAIN_DRAIN_STOCK_LOSS_RATIO),
    },
    resolvedAt: null,
  }];
}

/** Descuenta del stock nacional lo que emigró este mes. */
export function applyBrainDrainEffects(state: GameState): void {
  const eventsThisMonth = state.events.filter(
    (e) => e.type === "BRAIN_DRAIN" && e.year === state.currentYear && e.month === state.currentMonth,
  );
  for (const ev of eventsThisMonth) {
    const fx = ev.effectsApplied as Record<string, unknown>;
    for (const resourceType of ["engineers", "teachers"] as const) {
      const lostKey = resourceType === "engineers" ? "engineersLost" : "teachersLost";
      const lost = (fx[lostKey] as number) ?? 0;
      if (lost <= 0) continue;
      const stock = state.resourceStocks.find((s) => s.resourceType === resourceType);
      if (stock) stock.quantity = Math.max(0, stock.quantity - lost);
    }
  }
}

const LEVEL_LABEL: Record<EducationLevelState["level"], string> = {
  PRIMARY: "primario",
  SECONDARY: "secundario",
  TERTIARY: "superior",
};

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const EDUCATION_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "TEACHER_STRIKE",
    notificationType: "crisis",
    notificationTitle: "Huelga docente",
    detect: (state, rng) => detectTeacherStrike(state, rng),
    applyEffects: (state) => {
      applyTeacherStrikeEffects(state);
      return [];
    },
  },
  {
    eventType: "BRAIN_DRAIN",
    notificationType: "crisis",
    notificationTitle: "Fuga de cerebros",
    detect: (state, rng, ctx: CrisisContext) => detectBrainDrain(state, rng, ctx.generalApproval),
    applyEffects: (state) => {
      applyBrainDrainEffects(state);
      return [];
    },
  },
];
