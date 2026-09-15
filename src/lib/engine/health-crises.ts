// ─── Crisis sanitarias específicas (Salud-3B-ii) ──────────────────────────────
// Cinco crisis conectadas al catálogo de enfermedades, saturación hospitalaria,
// comercio exterior, corrupción y sistema de justicia.
//
// Cada función de detección recibe GameState + rng y devuelve EventState[].
// La orquestación está en turn.ts PASO 11c.

import type { GameState, EventState, RegionState, TurnNotification, DiseaseStateInput } from "./types";
import type { DiseaseState } from "./diseases";
import { calculateNationalSaturationMortality } from "./indicators";
import { isMedicationShortage, calculateImportCoverage } from "./trade";
import { BALANCE } from "../balance";
import { EDUCATION_CRISIS_DETECTORS } from "./education";
import { ECONOMY_CRISIS_DETECTORS } from "./economic-sectors";
import { SECURITY_CRISIS_DETECTORS } from "./security";
import { DEFENSE_CRISIS_DETECTORS } from "./defense";
import { JUSTICE_CRISIS_DETECTORS } from "./justice-caseload";
import { AGRICULTURE_CRISIS_DETECTORS } from "./agriculture";
import { SOCIAL_DEVELOPMENT_CRISIS_DETECTORS } from "./social-development";
import { INFRASTRUCTURE_CRISIS_DETECTORS } from "./infrastructure";
import { GEOPOLITICS_CRISIS_DETECTORS } from "./geopolitics";
import { ENVIRONMENT_CRISIS_DETECTORS } from "./environment";
import { LABOR_CRISIS_DETECTORS } from "./labor";
import { SCIENCE_TECH_CRISIS_DETECTORS } from "./science-tech";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function healthEfficiency(state: GameState): number {
  const h = state.ministries.find((m) => m.key === "HEALTH");
  return h?.efficiency ?? 50;
}

function healthMinistryId(state: GameState): string | undefined {
  return state.ministries.find((m) => m.key === "HEALTH")?.id;
}

// ─── Crisis 1: Brote epidémico ────────────────────────────────────────────────

/**
 * Detecta brotes epidemicos especificos de enfermedades TRANSMISSIBLES
 * cuyas prevalencias superan el umbral Y la cobertura sanitaria
 * regional de la zona afectada es baja.
 *
 * Reemplaza al viejo EPIDEMIC generico de events.ts.
 */
export function detectDiseaseOutbreak(
  state: GameState,
  rng: () => number,
): EventState[] {
  const events: EventState[] = [];

  const transmissibles = (state.diseases ?? []).filter(
    (d: DiseaseStateInput) => d.category === "TRANSMISSIBLE",
  ) as unknown as DiseaseState[];

  if (transmissibles.length === 0) return events;

  for (const disease of transmissibles) {
    const prev = state.diseasePrevalences.find((p) => p.diseaseId === disease.id);
    if (!prev) continue;

    const currentPrev = prev.currentPrevalence;
    if (currentPrev < BALANCE.OUTBREAK_PREVALENCE_THRESHOLD) continue;

    // Buscar la region con peor cobertura (donde el brote golpea mas)
    let worstRegion: RegionState | undefined;
    let worstCoverage = 100;
    for (const region of state.regions ?? []) {
      const coverage = region.povertyRate < 30
        ? 50 + (region.infrastructureLevel / 2)
        : 30 + (region.infrastructureLevel / 4);
      if (coverage < worstCoverage) {
        worstCoverage = coverage;
        worstRegion = region;
      }
    }

    // Si no hay regiones pero la prevalencia es alta, procede igual
    if (worstRegion && worstCoverage >= BALANCE.OUTBREAK_REGIONAL_COVERAGE_THRESHOLD) continue;

    const excessPrev = currentPrev - BALANCE.OUTBREAK_PREVALENCE_THRESHOLD;
    const severity = Math.min(100, (currentPrev / 100) * 200);
    const prob = BALANCE.OUTBREAK_BASE_PROB * (1 + (excessPrev / BALANCE.OUTBREAK_PREVALENCE_THRESHOLD) * 0.5);

    if (rng() >= prob) continue;

    const duration = BALANCE.OUTBREAK_DURATION_MIN +
      Math.floor(rng() * (BALANCE.OUTBREAK_DURATION_MAX - BALANCE.OUTBREAK_DURATION_MIN + 1));

    const mortalityFactor = BALANCE.OUTBREAK_MORTALITY_MULTIPLIER_MIN +
      (severity / 100) * (BALANCE.OUTBREAK_MORTALITY_MULTIPLIER_MAX - BALANCE.OUTBREAK_MORTALITY_MULTIPLIER_MIN);

    const regionLabel = worstRegion ? ` en ${worstRegion.name}` : "";
    const description = worstRegion
      ? `Brote de ${disease.name}${regionLabel}: prevalencia del ${currentPrev.toFixed(1)}%, cobertura sanitaria ${worstCoverage.toFixed(0)}%.`
      : `Brote de ${disease.name}: prevalencia del ${currentPrev.toFixed(1)}%.`;

    events.push({
      id: `disease-outbreak-${disease.id}-${state.currentYear}-${state.currentMonth}`,
      type: "DISEASE_OUTBREAK",
      severity: Math.round(severity),
      year: state.currentYear,
      month: state.currentMonth,
      description,
      effectsApplied: {
        diseaseId: disease.id,
        mortalityMultiplier: mortalityFactor,
        durationMonths: duration,
        remainingMonths: duration,
        affectedRegionId: worstRegion?.id ?? null,
        autoProposeLaw: severity >= BALANCE.OUTBREAK_AUTO_LAW_SEVERITY_THRESHOLD,
      },
      resolvedAt: null,
    });
    break; // solo un brote por mes para no saturar
  }

  return events;
}

