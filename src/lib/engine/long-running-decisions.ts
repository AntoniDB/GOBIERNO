// ─── Sistema generico de decisiones de varios meses (Long-Running Decisions) ──
// Permite que el jugador inicie decisiones que tardan N meses en completarse.
// Cada mes se descuenta monthlyCost del tesoro y se avanza el contador.
// Al llegar a monthsRemaining = 0 se dispara effectOnCompletion.
// El jugador puede cancelar antes de tiempo (pierde lo invertido).
//
// Los efectos concretos de cada tipo de decision se definen en la fase de
// profundizacion de cada ministerio (ej: Salud-3 para hospitales).
// Esta infraestructura es generica y reutilizable.

import type { GameState, LongRunningDecisionState, TurnInput } from "./types";
import { BALANCE, scaleByPopulation } from "../balance";

/**
 * Avanza todas las LRD activas un mes:
 * - Decrementa monthsRemaining
 * - Descuenta monthlyCost del tesoro
 * - Marca COMPLETED si monthsRemaining llega a 0
 * - Registra hitos en progressLog
 *
 * Devuelve:
 * - updatedDecisions: lista actualizada de LRD
 * - totalCost: costo total descontado este mes
 * - completed: LRD que se completaron este mes
 * - cancelled: LRD canceladas este mes
 */
export function advanceDecisions(
  state: GameState,
  input: TurnInput
): {
  updatedDecisions: LongRunningDecisionState[];
  totalCost: number;
  completed: LongRunningDecisionState[];
  cancelled: LongRunningDecisionState[];
} {
  const updated: LongRunningDecisionState[] = [];
  let totalCost = 0;
  const completed: LongRunningDecisionState[] = [];
  const cancelled: LongRunningDecisionState[] = [];

  const cancelSet = new Set(input.cancelDecisionIds ?? []);

  for (const lrd of (state.longRunningDecisions ?? [])) {
    // Saltar decisiones ya terminadas o canceladas
    if (lrd.status !== "IN_PROGRESS") {
      updated.push({ ...lrd });
      continue;
    }

    const updatedLrd = { ...lrd };

    // Cancelacion por orden del jugador
    if (cancelSet.has(lrd.id)) {
      updatedLrd.status = "CANCELLED";
      updatedLrd.cancelledAt = new Date().toISOString();
      updatedLrd.progressLog = [
        ...(lrd.progressLog ?? []),
        `Mes ${state.currentYear}/${state.currentMonth}: Cancelada por el jugador. Se pierde lo invertido.`,
      ];
      cancelled.push(updatedLrd);
    }
    // Avanzar un mes
    else {
      updatedLrd.monthsRemaining = Math.max(0, lrd.monthsRemaining - 1);
      totalCost += lrd.monthlyCost;

      if (updatedLrd.monthsRemaining <= 0) {
        updatedLrd.status = "COMPLETED";
        updatedLrd.completedAt = new Date().toISOString();
        updatedLrd.progressLog = [
          ...(lrd.progressLog ?? []),
          `Mes ${state.currentYear}/${state.currentMonth}: Completada exitosamente.`,
        ];
        completed.push(updatedLrd);
      }
    }

    updated.push(updatedLrd);
  }

  return { updatedDecisions: updated, totalCost, completed, cancelled };
}

/**
 * Crea nuevas LRD a partir del input del jugador.
 * Genera IDs unicos usando year/month/index.
 */
export function createNewDecisions(
  state: GameState,
  input: TurnInput
): LongRunningDecisionState[] {
  const newDecisions: LongRunningDecisionState[] = [];
  if (!input.newLongRunningDecisions) return newDecisions;

  let idx = 0;
  for (const config of input.newLongRunningDecisions) {
    const lrd: LongRunningDecisionState = {
      id: `lrd-${state.currentYear}-${state.currentMonth}-${idx}`,
      type: config.type,
      name: config.name,
      monthsRemaining: config.totalMonths,
      totalMonths: config.totalMonths,
      monthlyCost: config.monthlyCost,
      parameters: (config.parameters ?? {}) as Record<string, unknown>,
      status: "IN_PROGRESS",
      startedAt: new Date().toISOString(),
      completedAt: null,
      cancelledAt: null,
      progressLog: [
        `Mes ${state.currentYear}/${state.currentMonth}: Iniciada. Duracion prevista: ${config.totalMonths} meses.`,
      ],
      effectOnCompletion: (config.effectOnCompletion ?? {}) as Record<string, unknown>,
    };
    newDecisions.push(lrd);
    idx++;
  }

  return newDecisions;
}

