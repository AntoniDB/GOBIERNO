// ─── Ministerio de Seguridad — núcleo común (F3.3, Fase 3) ─────────────────────
// Tercer ministerio profundizado con el patrón de registros de la Fase 1.
// Las 4 piezas del núcleo común:
//
//  1. Catálogo propio — SecurityCategory (VIOLENT/PROPERTY/DRUG_TRAFFICKING),
//     sustituye al `crimeRate` agregado (antes solo eficiencia×pobreza×
//     desempleo, sin leer patrullajeUrbano/politicaDrogas/inversionCarceles).
//  2. Programas — COMMUNITY_POLICING, ANTI_TRAFFICKING_TASKFORCE, PRISON_REFORM.
//  3. Recursos cross-ministry — produce `prison_capacity` (sin consumidor
//     aún, espera a Justicia F3.5, igual que industrial_output esperó a
//     Infraestructura).
//  4. Crisis — ORGANIZED_CRIME_ESCALATION, PRISON_RIOT.
//
// Tensión de diseño (SPEC §4.1, Fase 3 lo señala como el ministerio donde
// mejor se tensa eficacia vs libertades civiles): politicaDrogas represiva
// suprime DRUG_TRAFFICKING de forma directa pero presiona regimeMetrics.
// civilLiberties cada mes que se mantiene esa postura — civilLiberties es un
// campo que calculateRegimeMetrics ACUMULA via deltas (no lo recalcula de
// cero cada turno), así que tocarlo aquí no sufre el bug de PASO 4c/PASO 8
// (ver EDUCATION_CATALOG_DRIFT_RATE en balance.ts para ese postmortem).
//
// incidenceRate/clearanceRate SÍ tienen ese riesgo (los tocan programas) y
// por eso usan drift desde el día 1 — ver SECURITY_CATALOG_DRIFT_RATE.
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import type {
  GameState,
  SecurityCategoryState,
  MinistryState,
  EventState,
} from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact, calculatePoverty, calculateUnemployment } from "./indicators";
import type { CrisisDetector } from "./health-crises";

const CATEGORIES: SecurityCategoryState["category"][] = ["VIOLENT", "PROPERTY", "DRUG_TRAFFICKING"];

function findSecurityMinistry(state: GameState): MinistryState | undefined {
  return state.ministries.find((m) => m.key === "SECURITY" || m.key === "seguridad");
}

function urbanPatrol(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.patrullajeUrbano;
  return typeof raw === "number" ? raw : 50; // 50 = neutral si nunca se toco el slider
}

function drugPolicy(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.politicaDrogas;
  return typeof raw === "number" ? raw : 50; // 0 = represiva, 100 = preventiva
}

function prisonInvestment(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.inversionCarceles;
  return typeof raw === "number" ? raw : 50;
}

function findCategory(state: GameState, category: SecurityCategoryState["category"]): SecurityCategoryState | undefined {
  return (state.securityCategories ?? []).find((c) => c.category === category);
}

/** Penalidad temporal activa sobre VIOLENT, por escalada de crimen organizado este mes. */
function activeCrisisPenalty(state: GameState, category: SecurityCategoryState["category"]): number {
  if (category !== "VIOLENT") return 0;
  let penalty = 0;
  for (const ev of state.events) {
    if (ev.resolvedAt) continue;
    const fx = ev.effectsApplied as Record<string, unknown>;
    if (ev.type === "ORGANIZED_CRIME_ESCALATION" && (fx.remainingMonths as number) > 0) {
      penalty += (fx.violentPenalty as number) ?? 0;
    }
  }
  return penalty;
}

/**
 * Incidencia objetivo de una categoría (0-100, antes de drift): más alto es
 * peor (más crimen). VIOLENT/PROPERTY bajan con patrullajeUrbano y eficiencia
 * ministerial; DRUG_TRAFFICKING baja con una postura represiva de
 * politicaDrogas. La deterrencia del mes anterior (clearanceRate) reduce
 * levemente la incidencia de todas las categorías.
 */