/**
 * Aplica efectos de brotes activos (mortalidad temporal, cada mes).
 * Llamado por PASO 11d en turn.ts.
 */
export function applyOutbreakEffects(
  state: GameState,
  eventsThisMonth: EventState[],
): void {
  // Brotes que empezaron este mes o meses anteriores y siguen activos
  const activeOutbreaks = state.events.filter(
    (e) => e.type === "DISEASE_OUTBREAK" && !e.resolvedAt,
  );

  for (const outbreak of activeOutbreaks) {
    const fx = outbreak.effectsApplied as Record<string, unknown>;
    const remaining = (fx.remainingMonths as number) ?? 0;

    if (remaining <= 0) {
      outbreak.resolvedAt = `${state.currentYear}-${state.currentMonth}`;
      continue;
    }

    // Aplicar multiplicador de mortalidad a la enfermedad este mes
    const diseaseId = fx.diseaseId as string | undefined;
    // El multiplicador se aplica en calculateDiseaseMortality via
    // shortageMultipliers; aqui solo se registra el efecto activo.

    const remainingAfter = remaining - 1;
    fx.remainingMonths = remainingAfter;
    if (remainingAfter <= 0) {
      outbreak.resolvedAt = `${state.currentYear}-${state.currentMonth}`;
    }
  }
}

// ─── Crisis 2: Colapso hospitalario ───────────────────────────────────────────

/**
 * Dispara colapso hospitalario cuando una region tiene saturacion > 150%
 * durante COLLAPSE_CONSECUTIVE_MONTHS consecutivos.
 */
