// ─── Programas operativos del Ministerio de Salud (Salud-3A Capa D) ───────────
// Programas persistentes lanzables por el Ministro (sin aprobacion del Senado).
// Tipos:
//   1. VACCINATION_CAMPAIGN — elegir enfermedad con hasVaccine=true, baja su
//      prevalencia hacia un minimo proporcional a prevalenceBase mientras activa.
//      Al desactivar, la prevalencia sube lentamente hacia prevalenceBase.
//   2. PREVENTION_EDUCATION — abate transmisibles + cronicos de forma transversal.
//   3. MENTAL_HEALTH_PROGRAM — abate depresion, ansiedad, adicciones; ademas da
//      bonus de aprobacion a POVERTY y MIDDLE mientras activo.
//
// Costo mensual fijo descontado del tesoro automaticamente, igual que las LRD.
// Los efectos se aplican sobre state.diseasePrevalences cada mes.
//
// Tipos 4 (construccion de hospital) y 5 (investigacion) usan el sistema LRD
// generico de long-running-decisions.ts, no este modulo. La configuracion de
// los costos/duraciones vive en balance.ts.

import type {
  GameState,
  TurnInput,
  MinistryProgramState,
  DiseaseStateInput,
  TurnNotification,
} from "./types";
import { BALANCE, scaleByPopulation } from "../balance";
import {
  applyScholarshipProgram,
  applyLiteracyCampaign,
  applyTeacherTrainingProgram,
} from "./education";
import {
  applyEmploymentPlanBonus,
  applySmeCreditProgram,
  applyExportPromotionProgram,
} from "./economic-sectors";
import {
  applyCommunityPolicingProgram,
  applyAntiTraffickingTaskforceProgram,
  applyPrisonReformProgram,
} from "./security";
import {
  applyMilitaryModernizationProgram,
  applyOfficerLoyaltyProgram,
  applyCivicActionProgram,
} from "./defense";
import {
  applyAntiCorruptionTaskforceProgram,
  applyFastTrackCourtsProgram,
  applyJudicialTrainingProgram,
} from "./justice-caseload";
import {
  applySmallholderSupportProgram,
  applyAgribusinessModernizationProgram,
  applyRuralInfrastructureProgram,
} from "./agriculture";
import {
  applyChildWelfareProgram,
  applyElderlyPensionProgram,
  applyWomenEmpowermentProgram,
} from "./social-development";
import {
  applyRuralElectrificationProgram,
  applyBroadbandExpansionProgram,
  applyInfrastructureMaintenanceProgram,
} from "./infrastructure";
import {
  applyFormalizationIncentiveProgram,
  applyUnemploymentInsuranceProgram,
  applyVocationalTrainingProgram,
} from "./labor";
import {
  applyResearchGrantsProgram,
  applyTechTransferOfficeProgram,
  applyInternationalCollaborationProgram,
} from "./science-tech";

/**
 * Catalogo de enfermedades que tienen vacuna disponible.
 * El jugador solo puede elegir una de estas para VACCINATION_CAMPAIGN.
 */
export function getVaccineDiseases(state: GameState): DiseaseStateInput[] {
  return (state.diseases ?? []).filter((d) => d.hasVaccine);
}

/**
 * Catalogo de enfermedades de salud mental (Depresion, Ansiedad, Adicciones).
 */
export function getMentalHealthDiseases(state: GameState): DiseaseStateInput[] {
  return (state.diseases ?? []).filter((d) => d.category === "MENTAL_HEALTH");
}

/**
 * Perfil de un tipo de programa (ProgramType): a que ministerio pertenece,
 * como se etiqueta en UI, su costo base y su efecto al aplicarse cada mes.
 * El motor central (applyProgramEffects, defaultCostFor, programLabel) itera
 * sobre este registro sin conocer detalles especificos de cada tipo — añadir
 * un programa nuevo (otro ministerio) es añadir una entrada aqui, no
 * reescribir esas funciones ni tocar turn.ts (que ya llama a
 * createNewPrograms/advancePrograms de forma agnostica desde PASO 4c).
 */