/**
 * Handler de efecto para un tipo de LRD: recibe la decision completada y el
 * estado (mutado in-place), aplica su efecto de completacion.
 */
export type LRDEffectHandler = (lrd: LongRunningDecisionState, state: GameState) => void;

/**
 * Registro de handlers por tipo de LRD (LRDecisionType). El motor central
 * (applyDecisionEffects) itera sobre este registro sin conocer detalles
 * especificos de cada tipo — añadir una LRD nueva es añadir una entrada
 * aqui, no reescribir applyDecisionEffects ni tocar turn.ts (que ya llama a
 * esta funcion de forma agnostica desde PASO 4b).
 */
export const LRD_EFFECT_HANDLERS: Record<string, LRDEffectHandler> = {
  OBRA_DE_PRUEBA: () => {
    // No-op: solo verifica el flujo completo
  },

  HOSPITAL_CONSTRUCTION: (lrd, state) => {
    // Suma beds + facilities a la region elegida en parameters
    const regionId = lrd.parameters.regionId as string;
    const level = lrd.parameters.level as "primary" | "secondary" | "tertiary";
    if (!regionId || !level) return;
    const region = state.regions.find((r) => r.id === regionId);
    if (!region) return;
    const hc = region.healthCoverage?.[level] ?? { facilities: 0, beds: 0, operationalCost: 0 };
    hc.beds = (hc.beds ?? 0) + (BALANCE.HOSPITAL_BEDS_ADDED[level] ?? 0);
    hc.facilities = (hc.facilities ?? 0) + (BALANCE.HOSPITAL_FACILITIES_ADDED[level] ?? 0);
    // operationalCost se mantiene (el LRD ya pago la construccion)
    if (!region.healthCoverage) region.healthCoverage = {} as GameState["regions"][0]["healthCoverage"];
    region.healthCoverage[level] = hc;
  },

  MEDICAL_RESEARCH: (lrd, state) => {
    // 1-2 enfermedades elegidas en parameters.diseaseIds
    const diseaseIds = (lrd.parameters.diseaseIds as string[] | undefined) ?? [];
    if (diseaseIds.length === 0) return;
    for (const diseaseId of diseaseIds) {
      const disease = state.diseases.find((d) => d.id === diseaseId);
      if (!disease) continue;
      if (disease.hasVaccine) {
        // Ya tenia vacuna: reducir mortalityRate permanentemente a la mitad
        disease.mortalityRate = disease.mortalityRate * BALANCE.MEDICAL_RESEARCH_MORTALITY_REDUCTION;
      } else {
        // No tenia vacuna: desbloquear vacuna (habilita campañas)
        disease.hasVaccine = true;
      }
    }
  },
};

/**
 * Aplica los efectos de LRD que se completaron este mes, delegando en
 * LRD_EFFECT_HANDLERS segun el tipo de cada una.
 */
export function applyDecisionEffects(
  completed: LongRunningDecisionState[],
  state: GameState
): void {
  for (const lrd of completed) {
    LRD_EFFECT_HANDLERS[lrd.type]?.(lrd, state);
  }
}

/**
 * Construye una configuracion de LRD de hospital para el input del jugador.
 * Helper para la UI: dada region + nivel, retorna el payload del LRD.
 */
export function buildHospitalConstructionInput(
  regionId: string,
  level: "primary" | "secondary" | "tertiary",
  regionName: string,
  population?: number,
): {
  type: string;
  name: string;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
} {
  return {
    type: "HOSPITAL_CONSTRUCTION",
    name: `Construcción hospital ${level} — ${regionName}`,
    totalMonths: BALANCE.HOSPITAL_DURATIONS[level],
    monthlyCost: scaleByPopulation(BALANCE.HOSPITAL_COSTS[level], population),
    parameters: { regionId, level },
  };
}

/**
 * Construye una configuracion de LRD de investigacion medica.
 */
export function buildMedicalResearchInput(
  diseaseIds: string[],
  diseaseNames: string[],
  population?: number,
): {
  type: string;
  name: string;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
} {
  return {
    type: "MEDICAL_RESEARCH",
    name: `Investigación médica — ${diseaseNames.join(", ")}`,
    totalMonths: BALANCE.MEDICAL_RESEARCH_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.MEDICAL_RESEARCH_COST, population),
    parameters: { diseaseIds },
  };
}