export function detectHospitalCollapse(
  state: GameState,
  rng: () => number,
): EventState[] {
  const events: EventState[] = [];
  if (!state.regions || state.regions.length === 0) return events;

  const sickRate = state.sickRate;
  const saturationHistory = state.consecutiveSaturationMonths ?? {};

  for (const region of state.regions) {
    const beds = (region.healthCoverage?.primary?.beds ?? 0) +
      (region.healthCoverage?.secondary?.beds ?? 0) +
      (region.healthCoverage?.tertiary?.beds ?? 0);

    if (beds <= 0) continue;

    const regionalPop = state.population * (region.populationPercent / 100);
    const sickPop = regionalPop * (sickRate / 100);
    const sickNeedingBeds = sickPop * 0.08; // 8% necesitan hospitalizacion
    const saturationRatio = sickNeedingBeds / beds;

    // Trackear consecutivos
    const prevMonths = saturationHistory[region.id] ?? 0;
    if (saturationRatio > BALANCE.COLLAPSE_SATURATION_THRESHOLD) {
      saturationHistory[region.id] = prevMonths + 1;
    } else {
      saturationHistory[region.id] = 0;
      continue;
    }

    if (saturationHistory[region.id] < BALANCE.COLLAPSE_CONSECUTIVE_MONTHS) continue;

    // Colapso!
    const severity = Math.min(100, Math.round((saturationRatio - 1) * 150));

    // Encontrar clase social dominante en la region (mayor poblacion)
    const classes = state.socialClasses ?? [];
    let dominantClass = classes[0];
    for (const sc of classes) {
      if (sc.populationPercent > (dominantClass?.populationPercent ?? 0)) {
        dominantClass = sc;
      }
    }

    const classLabel = dominantClass ? dominantClass.key : "general";

    saturationHistory[region.id] = 0; // resetear tras disparo

    events.push({
      id: `hospital-collapse-${region.id}-${state.currentYear}-${state.currentMonth}`,
      type: "HOSPITAL_COLLAPSE",
      severity,
      year: state.currentYear,
      month: state.currentMonth,
      description: `Colapso hospitalario en ${region.name}: saturacion del ${(saturationRatio * 100).toFixed(0)}%. La clase ${classLabel} es la mas afectada.`,
      effectsApplied: {
        regionId: region.id,
        saturationRatio,
        mortalityFactor: 1 + BALANCE.COLLAPSE_MORTALITY_FACTOR * severity,
        dominantClassKey: dominantClass?.key,
        approvalPenalty: Math.round(-5 - (severity / 100) * 10),
      },
      resolvedAt: null,
    });

    break; // solo un colapso por mes
  }

  // Persistir el historial de saturacion
  state.consecutiveSaturationMonths = saturationHistory;

  return events;
}

// ─── Crisis 3: Escasez de medicamentos ────────────────────────────────────────

/**
 * Genera notificacion cuando la cobertura de importacion cae bajo el umbral.
 * La mortalidad ya se aplica via calculateDiseaseMortality (Parte II).
 * Solo notifica la transicion: sin escasez → con escasez.
 */
export function detectMedicationShortage(
  state: GameState,
  wasShortage: boolean,
): EventState[] {
  const isShortage = isMedicationShortage(state);
  if (!isShortage || wasShortage) return [];

  const coverage = calculateImportCoverage(state);
  const severity = Math.min(100, Math.round((1 - coverage) * 200));

  return [{
    id: `med-shortage-${state.currentYear}-${state.currentMonth}`,
    type: "MEDICATION_SHORTAGE",
    severity,
    year: state.currentYear,
    month: state.currentMonth,
    description: `Escasez de medicamentos: la cobertura de importacion ha caido al ${(coverage * 100).toFixed(0)}% (umbral: ${Math.round(BALANCE.TRADE_SHORTAGE_COVERAGE_THRESHOLD * 100)}%). La mortalidad por enfermedades cronicas, transmisibles y de salud mental aumenta.`,
    effectsApplied: { coverage, shortageMultiplier: 1 + severity / 100 },
    resolvedAt: null,
  }];
}

// ─── Crisis 4: Escándalo de mala praxis ───────────────────────────────────────

/**
 * Escandalo aleatorio de mala praxis. Probabilidad escala con
 * internalCorruption del Ministerio de Salud.
 * Si se dispara, busca un director de hospitales y abre investigacion
 * judicial automatica contra el.
 */