export interface ProgramProfile {
  ministryKey: string;
  label: (prog: MinistryProgramState) => string;
  /** Costo mensual base, calibrado contra REFERENCE_POPULATION (balance.ts). */
  baseCost: number;
  /** Efecto mensual mientras el programa esta ACTIVE. Opcional. */
  applyEffect?: (state: GameState, prog: MinistryProgramState) => void;
}

function buildDiseasesById(state: GameState): Map<string, DiseaseStateInput> {
  return new Map((state.diseases ?? []).map((d) => [d.id, d]));
}

export const MINISTRY_PROGRAM_PROFILES: Record<string, ProgramProfile> = {
  VACCINATION_CAMPAIGN: {
    ministryKey: "HEALTH",
    label: (prog) => `Campaña de vacunación — ${prog.parameters.diseaseName ?? prog.parameters.diseaseId ?? "enfermedad"}`,
    baseCost: BALANCE.PROGRAM_VACCINATION_COST,
    applyEffect: (state, prog) => applyVaccinationCampaign(state, prog, buildDiseasesById(state)),
  },
  PREVENTION_EDUCATION: {
    ministryKey: "HEALTH",
    label: () => "Programa de prevención sanitaria",
    baseCost: BALANCE.PROGRAM_PREVENTION_COST,
    applyEffect: (state, prog) => applyPreventionEducation(state, prog, buildDiseasesById(state)),
  },
  MENTAL_HEALTH_PROGRAM: {
    ministryKey: "HEALTH",
    label: () => "Programa de salud mental",
    baseCost: BALANCE.PROGRAM_MENTAL_HEALTH_COST,
    applyEffect: (state, prog) => applyMentalHealthProgram(state, prog, buildDiseasesById(state)),
  },
  // F3.1 — Ministerio de Educación (labels estaticos: a diferencia de la
  // vacunacion de Salud, ningun programa de Educacion parametriza por
  // enfermedad/entidad elegida).
  SCHOLARSHIP_PROGRAM: {
    ministryKey: "EDUCATION",
    label: () => "Becas estudiantiles",
    baseCost: BALANCE.PROGRAM_SCHOLARSHIP_COST,
    applyEffect: (state) => applyScholarshipProgram(state),
  },
  LITERACY_CAMPAIGN: {
    ministryKey: "EDUCATION",
    label: () => "Campaña de alfabetización",
    baseCost: BALANCE.PROGRAM_LITERACY_COST,
    applyEffect: (state) => applyLiteracyCampaign(state),
  },
  TEACHER_TRAINING: {
    ministryKey: "EDUCATION",
    label: () => "Formación docente",
    baseCost: BALANCE.PROGRAM_TEACHER_TRAINING_COST,
    applyEffect: (state) => applyTeacherTrainingProgram(state),
  },
  // F3.2 — Ministerio de Economía
  EMPLOYMENT_PLAN: {
    ministryKey: "ECONOMY",
    label: () => "Plan de empleo",
    baseCost: BALANCE.PROGRAM_EMPLOYMENT_PLAN_COST,
    applyEffect: (state) => applyEmploymentPlanBonus(state),
  },
  SME_CREDIT: {
    ministryKey: "ECONOMY",
    label: () => "Crédito a PyMEs",
    baseCost: BALANCE.PROGRAM_SME_CREDIT_COST,
    applyEffect: (state) => applySmeCreditProgram(state),
  },
  EXPORT_PROMOTION: {
    ministryKey: "ECONOMY",
    label: () => "Promoción de exportaciones",
    baseCost: BALANCE.PROGRAM_EXPORT_PROMOTION_COST,
    applyEffect: (state) => applyExportPromotionProgram(state),
  },
  // F3.3 — Ministerio de Seguridad
  COMMUNITY_POLICING: {
    ministryKey: "SECURITY",
    label: () => "Patrullaje comunitario",
    baseCost: BALANCE.PROGRAM_COMMUNITY_POLICING_COST,
    applyEffect: (state) => applyCommunityPolicingProgram(state),
  },
  ANTI_TRAFFICKING_TASKFORCE: {
    ministryKey: "SECURITY",
    label: () => "Fuerza especial antinarcóticos",
    baseCost: BALANCE.PROGRAM_ANTI_TRAFFICKING_TASKFORCE_COST,
    applyEffect: (state) => applyAntiTraffickingTaskforceProgram(state),
  },
  PRISON_REFORM: {
    ministryKey: "SECURITY",
    label: () => "Reforma carcelaria",
    baseCost: BALANCE.PROGRAM_PRISON_REFORM_COST,
    applyEffect: (state) => applyPrisonReformProgram(state),
  },
  // F3.4 — Ministerio de Defensa
  MILITARY_MODERNIZATION: {
    ministryKey: "DEFENSE",
    label: () => "Modernización militar",
    baseCost: BALANCE.PROGRAM_MILITARY_MODERNIZATION_COST,
    applyEffect: (state) => applyMilitaryModernizationProgram(state),
  },
  OFFICER_LOYALTY_PROGRAM: {
    ministryKey: "DEFENSE",
    label: () => "Programa de lealtad de oficiales",
    baseCost: BALANCE.PROGRAM_OFFICER_LOYALTY_PROGRAM_COST,
    applyEffect: (state) => applyOfficerLoyaltyProgram(state),
  },
  CIVIC_ACTION_PROGRAM: {
    ministryKey: "DEFENSE",
    label: () => "Acción cívica militar",
    baseCost: BALANCE.PROGRAM_CIVIC_ACTION_PROGRAM_COST,
    applyEffect: (state) => applyCivicActionProgram(state),
  },
  // F3.5 — Ministerio de Justicia
  ANTI_CORRUPTION_TASKFORCE: {
    ministryKey: "JUSTICE",
    label: () => "Fuerza de tarea anticorrupción",
    baseCost: BALANCE.PROGRAM_ANTI_CORRUPTION_TASKFORCE_COST,
    applyEffect: (state) => applyAntiCorruptionTaskforceProgram(state),
  },
  FAST_TRACK_COURTS: {
    ministryKey: "JUSTICE",
    label: () => "Tribunales de vía rápida",
    baseCost: BALANCE.PROGRAM_FAST_TRACK_COURTS_COST,
    applyEffect: (state) => applyFastTrackCourtsProgram(state),
  },
  JUDICIAL_TRAINING_PROGRAM: {
    ministryKey: "JUSTICE",
    label: () => "Programa de formación judicial",
    baseCost: BALANCE.PROGRAM_JUDICIAL_TRAINING_PROGRAM_COST,
    applyEffect: (state) => applyJudicialTrainingProgram(state),
  },
  // F3.6 — Ministerio de Agricultura
  SMALLHOLDER_SUPPORT_PROGRAM: {
    ministryKey: "AGRICULTURE",
    label: () => "Apoyo al pequeño productor",
    baseCost: BALANCE.PROGRAM_SMALLHOLDER_SUPPORT_PROGRAM_COST,
    applyEffect: (state) => applySmallholderSupportProgram(state),
  },
  AGRIBUSINESS_MODERNIZATION: {
    ministryKey: "AGRICULTURE",
    label: () => "Modernización del agronegocio",
    baseCost: BALANCE.PROGRAM_AGRIBUSINESS_MODERNIZATION_COST,
    applyEffect: (state) => applyAgribusinessModernizationProgram(state),
  },
  RURAL_INFRASTRUCTURE_PROGRAM: {
    ministryKey: "AGRICULTURE",
    label: () => "Infraestructura rural acelerada",
    baseCost: BALANCE.PROGRAM_RURAL_INFRASTRUCTURE_PROGRAM_COST,
    applyEffect: (state) => applyRuralInfrastructureProgram(state),
  },
  // F3.7 — Ministerio de Desarrollo Social
  CHILD_WELFARE_PROGRAM: {
    ministryKey: "SOCIAL_DEVELOPMENT",
    label: () => "Programa de bienestar infantil",
    baseCost: BALANCE.PROGRAM_CHILD_WELFARE_PROGRAM_COST,
    applyEffect: (state) => applyChildWelfareProgram(state),
  },
  ELDERLY_PENSION_PROGRAM: {
    ministryKey: "SOCIAL_DEVELOPMENT",
    label: () => "Programa de pensiones para adultos mayores",
    baseCost: BALANCE.PROGRAM_ELDERLY_PENSION_PROGRAM_COST,
    applyEffect: (state) => applyElderlyPensionProgram(state),
  },
  WOMEN_EMPOWERMENT_PROGRAM: {
    ministryKey: "SOCIAL_DEVELOPMENT",
    label: () => "Programa de empoderamiento de mujeres",
    baseCost: BALANCE.PROGRAM_WOMEN_EMPOWERMENT_PROGRAM_COST,
    applyEffect: (state) => applyWomenEmpowermentProgram(state),
  },
  // F5.1 — Ministerio de Infraestructura
  RURAL_ELECTRIFICATION_PROGRAM: {
    ministryKey: "INFRASTRUCTURE",
    label: () => "Electrificación rural",
    baseCost: BALANCE.PROGRAM_RURAL_ELECTRIFICATION_PROGRAM_COST,
    applyEffect: (state) => applyRuralElectrificationProgram(state),
  },
  BROADBAND_EXPANSION_PROGRAM: {
    ministryKey: "INFRASTRUCTURE",
    label: () => "Expansión de banda ancha",
    baseCost: BALANCE.PROGRAM_BROADBAND_EXPANSION_PROGRAM_COST,
    applyEffect: (state) => applyBroadbandExpansionProgram(state),
  },
  INFRASTRUCTURE_MAINTENANCE_PROGRAM: {
    ministryKey: "INFRASTRUCTURE",
    label: () => "Mantenimiento acelerado",
    baseCost: BALANCE.PROGRAM_INFRASTRUCTURE_MAINTENANCE_PROGRAM_COST,
    applyEffect: (state) => applyInfrastructureMaintenanceProgram(state),
  },
  // Núcleo común de Trabajo (profundización de F5.3, sept 2026)
  FORMALIZATION_INCENTIVE_PROGRAM: {
    ministryKey: "LABOR",
    label: () => "Incentivos a la formalización",
    baseCost: BALANCE.PROGRAM_FORMALIZATION_INCENTIVE_COST,
    applyEffect: (state) => applyFormalizationIncentiveProgram(state),
  },
  UNEMPLOYMENT_INSURANCE_PROGRAM: {
    ministryKey: "LABOR",
    label: () => "Seguro de desempleo",
    baseCost: BALANCE.PROGRAM_UNEMPLOYMENT_INSURANCE_COST,
    applyEffect: (state) => applyUnemploymentInsuranceProgram(state),
  },
  VOCATIONAL_TRAINING_PROGRAM: {
    ministryKey: "LABOR",
    label: () => "Formación vocacional",
    baseCost: BALANCE.PROGRAM_VOCATIONAL_TRAINING_COST,
    applyEffect: (state) => applyVocationalTrainingProgram(state),
  },
  // Núcleo común de Ciencia y Tecnología (profundización de F5.3, sept 2026)
  RESEARCH_GRANTS_PROGRAM: {
    ministryKey: "SCIENCE_TECH",
    label: () => "Subsidios a investigación básica",
    baseCost: BALANCE.PROGRAM_RESEARCH_GRANTS_COST,
    applyEffect: (state) => applyResearchGrantsProgram(state),
  },
  TECH_TRANSFER_OFFICE_PROGRAM: {
    ministryKey: "SCIENCE_TECH",
    label: () => "Oficina de transferencia tecnológica",
    baseCost: BALANCE.PROGRAM_TECH_TRANSFER_OFFICE_COST,
    applyEffect: (state) => applyTechTransferOfficeProgram(state),
  },
  INTERNATIONAL_COLLABORATION_PROGRAM: {
    ministryKey: "SCIENCE_TECH",
    label: () => "Colaboración internacional",
    baseCost: BALANCE.PROGRAM_INTERNATIONAL_COLLABORATION_COST,
    applyEffect: (state) => applyInternationalCollaborationProgram(state),
  },
};

