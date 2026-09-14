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

  // ─── LRD propios de Fase 4 (sept 2026) ────────────────────────────────────
  // Los 4 tocan campos DIRECTAMENTE mutables (resourceStocks, Region.access
  // Modifier/infrastructureLevel) — nunca un campo de catalogo que ya usa el
  // patron drift (EconomicSector.productivity, SecurityCategory.clearance
  // Rate, etc.), que un recompute de PASO 8 borraria el mismo turno (mismo
  // bug que el bugfix de F3.1/F3.2 — leccion aplicada desde el diseño, ver
  // BALANCE.md).

  ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION: (_lrd, state) => {
    const stock = (state.resourceStocks ?? []).find((s) => s.resourceType === "industrial_output");
    if (stock) {
      stock.quantity += BALANCE.ECONOMY_INDUSTRIAL_PARK_OUTPUT_BOOST;
    } else {
      state.resourceStocks.push({
        id: `resource-stock-industrial_output-${state.currentYear}-${state.currentMonth}`,
        resourceType: "industrial_output",
        quantity: BALANCE.ECONOMY_INDUSTRIAL_PARK_OUTPUT_BOOST,
      });
    }
  },

  ECONOMY_FREE_TRADE_ZONE_CONSTRUCTION: (lrd, state) => {
    const regionId = lrd.parameters.regionId as string;
    if (!regionId) return;
    const region = state.regions.find((r) => r.id === regionId);
    if (!region) return;
    // Mismo campo que EDUCATION_UNIVERSITY_CONSTRUCTION/AGRICULTURE_IRRIGATION_
    // SYSTEM_CONSTRUCTION (infrastructureLevel) — alimenta directamente
    // calculateRegionalDispersionPenalty (Economía Capa A, F4.1).
    region.infrastructureLevel = Math.min(100, region.infrastructureLevel + BALANCE.ECONOMY_FREE_TRADE_ZONE_INFRA_BOOST);
  },

  SECURITY_POLICE_ACADEMY_CONSTRUCTION: (lrd, state) => {
    const regionId = lrd.parameters.regionId as string;
    if (!regionId) return;
    const region = state.regions.find((r) => r.id === regionId);
    if (!region) return;
    region.accessModifier = Math.max(0, region.accessModifier - BALANCE.SECURITY_POLICE_ACADEMY_ACCESS_REDUCTION);
  },

  SECURITY_PRISON_REFORM: (_lrd, state) => {
    // Nacional (sin regionId) — inyeccion directa al stock, mismo mecanismo
    // que ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION con industrial_output.
    const stock = (state.resourceStocks ?? []).find((s) => s.resourceType === "prison_capacity");
    if (stock) {
      stock.quantity += BALANCE.SECURITY_PRISON_REFORM_CAPACITY_BOOST;
    } else {
      state.resourceStocks.push({
        id: `resource-stock-prison_capacity-${state.currentYear}-${state.currentMonth}`,
        resourceType: "prison_capacity",
        quantity: BALANCE.SECURITY_PRISON_REFORM_CAPACITY_BOOST,
      });
    }
  },

  EDUCATION_UNIVERSITY_CONSTRUCTION: (lrd, state) => {
    const regionId = lrd.parameters.regionId as string;
    if (!regionId) return;
    const region = state.regions.find((r) => r.id === regionId);
    if (!region) return;
    region.infrastructureLevel = Math.min(100, region.infrastructureLevel + BALANCE.EDUCATION_UNIVERSITY_INFRA_BOOST);
  },

  EDUCATION_NATIONAL_LITERACY_PROGRAM: (_lrd, state) => {
    // Nacional (sin regionId) — mismo campo que EDUCATION_UNIVERSITY_
    // CONSTRUCTION (infrastructureLevel) pero aplicado a TODAS las regiones
    // a la vez, con un boost menor por región (tercer patrón de LRD
    // nacional, ver comentario de balance.ts).
    for (const region of state.regions ?? []) {
      region.infrastructureLevel = Math.min(100, region.infrastructureLevel + BALANCE.EDUCATION_NATIONAL_LITERACY_PROGRAM_INFRA_BOOST);
    }
  },

  DEFENSE_MILITARY_BASE_CONSTRUCTION: (lrd, state) => {
    const regionId = lrd.parameters.regionId as string;
    if (!regionId) return;
    const region = state.regions.find((r) => r.id === regionId);
    if (!region) return;
    region.accessModifier = Math.max(0, region.accessModifier - BALANCE.DEFENSE_MILITARY_BASE_ACCESS_REDUCTION);
  },

  DEFENSE_CIVILIAN_CONTROL_REFORM: (_lrd, state) => {
    // Nacional (sin regionId) — mismo argumento de seguridad que
    // JUSTICE_JUDICIAL_REFORM: militarySubordination se acumula por deltas
    // (regime.ts), no se recalcula desde cero.
    state.regimeMetrics.militarySubordination = Math.min(
      100,
      state.regimeMetrics.militarySubordination + BALANCE.DEFENSE_CIVILIAN_CONTROL_REFORM_SUBORDINATION_BOOST,
    );
  },

  SOCIAL_COMMUNITY_CENTER_CONSTRUCTION: (lrd, state) => {
    const regionId = lrd.parameters.regionId as string;
    if (!regionId) return;
    const region = state.regions.find((r) => r.id === regionId);
    if (!region) return;
    region.povertyModifier = Math.max(0, region.povertyModifier - BALANCE.SOCIAL_COMMUNITY_CENTER_POVERTY_MODIFIER_REDUCTION);
  },

  SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM: (_lrd, state) => {
    // Nacional (sin regionId) — mismo campo que SOCIAL_COMMUNITY_CENTER_
    // CONSTRUCTION (povertyModifier) pero aplicado a TODAS las regiones a
    // la vez, con una reducción menor por región.
    for (const region of state.regions ?? []) {
      region.povertyModifier = Math.max(0, region.povertyModifier - BALANCE.SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM_POVERTY_MODIFIER_REDUCTION);
    }
  },

  COURTHOUSE_CONSTRUCTION: (lrd, state) => {
    const regionId = lrd.parameters.regionId as string;
    if (!regionId) return;
    const region = state.regions.find((r) => r.id === regionId);
    if (!region) return;
    // Mismo campo que SECURITY_POLICE_ACADEMY_CONSTRUCTION/DEFENSE_MILITARY_
    // BASE_CONSTRUCTION (accessModifier) — refuerza tambien esas 2 Capas A,
    // ademas de la nueva de Justicia (calculateRegionalJusticeAccessPressure).
    region.accessModifier = Math.max(0, region.accessModifier - BALANCE.JUSTICE_COURTHOUSE_ACCESS_REDUCTION);
  },

  AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION: (lrd, state) => {
    const regionId = lrd.parameters.regionId as string;
    if (!regionId) return;
    const region = state.regions.find((r) => r.id === regionId);
    if (!region) return;
    // Mismo campo que EDUCATION_UNIVERSITY_CONSTRUCTION (infrastructureLevel)
    // — alimenta directamente calculateRegionalFoodSecurityBonus (Agricultura
    // Capa A), que solo lee regiones type=RURAL.
    region.infrastructureLevel = Math.min(100, region.infrastructureLevel + BALANCE.AGRICULTURE_IRRIGATION_INFRA_BOOST);
  },

  AGRICULTURE_NATIONAL_MODERNIZATION_PLAN: (_lrd, state) => {
    // Nacional (sin regionId) — mismo campo y mismo filtro por type=RURAL
    // que AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION, aplicado a TODAS las
    // regiones rurales a la vez con un boost menor por región.
    for (const region of state.regions ?? []) {
      if (region.type !== "RURAL") continue;
      region.infrastructureLevel = Math.min(100, region.infrastructureLevel + BALANCE.AGRICULTURE_NATIONAL_MODERNIZATION_PLAN_INFRA_BOOST);
    }
  },

  // ─── Justicia — 2da LRD, nacional (2da ronda de profundización, sept 2026) ──
  JUSTICE_JUDICIAL_REFORM: (_lrd, state) => {
    // Sin regionId (LRD nacional, mismo espiritu que ECONOMY_INDUSTRIAL_PARK_
    // CONSTRUCTION/MEDICAL_RESEARCH). Bono unico permanente — seguro de mutar
    // directo porque calculateRegimeMetrics acumula deltas sobre el valor
    // existente (regime.ts), no lo recalcula de cero.
    state.regimeMetrics.judicialIndependence = Math.min(
      100,
      state.regimeMetrics.judicialIndependence + BALANCE.JUSTICE_JUDICIAL_REFORM_INDEPENDENCE_BOOST,
    );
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

// ─── LRD propios de Fase 4 (sept 2026) ──────────────────────────────────────

/** Construye la configuracion de LRD de parque industrial (Economía). */
export function buildIndustrialParkInput(population?: number): {
  type: string;
  name: string;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
} {
  return {
    type: "ECONOMY_INDUSTRIAL_PARK_CONSTRUCTION",
    name: "Construcción de parque industrial",
    totalMonths: BALANCE.ECONOMY_INDUSTRIAL_PARK_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.ECONOMY_INDUSTRIAL_PARK_COST, population),
    parameters: {},
  };
}