export function detectMalpracticeScandal(
  state: GameState,
  rng: () => number,
): EventState[] {
  const healthMinistry = state.ministries.find((m) => m.key === "HEALTH");
  const corruption = healthMinistry?.internalCorruption ?? 0;

  const corruptionFactor = Math.max(0, (corruption - BALANCE.MALPRACTICE_CORRUPTION_THRESHOLD) / 100);
  const prob = BALANCE.MALPRACTICE_BASE_PROB * (1 + corruptionFactor * 3);

  if (rng() >= prob) return [];

  // Buscar directores del Ministerio de Salud
  const hId = healthMinistryId(state);
  const directors = state.officials.filter(
    (o) => o.role === "MINISTRY_DIRECTOR" && o.ministryId === hId && o.status === "ACTIVE",
  );

  if (directors.length === 0) return [];

  // Elegir el director con mayor skill (mas visible) o aleatorio
  const target = directors.reduce((best, d) =>
    (d.skill ?? 50) > (best.skill ?? 50) ? d : best,
    directors[0]);

  const severity = Math.min(100, Math.round(corruption * 1.2));
  const reputationHit = Math.round(severity / 2);

  return [{
    id: `malpractice-${target.id}-${state.currentYear}-${state.currentMonth}`,
    type: "MALPRACTICE_SCANDAL",
    severity,
    year: state.currentYear,
    month: state.currentMonth,
    description: `Escandalo de mala praxis: el director ${target.name} del Ministerio de Salud ha sido vinculado a negligencias hospitalarias. Corrupcion interna del ministerio: ${corruption.toFixed(0)}%.`,
    effectsApplied: {
      directorOfficialId: target.id,
      reputationHit,
      approvalPenalty: -Math.round(severity / 5),
      opensJudicialCase: true,
    },
    resolvedAt: null,
  }];
}

// ─── Crisis 5: Avance médico ──────────────────────────────────────────────────

/**
 * Evento positivo: avance medico aleatorio.
 * Mayor probabilidad si:
 *   A. Se completo un LRD MEDICAL_RESEARCH este mes → 30%
 *   B. HEALTH.efficiency >= 70 por 3+ meses consecutivos → 15%/mes
 * Toma la probabilidad maxima entre A y B.
 * Reduce mortalityRate de 1 enfermedad aleatoria en 20%.
 * Cada enfermedad solo puede beneficiarse 1 vez.
 */
export function detectMedicalBreakthrough(
  state: GameState,
  rng: () => number,
  researchCompletedThisMonth: boolean,
  alreadyBenefitedDiseaseIds: string[],
): EventState[] {
  if (!state.diseases || state.diseases.length === 0) return [];

  const eff = healthEfficiency(state);
  const streak = state.healthEfficiencyStreak ?? 0;

  let prob = 0;
  if (researchCompletedThisMonth) {
    prob = Math.max(prob, BALANCE.BREAKTHROUGH_RESEARCH_PROB);
  }
  if (eff >= BALANCE.BREAKTHROUGH_EFFICIENCY_THRESHOLD && streak >= BALANCE.BREAKTHROUGH_EFFICIENCY_STREAK) {
    prob = Math.max(prob, BALANCE.BREAKTHROUGH_EFFICIENCY_PROB);
  }

  if (prob <= 0 || rng() >= prob) return [];

  // Elegir una enfermedad que no haya recibido breakthrough aun
  const eligible = (state.diseases as unknown as DiseaseState[]).filter(
    (d) => !alreadyBenefitedDiseaseIds.includes(d.id),
  );

  if (eligible.length === 0) return [];

  const disease = eligible[Math.floor(rng() * eligible.length)];

  // Aplicar reduccion de mortalidad (20% del valor actual, con piso 5%)
  const originalMortality = disease.mortalityRate;
  const newMortality = Math.max(
    originalMortality * BALANCE.BREAKTHROUGH_MORTALITY_FLOOR_RATIO,
    originalMortality * BALANCE.BREAKTHROUGH_MORTALITY_REDUCTION,
  );
  disease.mortalityRate = newMortality;
  const reductionPct = Math.round((1 - newMortality / originalMortality) * 100);

  const severity = 30 + Math.floor(rng() * 21); // 30-50

  return [{
    id: `medical-breakthrough-${disease.id}-${state.currentYear}-${state.currentMonth}`,
    type: "MEDICAL_BREAKTHROUGH",
    severity,
    year: state.currentYear,
    month: state.currentMonth,
    description: `Avance medico: nuevos tratamientos para ${disease.name} reducen su mortalidad en un ${reductionPct}%. La comunidad cientifica celebra el hallazgo.`,
    effectsApplied: {
      diseaseId: disease.id,
      diseaseName: disease.name,
      mortalityBefore: originalMortality,
      mortalityAfter: newMortality,
      reductionPct,
      alreadyBenefited: true,
    },
    resolvedAt: null,
  }];
}