export function calculateCategoryIncidence(
  state: GameState,
  category: SecurityCategoryState["category"],
  penalty = 0,
): number {
  const ministry = findSecurityMinistry(state);
  const ministryImpact = getMinistryImpact(state, "seguridad");
  const poverty = calculatePoverty(state);
  const unemployment = calculateUnemployment(state);
  const patrol = urbanPatrol(ministry) / 100;
  const deterrence = (findCategory(state, category)?.clearanceRate ?? 0) * BALANCE.SECURITY_CLEARANCE_DETERRENCE_FACTOR;

  let raw: number;
  if (category === "VIOLENT") {
    raw =
      BALANCE.SECURITY_VIOLENT_BASE -
      BALANCE.SECURITY_EFFICIENCY_FACTOR * ministryImpact * patrol +
      BALANCE.SECURITY_POVERTY_FACTOR_VIOLENT * poverty;
  } else if (category === "PROPERTY") {
    raw =
      BALANCE.SECURITY_PROPERTY_BASE -
      BALANCE.SECURITY_EFFICIENCY_FACTOR * ministryImpact * patrol +
      BALANCE.SECURITY_POVERTY_FACTOR_PROPERTY * poverty +
      BALANCE.SECURITY_UNEMPLOYMENT_FACTOR_PROPERTY * unemployment;
  } else {
    const repressiveness = (100 - drugPolicy(ministry)) / 100; // 1 = totalmente represiva
    raw =
      BALANCE.SECURITY_TRAFFICKING_BASE -
      BALANCE.SECURITY_EFFICIENCY_FACTOR *
        ministryImpact *
        (1 + repressiveness * BALANCE.SECURITY_REPRESSIVE_ENFORCEMENT_BONUS);
  }

  return Math.max(0, Math.min(100, raw - deterrence - penalty));
}

/** clearanceRate objetivo: eficiencia ministerial + inversión en cárceles (capacidad de proceso judicial). */
export function calculateCategoryClearance(state: GameState): number {
  const ministry = findSecurityMinistry(state);
  const ministryImpact = getMinistryImpact(state, "seguridad");
  const investment = prisonInvestment(ministry);

  const raw =
    BALANCE.SECURITY_CLEARANCE_BASE +
    BALANCE.SECURITY_CLEARANCE_EFFICIENCY_FACTOR * ministryImpact +
    BALANCE.SECURITY_CLEARANCE_PRISON_INVESTMENT_FACTOR * investment;

  return Math.max(0, Math.min(100, raw));
}

/**
 * Recalcula el catálogo completo de categorías de crimen. incidenceRate y
 * clearanceRate CONVERGEN (drift) hacia el objetivo de fórmula en vez de
 * saltar de golpe — ver SECURITY_CATALOG_DRIFT_RATE en balance.ts.
 */
export function updateSecurityCategories(state: GameState): SecurityCategoryState[] {
  const existing = new Map((state.securityCategories ?? []).map((c) => [c.category, c]));
  const rate = BALANCE.SECURITY_CATALOG_DRIFT_RATE;

  return CATEGORIES.map((category) => {
    const prev = existing.get(category);

    const targetIncidence = calculateCategoryIncidence(state, category, activeCrisisPenalty(state, category));
    const incidenceRate =
      prev?.incidenceRate === undefined ? targetIncidence : prev.incidenceRate + (targetIncidence - prev.incidenceRate) * rate;

    const targetClearance = calculateCategoryClearance(state);
    const clearanceRate =
      prev?.clearanceRate === undefined ? targetClearance : prev.clearanceRate + (targetClearance - prev.clearanceRate) * rate;

    return {
      id: prev?.id ?? `security-category-${category}`,
      category,
      incidenceRate: Math.round(incidenceRate * 100) / 100,
      clearanceRate: Math.round(clearanceRate * 100) / 100,
    };
  });
}

/**
 * Agrega el catálogo a un solo número para mantener `state.crimeRate`
 * (leído por otros sistemas que no conocen el catálogo). Promedio simple —
 * las 3 categorías pesan igual, mismo criterio que Educación.
 */