/**
 * Construye la configuracion de LRD de zona franca (Economía, 2da ronda) —
 * regional, a diferencia del parque industrial (nacional).
 */
export function buildFreeTradeZoneInput(
  regionId: string,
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
    type: "ECONOMY_FREE_TRADE_ZONE_CONSTRUCTION",
    name: `Zona franca — ${regionName}`,
    totalMonths: BALANCE.ECONOMY_FREE_TRADE_ZONE_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.ECONOMY_FREE_TRADE_ZONE_COST, population),
    parameters: { regionId },
  };
}

/** Construye la configuracion de LRD de academia de policía (Seguridad). */
export function buildPoliceAcademyInput(
  regionId: string,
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
    type: "SECURITY_POLICE_ACADEMY_CONSTRUCTION",
    name: `Construcción academia de policía — ${regionName}`,
    totalMonths: BALANCE.SECURITY_POLICE_ACADEMY_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.SECURITY_POLICE_ACADEMY_COST, population),
    parameters: { regionId },
  };
}

/**
 * Construye la configuracion de LRD de reforma penitenciaria (Seguridad,
 * 2da ronda). Nacional — sin regionId, mismo patron que
 * buildIndustrialParkInput (Economía)/buildJudicialReformInput (Justicia).
 */
export function buildPrisonReformInput(population?: number): {
  type: string;
  name: string;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
} {
  return {
    type: "SECURITY_PRISON_REFORM",
    name: "Reforma penitenciaria nacional",
    totalMonths: BALANCE.SECURITY_PRISON_REFORM_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.SECURITY_PRISON_REFORM_COST, population),
    parameters: {},
  };
}