// ─── Tracking de streaks ──────────────────────────────────────────────────────

/**
 * Actualiza el contador de meses consecutivos con alta eficiencia en Salud.
 * Llamado en cada PASO del motor.
 */
export function updateEfficiencyStreak(state: GameState): void {
  const eff = healthEfficiency(state);
  if (eff >= BALANCE.BREAKTHROUGH_EFFICIENCY_THRESHOLD) {
    state.healthEfficiencyStreak = (state.healthEfficiencyStreak ?? 0) + 1;
  } else {
    state.healthEfficiencyStreak = 0;
  }
}

// ─── Registro de crisis por ministerio (F1.3) ──────────────────────────────
// Antes, turn.ts PASO 11c/11d invocaba cada una de las 5 funciones detectX
// de este archivo por nombre, en secuencia, con notificaciones y logica de
// "auto-proponer ley"/"abrir caso judicial" entretejidas inline. Añadir una
// crisis de otro ministerio significaba editar ese bloque de turn.ts.
//
// CRISIS_DETECTORS generaliza eso: turn.ts recorre el registro sin conocer
// detalles especificos de cada crisis — añadir una crisis nueva es añadir
// una entrada aqui (o en el registro de otro ministerio), no tocar turn.ts.
//
// Las 5 funciones detectX/applyOutbreakEffects de arriba quedan intactas
// (mismas firmas, mismo comportamiento) — el registro solo las envuelve.

/** Contexto agnostico de ministerio que turn.ts arma una vez por turno. */
export interface CrisisContext {
  /** Tipos de LRD (LRDecisionType) que se completaron este mes. */
  completedLRDTypes: string[];
  /** Aprobación general del gobierno este mes (F3.1: la usa BRAIN_DRAIN). */
  generalApproval: number;
}

export interface CrisisDetector {
  eventType: string;
  notificationType: TurnNotification["type"];
  notificationTitle: string;
  detect: (state: GameState, rng: () => number, ctx: CrisisContext) => EventState[];
  /** Efecto posterior a la deteccion (ej: abrir caso judicial). Puede generar notificaciones propias. */
  applyEffects?: (state: GameState, rng: () => number) => TurnNotification[];
}

/**
 * Efecto de un escandalo de mala praxis detectado este mes: baja la
 * reputacion del director senalado y abre caso judicial automatico si hay
 * fiscal y juez disponibles. Antes vivia inline en turn.ts PASO 11d.
 */
export function applyMalpracticeEffects(
  state: GameState,
  rng: () => number,
): TurnNotification[] {
  const notifications: TurnNotification[] = [];

  const eventsThisMonth = state.events.filter(
    (e) =>
      e.year === state.currentYear &&
      e.month === state.currentMonth &&
      e.type === "MALPRACTICE_SCANDAL",
  );

  for (const ev of eventsThisMonth) {
    const fx = ev.effectsApplied as Record<string, unknown>;
    const dirId = fx.directorOfficialId as string | undefined;
    if (!dirId || !fx.opensJudicialCase) continue;

    const target = state.officials.find((o) => o.id === dirId);
    if (!target) continue;

    target.reputation = Math.max(0, target.reputation - ((fx.reputationHit as number) ?? 0));

    const prosecutors = state.officials.filter((o) => o.role === "PROSECUTOR" && o.status === "ACTIVE");
    const judges = state.officials.filter((o) => o.role === "JUDGE" && o.status === "ACTIVE");
    if (prosecutors.length === 0 || judges.length === 0) continue;

    state.judicialCases.push({
      id: `auto-malpractice-${dirId}-${state.currentYear}-${state.currentMonth}`,
      defendantOfficialId: dirId,
      caseType: "CORRUPTION",
      currentPhase: "INVESTIGATION",
      monthsInPhase: 0,
      evidenceStrength: 40 + Math.floor(rng() * 30),
      prosecutorId: prosecutors[0].id,
      judgeId: judges[0].id,
      verdict: null,
      sentenceMonths: null,
    });
    target.status = "INVESTIGATED";

    notifications.push({
      type: "case",
      title: "Caso abierto por mala praxis",
      description: `Se ha abierto una investigacion judicial contra ${target.name} por el escandalo de mala praxis en el Ministerio de Salud.`,
    });
  }

  return notifications;
}