export function calculateAggregateCrimeRate(categories: SecurityCategoryState[]): number {
  if (categories.length === 0) return 0;
  const sum = categories.reduce((acc, c) => acc + c.incidenceRate, 0);
  return Math.round((sum / categories.length) * 100) / 100;
}

/** Producción de `prison_capacity`: capacidad carcelaria = inversión × eficiencia. */
export function calculatePrisonCapacityProduction(state: GameState): number {
  const ministry = findSecurityMinistry(state);
  if (!ministry) return 0;
  const ministryImpact = getMinistryImpact(state, "seguridad");
  const investment = prisonInvestment(ministry);
  return Math.max(0, ministryImpact * (investment / 100) * BALANCE.SECURITY_PRISON_CAPACITY_FACTOR);
}

/**
 * Presión mensual de la política antidrogas sobre libertades civiles.
 * civilLiberties es un campo persistente que calculateRegimeMetrics acumula
 * via deltas (no lo recalcula de cero), así que tocarlo directamente aquí es
 * seguro — no sufre el bug de PASO 4c/PASO 8 (ver comentario de cabecera).
 */
export function applyDrugPolicyRegimePressure(state: GameState): void {
  const ministry = findSecurityMinistry(state);
  const policy = drugPolicy(ministry);

  if (policy < BALANCE.SECURITY_REPRESSIVE_DRUGS_THRESHOLD) {
    state.regimeMetrics.civilLiberties = Math.max(
      0,
      state.regimeMetrics.civilLiberties + BALANCE.SECURITY_REPRESSIVE_DRUGS_CIVIL_LIBERTIES_PENALTY,
    );
  } else if (policy > BALANCE.SECURITY_PREVENTIVE_DRUGS_THRESHOLD) {
    state.regimeMetrics.civilLiberties = Math.min(
      100,
      state.regimeMetrics.civilLiberties + BALANCE.SECURITY_PREVENTIVE_DRUGS_CIVIL_LIBERTIES_BONUS,
    );
  }
}

// ─── Programas: COMMUNITY_POLICING, ANTI_TRAFFICKING_TASKFORCE, PRISON_REFORM ──

/** Patrullaje comunitario: baja incidencia de VIOLENT y PROPERTY hacia un mínimo. */
export function applyCommunityPolicingProgram(state: GameState): void {
  for (const cat of ["VIOLENT", "PROPERTY"] as const) {
    const category = findCategory(state, cat);
    if (!category) continue;
    category.incidenceRate = Math.max(
      BALANCE.COMMUNITY_POLICING_INCIDENCE_MIN,
      category.incidenceRate - BALANCE.COMMUNITY_POLICING_INCIDENCE_DECREASE,
    );
  }
}

/** Fuerza especial antinarcóticos: baja incidencia de DRUG_TRAFFICKING hacia un mínimo. */
export function applyAntiTraffickingTaskforceProgram(state: GameState): void {
  const category = findCategory(state, "DRUG_TRAFFICKING");
  if (!category) return;
  category.incidenceRate = Math.max(
    BALANCE.ANTI_TRAFFICKING_INCIDENCE_MIN,
    category.incidenceRate - BALANCE.ANTI_TRAFFICKING_INCIDENCE_DECREASE,
  );
}

/** Reforma carcelaria: sube clearanceRate en las 3 categorías hacia un máximo. */
export function applyPrisonReformProgram(state: GameState): void {
  for (const category of state.securityCategories ?? []) {
    category.clearanceRate = Math.min(
      BALANCE.PRISON_REFORM_CLEARANCE_MAX,
      category.clearanceRate + BALANCE.PRISON_REFORM_CLEARANCE_INCREASE,
    );
  }
}

// ─── Crisis: ORGANIZED_CRIME_ESCALATION y PRISON_RIOT ──────────────────────