/** Construye la configuracion de LRD de universidad (Educación). */
export function buildUniversityInput(
  regionId: string,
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
    type: "EDUCATION_UNIVERSITY_CONSTRUCTION",
    name: `Construcción de universidad — ${regionName}`,
    totalMonths: BALANCE.EDUCATION_UNIVERSITY_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.EDUCATION_UNIVERSITY_COST, population),
    parameters: { regionId },
  };
}

/**
 * Construye la configuracion de LRD de programa nacional de alfabetizacion
 * (Educación, 2da ronda). Nacional — sin regionId, sube infrastructureLevel
 * de TODAS las regiones.
 */
export function buildNationalLiteracyProgramInput(population?: number): {
  type: string;
  name: string;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
} {
  return {
    type: "EDUCATION_NATIONAL_LITERACY_PROGRAM",
    name: "Programa nacional de alfabetización",
    totalMonths: BALANCE.EDUCATION_NATIONAL_LITERACY_PROGRAM_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.EDUCATION_NATIONAL_LITERACY_PROGRAM_COST, population),
    parameters: {},
  };
}

/** Construye la configuracion de LRD de base militar (Defensa). */
export function buildMilitaryBaseInput(
  regionId: string,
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
    type: "DEFENSE_MILITARY_BASE_CONSTRUCTION",
    name: `Construcción de base militar — ${regionName}`,
    totalMonths: BALANCE.DEFENSE_MILITARY_BASE_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.DEFENSE_MILITARY_BASE_COST, population),
    parameters: { regionId },
  };
}