/** Las 5 crisis de Salud-3B-ii, envueltas para el registro generico. */
export const HEALTH_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "DISEASE_OUTBREAK",
    notificationType: "crisis",
    notificationTitle: "Brote epidémico",
    detect: (state, rng) => detectDiseaseOutbreak(state, rng),
    applyEffects: (state) => {
      // El 2do parametro de applyOutbreakEffects no se usa internamente
      // (lee state.events directamente) — se mantiene por compatibilidad.
      applyOutbreakEffects(state, []);
      return [];
    },
  },
  {
    eventType: "HOSPITAL_COLLAPSE",
    notificationType: "crisis",
    notificationTitle: "Colapso hospitalario",
    detect: (state, rng) => detectHospitalCollapse(state, rng),
  },
  {
    eventType: "MEDICATION_SHORTAGE",
    notificationType: "crisis",
    notificationTitle: "Escasez de medicamentos",
    detect: (state) => {
      const wasShortage = state.events.some(
        (e) => e.type === "MEDICATION_SHORTAGE" && !e.resolvedAt,
      );
      return detectMedicationShortage(state, wasShortage);
    },
  },
  {
    eventType: "MALPRACTICE_SCANDAL",
    notificationType: "crisis",
    notificationTitle: "Escándalo de mala praxis",
    detect: (state, rng) => detectMalpracticeScandal(state, rng),
    applyEffects: (state, rng) => applyMalpracticeEffects(state, rng),
  },
  {
    eventType: "MEDICAL_BREAKTHROUGH",
    notificationType: "info",
    notificationTitle: "Avance médico",
    detect: (state, rng, ctx) => {
      const researchCompletedThisMonth = ctx.completedLRDTypes.includes("MEDICAL_RESEARCH");
      const alreadyBenefitedDiseaseIds = state.events
        .filter((e) => e.type === "MEDICAL_BREAKTHROUGH" && e.effectsApplied)
        .map((e) => (e.effectsApplied as Record<string, unknown>).diseaseId as string)
        .filter(Boolean);
      return detectMedicalBreakthrough(state, rng, researchCompletedThisMonth, alreadyBenefitedDiseaseIds);
    },
  },
];

/**
 * Registro de crisis por ministerio (MinistryKey). turn.ts PASO 11c/11d
 * recorre todas las entradas sin conocer el ministerio de cada una.
 */
export const CRISIS_DETECTORS: Record<string, CrisisDetector[]> = {
  HEALTH: HEALTH_CRISIS_DETECTORS,
  EDUCATION: EDUCATION_CRISIS_DETECTORS,
  ECONOMY: ECONOMY_CRISIS_DETECTORS,
  SECURITY: SECURITY_CRISIS_DETECTORS,
  DEFENSE: DEFENSE_CRISIS_DETECTORS,
  JUSTICE: JUSTICE_CRISIS_DETECTORS,
  AGRICULTURE: AGRICULTURE_CRISIS_DETECTORS,
  SOCIAL_DEVELOPMENT: SOCIAL_DEVELOPMENT_CRISIS_DETECTORS,
  INFRASTRUCTURE: INFRASTRUCTURE_CRISIS_DETECTORS,
  // Sin ministerio real: geopolitica no siembra FOREIGN_AFFAIRS en esta
  // sesion (ver geopolitics.ts). La clave solo agrupa — turn.ts itera
  // Object.values(CRISIS_DETECTORS), ignora las claves.
  GEOPOLITICS: GEOPOLITICS_CRISIS_DETECTORS,
  ENVIRONMENT: ENVIRONMENT_CRISIS_DETECTORS,
  LABOR: LABOR_CRISIS_DETECTORS,
  SCIENCE_TECH: SCIENCE_TECH_CRISIS_DETECTORS,
};