/** Crea un programa desde el input del jugador. */
export function createProgram(
  state: GameState,
  type: string,
  parameters: Record<string, unknown> = {},
  monthlyCost?: number,
  idx = 0,
): MinistryProgramState {
  const id = `prog-${state.currentYear}-${state.currentMonth}-${idx}`;
  const cost = monthlyCost ?? defaultCostFor(type, state.population);
  return {
    id,
    type,
    ministryKey: MINISTRY_PROGRAM_PROFILES[type]?.ministryKey ?? "HEALTH",
    parameters,
    monthlyCost: cost,
    status: "ACTIVE",
    startedAt: new Date().toISOString(),
    deactivatedAt: null,
  };
}

/**
 * Costo por defecto segun el tipo de programa, escalado por poblacion
 * (KNOWN_ISSUES.md #4). Sin `population`, devuelve el baseline calibrado
 * contra REFERENCE_POPULATION sin cambios.
 */
export function defaultCostFor(type: string, population?: number): number {
  return scaleByPopulation(MINISTRY_PROGRAM_PROFILES[type]?.baseCost ?? 0, population);
}

/**
 * Crea nuevos programas desde el input del jugador de este mes.
 */
export function createNewPrograms(
  state: GameState,
  input: TurnInput,
): MinistryProgramState[] {
  const out: MinistryProgramState[] = [];
  if (!input.newPrograms) return out;
  let idx = 0;
  for (const cfg of input.newPrograms) {
    out.push(
      createProgram(
        state,
        cfg.type,
        cfg.parameters ?? {},
        cfg.monthlyCost,
        idx,
      ),
    );
    idx++;
  }
  return out;
}