/**
 * Construye la configuracion de LRD de reforma de control civil (Defensa,
 * 2da ronda). Nacional — sin regionId, mismo patron que
 * buildJudicialReformInput (Justicia).
 */
export function buildCivilianControlReformInput(population?: number): {
  type: string;
  name: string;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
} {
  return {
    type: "DEFENSE_CIVILIAN_CONTROL_REFORM",
    name: "Reforma de control civil sobre las fuerzas armadas",
    totalMonths: BALANCE.DEFENSE_CIVILIAN_CONTROL_REFORM_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.DEFENSE_CIVILIAN_CONTROL_REFORM_COST, population),
    parameters: {},
  };
}

/** Construye la configuracion de LRD de centro comunitario (Desarrollo Social). */
export function buildCommunityCenterInput(
  regionId: string,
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
    type: "SOCIAL_COMMUNITY_CENTER_CONSTRUCTION",
    name: `Construcción de centro comunitario — ${regionName}`,
    totalMonths: BALANCE.SOCIAL_COMMUNITY_CENTER_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.SOCIAL_COMMUNITY_CENTER_COST, population),
    parameters: { regionId },
  };
}

/**
 * Construye la configuracion de LRD de programa nacional de transferencias
 * condicionadas (Desarrollo Social, 2da ronda). Nacional — sin regionId,
 * reduce povertyModifier de TODAS las regiones.
 */
export function buildNationalCashTransferProgramInput(population?: number): {
  type: string;
  name: string;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
} {
  return {
    type: "SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM",
    name: "Programa nacional de transferencias condicionadas",
    totalMonths: BALANCE.SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.SOCIAL_NATIONAL_CASH_TRANSFER_PROGRAM_COST, population),
    parameters: {},
  };
}

/** Construye la configuracion de LRD de juzgado (Justicia). */
export function buildCourthouseInput(
  regionId: string,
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
    type: "COURTHOUSE_CONSTRUCTION",
    name: `Construcción de juzgado — ${regionName}`,
    totalMonths: BALANCE.JUSTICE_COURTHOUSE_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.JUSTICE_COURTHOUSE_COST, population),
    parameters: { regionId },
  };
}

/** Construye la configuracion de LRD de sistema de riego (Agricultura). */
export function buildIrrigationSystemInput(
  regionId: string,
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
    type: "AGRICULTURE_IRRIGATION_SYSTEM_CONSTRUCTION",
    name: `Sistema de riego — ${regionName}`,
    totalMonths: BALANCE.AGRICULTURE_IRRIGATION_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.AGRICULTURE_IRRIGATION_COST, population),
    parameters: { regionId },
  };
}

/**
 * Construye la configuracion de LRD de plan nacional de modernización
 * agrícola (Agricultura, 2da ronda). Nacional — sin regionId, sube
 * infrastructureLevel de TODAS las regiones RURAL.
 */
export function buildNationalModernizationPlanInput(population?: number): {
  type: string;
  name: string;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
} {
  return {
    type: "AGRICULTURE_NATIONAL_MODERNIZATION_PLAN",
    name: "Plan nacional de modernización agrícola",
    totalMonths: BALANCE.AGRICULTURE_NATIONAL_MODERNIZATION_PLAN_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.AGRICULTURE_NATIONAL_MODERNIZATION_PLAN_COST, population),
    parameters: {},
  };
}

/**
 * Construye la configuracion de LRD de reforma judicial integral (Justicia,
 * 2da ronda). Nacional — sin regionId, mismo patron que
 * buildIndustrialParkInput (Economía).
 */
export function buildJudicialReformInput(population?: number): {
  type: string;
  name: string;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
} {
  return {
    type: "JUSTICE_JUDICIAL_REFORM",
    name: "Reforma judicial integral",
    totalMonths: BALANCE.JUSTICE_JUDICIAL_REFORM_DURATION,
    monthlyCost: scaleByPopulation(BALANCE.JUSTICE_JUDICIAL_REFORM_COST, population),
    parameters: {},
  };
}