/**
 * Escalada de crimen organizado: tráfico e incidencia violenta altos a la
 * vez retroalimentan un pico temporal de VIOLENT (mismo patrón de
 * remainingMonths que TEACHER_STRIKE/CAPITAL_FLIGHT).
 */
export function detectOrganizedCrimeEscalation(state: GameState, rng: () => number): EventState[] {
  const trafficking = findCategory(state, "DRUG_TRAFFICKING")?.incidenceRate ?? 0;
  const violent = findCategory(state, "VIOLENT")?.incidenceRate ?? 0;
  if (trafficking < BALANCE.ORGANIZED_CRIME_TRAFFICKING_THRESHOLD) return [];
  if (violent < BALANCE.ORGANIZED_CRIME_VIOLENT_THRESHOLD) return [];
  if (rng() >= BALANCE.ORGANIZED_CRIME_BASE_PROB) return [];

  return [{
    id: `organized-crime-${state.currentYear}-${state.currentMonth}`,
    type: "ORGANIZED_CRIME_ESCALATION",
    severity: Math.round(Math.min(100, (trafficking + violent) / 2)),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Escalada de crimen organizado: el tráfico de drogas y la violencia urbana retroalimentan una ola de enfrentamientos entre bandas.`,
    effectsApplied: {
      violentPenalty: BALANCE.ORGANIZED_CRIME_VIOLENT_PENALTY,
      durationMonths: BALANCE.ORGANIZED_CRIME_DURATION_MONTHS,
      remainingMonths: BALANCE.ORGANIZED_CRIME_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Decrementa la duración de escaladas activas; resuelve al llegar a 0. */
export function applyOrganizedCrimeEscalationEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "ORGANIZED_CRIME_ESCALATION" && !e.resolvedAt);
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
 * Motín carcelario: poca capacidad carcelaria (stock del recurso
 * `prison_capacity` bajo) + baja inversión en el sistema. Efecto inmediato
 * (sin duración, como BANK_RUN): golpe puntual a libertades civiles — la
 * aprobación ya baja sola vía severity del evento (ver approval.ts).
 */
export function detectPrisonRiot(state: GameState, rng: () => number): EventState[] {
  const ministry = findSecurityMinistry(state);
  const investment = prisonInvestment(ministry);
  if (investment >= BALANCE.PRISON_RIOT_INVESTMENT_THRESHOLD) return [];

  const capacityStock = (state.resourceStocks ?? []).find((s) => s.resourceType === "prison_capacity")?.quantity ?? 0;
  if (capacityStock >= BALANCE.PRISON_RIOT_CAPACITY_STOCK_THRESHOLD) return [];

  if (rng() >= BALANCE.PRISON_RIOT_BASE_PROB) return [];

  state.regimeMetrics.civilLiberties = Math.max(
    0,
    state.regimeMetrics.civilLiberties + BALANCE.PRISON_RIOT_CIVIL_LIBERTIES_PENALTY,
  );

  return [{
    id: `prison-riot-${state.currentYear}-${state.currentMonth}`,
    type: "PRISON_RIOT",
    severity: Math.round(Math.min(100, BALANCE.PRISON_RIOT_CAPACITY_STOCK_THRESHOLD - capacityStock + 40)),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Motín carcelario: el sistema penitenciario, sobrepasado por su capacidad y la baja inversión, estalla en disturbios internos.`,
    effectsApplied: { civilLibertiesPenalty: BALANCE.PRISON_RIOT_CIVIL_LIBERTIES_PENALTY },
    resolvedAt: null,
  }];
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const SECURITY_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "ORGANIZED_CRIME_ESCALATION",
    notificationType: "crisis",
    notificationTitle: "Escalada de crimen organizado",
    detect: (state, rng) => detectOrganizedCrimeEscalation(state, rng),
    applyEffects: (state) => {
      applyOrganizedCrimeEscalationEffects(state);
      return [];
    },
  },
  {
    eventType: "PRISON_RIOT",
    notificationType: "crisis",
    notificationTitle: "Motín carcelario",
    detect: (state, rng) => detectPrisonRiot(state, rng),
  },
];