/**
 * Avanza todos los programas activos un mes:
 *  - Descuenta monthlyCost del tesoro (devuelto por el orquestador)
 *  - Aplica efectos sobre diseasePrevalences
 *  - Marca CANCELLED los indicados por el jugador
 *
 * Devuelve:
 *  - updatedPrograms: lista con status actualizado
 *  - totalCost: suma de monthlyCost de los que siguen activos este mes
 *  - cancelled: programas desactivados este mes
 */
export function advancePrograms(
  state: GameState,
  input: TurnInput,
): {
  updatedPrograms: MinistryProgramState[];
  totalCost: number;
  cancelled: MinistryProgramState[];
} {
  const updated: MinistryProgramState[] = [];
  let totalCost = 0;
  const cancelled: MinistryProgramState[] = [];
  const cancelSet = new Set(input.cancelProgramIds ?? []);

  for (const prog of state.programs ?? []) {
    if (prog.status !== "ACTIVE") {
      updated.push({ ...prog });
      continue;
    }
    const p = { ...prog };

    if (cancelSet.has(prog.id)) {
      p.status = "CANCELLED";
      p.deactivatedAt = new Date().toISOString();
      cancelled.push(p);
      // No se descuenta el costo del mes en que se cancela (igual que las LRD)
    } else {
      // sigue activo: descuenta costo
      totalCost += prog.monthlyCost;
    }
    updated.push(p);
  }

  // Aplicar efectos sobre prevalencias (solo sobre los que siguen activos)
  applyProgramEffects(state, updated.filter((p) => p.status === "ACTIVE"));

  // Bonus de aprobacion del programa de salud mental
  applyMentalHealthApprovalBonus(state, updated);

  return { updatedPrograms: updated, totalCost, cancelled };
}

/**
 * Aplica el efecto de reduccion de prevalencia sobre state.diseasePrevalences.
 * Para cada programa activo, modifica la prevalencia de las enfermedades que toque.
 */
export function applyProgramEffects(
  state: GameState,
  activePrograms: MinistryProgramState[],
): void {
  if (!state.diseases || state.diseases.length === 0) return;
  if (!state.diseasePrevalences) state.diseasePrevalences = [];

  // Indice de enfermedades por id para lookup
  const diseasesById = new Map(state.diseases.map((d) => [d.id, d]));

  // InicializarTarget prevalences si vienen vacias
  for (const d of state.diseases) {
    if (state.diseasePrevalences.find((p) => p.diseaseId === d.id)) continue;
    state.diseasePrevalences.push({
      id: `prev-${d.id}`,
      diseaseId: d.id,
      currentPrevalence: d.prevalenceBase,
    });
  }

  // Procesar cada programa activo via su perfil registrado
  for (const prog of activePrograms) {
    MINISTRY_PROGRAM_PROFILES[prog.type]?.applyEffect?.(state, prog);
  }

  // Programas inactivos: revertir prevalencias hacia prevalenceBase
  applyUnprogrammedRecovery(state, activePrograms, diseasesById);
}

/**
 * Campaña de vacunacion: baja la prevalencia de la enfermedad elegida hacia
 * MIN_RATIO × prevalenceBase. La prevalencia solo baja si esta activa.
 */
function applyVaccinationCampaign(
  state: GameState,
  prog: MinistryProgramState,
  diseasesById: Map<string, DiseaseStateInput>,
): void {
  const diseaseId = prog.parameters.diseaseId as string;
  if (!diseaseId) return;
  const disease = diseasesById.get(diseaseId);
  if (!disease || !disease.hasVaccine) return;

  const prev = state.diseasePrevalences.find((p) => p.diseaseId === diseaseId);
  if (prev) prev.currentPrevalence = decayToward(
    prev.currentPrevalence,
    disease.prevalenceBase * BALANCE.VACCINATION_MIN_RATIO,
    BALANCE.VACCINATION_PREVALENCE_DECAY,
  );
}

/**
 * Programa de prevencion: baja transmissionables + cronicos hacia
 * PREVENTION_MIN_RATIO × prevalenceBase. Efecto sutil pero acumulativo.
 */
function applyPreventionEducation(
  state: GameState,
  _prog: MinistryProgramState,
  diseasesById: Map<string, DiseaseStateInput>,
): void {
  for (const prev of state.diseasePrevalences) {
    const disease = diseasesById.get(prev.diseaseId);
    if (!disease) continue;
    if (disease.category !== "TRANSMISSIBLE" && disease.category !== "CHRONIC") continue;
    prev.currentPrevalence = decayToward(
      prev.currentPrevalence,
      disease.prevalenceBase * BALANCE.PREVENTION_MIN_RATIO,
      BALANCE.PREVENTION_PREVALENCE_DECAY,
    );
  }
}

/**
 * Programa de salud mental: baja mentales hacia MENTAL_HEALTH_MIN_RATIO × base.
 * Afecta solo MENTAL_HEALTH — no toca transmisibles/cronicos.
 */
function applyMentalHealthProgram(
  state: GameState,
  _prog: MinistryProgramState,
  diseasesById: Map<string, DiseaseStateInput>,
): void {
  for (const prev of state.diseasePrevalences) {
    const disease = diseasesById.get(prev.diseaseId);
    if (!disease || disease.category !== "MENTAL_HEALTH") continue;
    prev.currentPrevalence = decayToward(
      prev.currentPrevalence,
      disease.prevalenceBase * BALANCE.MENTAL_HEALTH_MIN_RATIO,
      BALANCE.MENTAL_HEALTH_PREVALENCE_DECAY,
    );
  }
}

/**
 * Recuperacion: para enfermedades que NO tienen programa activo sobre ellas,
 * subir (o bajar) la prevalencia hacia un target dinamico.
 *
 * Para transmisibles, el target incluye contagioBonus (contagionRate
 * escalado por la falta de cobertura sanitaria). Asi, bajar el presupuesto
 * de Salud SÍ sube la prevalencia cada mes, no solo en la inicializacion.
 *
 * La tasa de recuperacion depende del tipo de programa que normally las cubriria:
 *  - transmisibles con vacuna: VACCINATION_RECOVERY_RATE
 *  - transmisibles/cronicos sin relacion: PREVENTION_RECOVERY_RATE
 *  - mentales: MENTAL_HEALTH_RECOVERY_RATE
 */
function applyUnprogrammedRecovery(
  state: GameState,
  activePrograms: MinistryProgramState[],
  diseasesById: Map<string, DiseaseStateInput>,
): void {
  // Eficiencia actual de Salud para calcular contagioBonus
  const healthMinistry = state.ministries.find(
    (m) => m.key === "HEALTH" || (m as any).key === "salud",
  );
  const healthEfficiency = healthMinistry?.efficiency ?? 50;
  const coverageBonus = healthEfficiency / BALANCE.DISEASE_COVERAGE_MAX;

  // Set de diseaseIds cubiertos por una campaña de vacunacion activa
  const vaccinatedIds = new Set<string>(
    activePrograms
      .filter((p) => p.type === "VACCINATION_CAMPAIGN" && p.parameters.diseaseId)
      .map((p) => p.parameters.diseaseId as string),
  );
  const preventionActive = activePrograms.some((p) => p.type === "PREVENTION_EDUCATION");
  const mentalActive = activePrograms.some((p) => p.type === "MENTAL_HEALTH_PROGRAM");

  for (const prev of state.diseasePrevalences) {
    const disease = diseasesById.get(prev.diseaseId);
    if (!disease) continue;

    let rate: number;
    let covered: boolean;
    if (disease.category === "MENTAL_HEALTH") {
      rate = BALANCE.MENTAL_HEALTH_RECOVERY_RATE;
      covered = mentalActive;
    } else if (disease.category === "TRANSMISSIBLE" && disease.hasVaccine) {
      rate = BALANCE.VACCINATION_RECOVERY_RATE;
      covered = vaccinatedIds.has(prev.diseaseId) || preventionActive;
    } else {
      rate = BALANCE.PREVENTION_RECOVERY_RATE;
      covered = preventionActive;
    }

    if (covered) continue;

    // Target dinamico: incluye contagio para transmisibles
    const contagionBonus = disease.category === "TRANSMISSIBLE"
      ? disease.contagionRate * (1 - coverageBonus) * BALANCE.CONTAGION_MULTIPLIER
      : 0;
    const target = disease.prevalenceBase + contagionBonus;

    prev.currentPrevalence = recoverToward(
      prev.currentPrevalence,
      target,
      rate,
    );
  }
}

/**
 * Mueve value hacia target bajando por `delta` (no pasa del target).
 * Para programas activos que reducen prevalencia.
 */
function decayToward(value: number, target: number, delta: number): number {
  if (value <= target) return value; // ya esta en el minimo
  const newVal = value - delta;
  return Math.max(target, Math.round(newVal * 100) / 100);
}

/**
 * Mueve value hacia target subiendo o bajando por `delta` (no pasa del target).
 * Para programas desactivados que dejan la prevalencia re-equilibrarse.
 */
function recoverToward(value: number, target: number, delta: number): number {
  const rounded = Math.round((value + (value < target ? delta : value > target ? -delta : 0)) * 100) / 100;
  if (value < target) return Math.min(target, rounded);
  if (value > target) return Math.max(target, rounded);
  return value;
}

/**
 * Aplica bonus de aprobacion mensual del programa de salud mental.
 * Mientras haya al menos un MENTAL_HEALTH_PROGRAM activo, POVERTY y MIDDLE
 * reciben el bonus correspondiente. Clamp a [0, 100].
 */
export function applyMentalHealthApprovalBonus(
  state: GameState,
  updatedPrograms: MinistryProgramState[],
): void {
  const mentalActive = updatedPrograms.some(
    (p) => p.type === "MENTAL_HEALTH_PROGRAM" && p.status === "ACTIVE",
  );
  if (!mentalActive) return;

  const bonusMap = BALANCE.MENTAL_HEALTH_APPROVAL_BONUS;
  for (const sc of state.socialClasses) {
    const bonus = bonusMap[sc.key as keyof typeof bonusMap] ?? 0;
    if (bonus === 0) continue;
    sc.approval = Math.max(0, Math.min(100, Math.round((sc.approval + bonus) * 100) / 100));
  }
}

/**
 * Genera notificaciones para programas completados/cancelados este mes.
 */
export function programNotifications(
  cancelled: MinistryProgramState[],
): TurnNotification[] {
  return cancelled.map((p) => ({
    type: "warning" as const,
    title: "Programa desactivado",
    description: `El programa "${programLabel(p)}" ha sido desactivado.`,
  }));
}

/** Label legible para mostrar en UI. */
export function programLabel(prog: MinistryProgramState): string {
  return MINISTRY_PROGRAM_PROFILES[prog.type]?.label(prog) ?? prog.type;
}