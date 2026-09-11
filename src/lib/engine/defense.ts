// ─── Ministerio de Defensa — núcleo común (F3.4, Fase 3) ───────────────────────
// Cuarto ministerio profundizado con el patrón de registros de la Fase 1.
// Las 4 piezas del núcleo común:
//
//  1. Catálogo propio — DefenseBranch (ARMY/NAVY/AIR_FORCE), sustituye al uso
//     agregado de efficiency×budgetPercent en el riesgo de golpe
//     (game-over.ts). Cada rama tiene `readiness` (listeza para operar) y
//     `loyalty` (subordinación al poder civil) propias — la condición
//     `golpe_estado` deja de depender de un solo roll agregado y pasa a
//     considerar la rama MÁS DESLEAL (ver aplicación en game-over.ts), tal
//     como pedía el TODO histórico: "generales individuales con lealtad y
//     facción hacen emergente golpe_estado".
//  2. Programas — MILITARY_MODERNIZATION, OFFICER_LOYALTY_PROGRAM,
//     CIVIC_ACTION_PROGRAM.
//  3. Recursos cross-ministry — Defensa PRODUCE y CONSUME `soldiers`
//     (auto-loop, igual que Educación con teachers) y PRODUCE
//     `infrastructure_capacity` (cuerpo de ingenieros militares), sin
//     consumidor todavía — espera a Infraestructura (Fase 5). Resuelve el
//     TODO histórico de resource-balance.ts/game-factory.ts.
//  4. Crisis — GENERAL_DEFECTION, EQUIPMENT_CRISIS.
//
// readiness/loyalty usan DRIFT desde el día 1 (lección del bugfix de F3.1/
// F3.2, ver EDUCATION_CATALOG_DRIFT_RATE en balance.ts) para que el bono de
// los programas no se borre en el mismo turno cuando PASO 8 recalcula el
// catálogo.
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import type {
  GameState,
  DefenseBranchState,
  MinistryState,
  EventState,
} from "./types";
import { BALANCE, scaleByPopulation } from "../balance";
import { getMinistryImpact } from "./indicators";
import type { CrisisDetector } from "./health-crises";

const BRANCHES: DefenseBranchState["branch"][] = ["ARMY", "NAVY", "AIR_FORCE"];

function findDefenseMinistry(state: GameState): MinistryState | undefined {
  return state.ministries.find((m) => m.key === "DEFENSE" || m.key === "defensa");
}

function equipmentSpending(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.gastoEquipamiento;
  return typeof raw === "number" ? raw : 40; // 40 = valor de siembra por defecto
}

function activeTroops(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.tropasActivas;
  return typeof raw === "number" ? raw : 50_000;
}

function mandatoryService(ministry: MinistryState | undefined): boolean {
  return ministry?.subDecisions?.servicioMilitar === true;
}

function findBranch(state: GameState, branch: DefenseBranchState["branch"]): DefenseBranchState | undefined {
  return (state.defenseBranches ?? []).find((b) => b.branch === branch);
}

/** Penalidad temporal activa sobre una rama, por defección de generales o falla de equipamiento este mes. */
function activeCrisisPenalty(state: GameState, branch: DefenseBranchState["branch"]): number {
  let penalty = 0;
  for (const ev of state.events) {
    if (ev.resolvedAt) continue;
    const fx = ev.effectsApplied as Record<string, unknown>;
    if (ev.type === "GENERAL_DEFECTION" && fx.branch === branch && (fx.remainingMonths as number) > 0) {
      penalty += (fx.readinessPenalty as number) ?? 0;
    }
  }
  return penalty;
}

/**
 * Readiness objetivo de una rama (0-100, antes de drift): NAVY/AIR_FORCE
 * responden más a gastoEquipamiento (capital-intensivas) que ARMY (más
 * estable, depende sobre todo de la eficiencia ministerial general).
 */
export function calculateBranchReadiness(
  state: GameState,
  branch: DefenseBranchState["branch"],
  penalty = 0,
): number {
  const ministry = findDefenseMinistry(state);
  const ministryImpact = getMinistryImpact(state, "defensa");
  const equipment = equipmentSpending(ministry) / 100;

  const equipmentBonus = branch === "ARMY" ? 1 : 1 + equipment * BALANCE.DEFENSE_READINESS_EQUIPMENT_BONUS_NAVY_AIRFORCE;

  const raw = BALANCE.DEFENSE_READINESS_BASE + BALANCE.DEFENSE_READINESS_EFFICIENCY_FACTOR * ministryImpact * equipmentBonus;

  return Math.max(0, Math.min(100, raw - penalty));
}

/** Loyalty objetivo de una rama: sube con subordinación militar del régimen, baja con corrupción del ministerio. */
export function calculateBranchLoyalty(state: GameState): number {
  const ministry = findDefenseMinistry(state);
  const subordination = state.regimeMetrics.militarySubordination;
  const corruption = ministry?.internalCorruption ?? 0;

  const raw =
    BALANCE.DEFENSE_LOYALTY_BASE +
    BALANCE.DEFENSE_LOYALTY_SUBORDINATION_FACTOR * subordination -
    BALANCE.DEFENSE_LOYALTY_CORRUPTION_FACTOR * corruption;

  return Math.max(0, Math.min(100, raw));
}

/**
 * Recalcula el catálogo completo de ramas militares. readiness/loyalty
 * CONVERGEN (drift) hacia el objetivo de fórmula en vez de saltar de golpe
 * — ver DEFENSE_CATALOG_DRIFT_RATE en balance.ts.
 */
export function updateDefenseBranches(state: GameState): DefenseBranchState[] {
  const existing = new Map((state.defenseBranches ?? []).map((b) => [b.branch, b]));
  const rate = BALANCE.DEFENSE_CATALOG_DRIFT_RATE;

  return BRANCHES.map((branch) => {
    const prev = existing.get(branch);

    const targetReadiness = calculateBranchReadiness(state, branch, activeCrisisPenalty(state, branch));
    const readiness =
      prev?.readiness === undefined ? targetReadiness : prev.readiness + (targetReadiness - prev.readiness) * rate;

    const targetLoyalty = calculateBranchLoyalty(state);
    const loyalty = prev?.loyalty === undefined ? targetLoyalty : prev.loyalty + (targetLoyalty - prev.loyalty) * rate;

    return {
      id: prev?.id ?? `defense-branch-${branch}`,
      branch,
      readiness: Math.round(readiness * 100) / 100,
      loyalty: Math.round(loyalty * 100) / 100,
    };
  });
}

/**
 * Agrega el catálogo a un solo número de "eficacia de defensa" para uso de
 * otros sistemas que no conocen el catálogo (ej. calculateDefenseImpact en
 * game-over.ts) — promedio simple de readiness, mismo criterio que Educación.
 */
export function calculateAggregateReadiness(branches: DefenseBranchState[]): number {
  if (branches.length === 0) return 0;
  const sum = branches.reduce((acc, b) => acc + b.readiness, 0);
  return Math.round((sum / branches.length) * 100) / 100;
}

/**
 * Riesgo de golpe adicional por lealtad militar deteriorada: a diferencia
 * del promedio, usa la rama MÁS DESLEAL — un solo general descontento ya es
 * un riesgo, aunque las otras dos ramas sean leales. Devuelve 0 si todas las
 * ramas están por encima del umbral.
 */
export function calculateLoyaltyCoupRiskModifier(branches: DefenseBranchState[]): number {
  if (branches.length === 0) return 0;
  const minLoyalty = Math.min(...branches.map((b) => b.loyalty));
  if (minLoyalty >= BALANCE.DEFENSE_LOYALTY_COUP_RISK_THRESHOLD) return 0;
  return (BALANCE.DEFENSE_LOYALTY_COUP_RISK_THRESHOLD - minLoyalty) * BALANCE.DEFENSE_LOYALTY_COUP_RISK_FACTOR;
}

// ─── Recursos cross-ministry: soldiers e infrastructure_capacity ───────────

/**
 * Producción de `soldiers`: conscripción de tropasActivas, escalada por la
 * eficiencia real de reclutamiento del ministerio y duplicada si hay
 * servicio militar obligatorio.
 */
export function calculateSoldierProduction(state: GameState): number {
  const ministry = findDefenseMinistry(state);
  if (!ministry) return 0;
  const ministryImpact = getMinistryImpact(state, "defensa");
  const multiplier = mandatoryService(ministry) ? BALANCE.DEFENSE_SOLDIER_SERVICIO_MILITAR_MULTIPLIER : 1;
  return activeTroops(ministry) * multiplier * (ministryImpact / 100);
}

/**
 * Demanda de `soldiers`: sostenimiento de las tropas activas declaradas
 * (auto-loop, igual que Educación con teachers) — rotación y desgaste
 * exigen algo más que el headcount nominal.
 */
export function calculateSoldierDemand(state: GameState): number {
  const ministry = findDefenseMinistry(state);
  if (!ministry) return 0;
  return activeTroops(ministry) * BALANCE.DEFENSE_SOLDIER_UPKEEP_RATIO;
}

/** Producción de `infrastructure_capacity`: cuerpo de ingenieros militares, escala con gastoEquipamiento×eficiencia. */
export function calculateInfrastructureCapacityProduction(state: GameState): number {
  const ministry = findDefenseMinistry(state);
  if (!ministry) return 0;
  const ministryImpact = getMinistryImpact(state, "defensa");
  const equipment = equipmentSpending(ministry);
  return Math.max(0, ministryImpact * (equipment / 100) * BALANCE.DEFENSE_INFRASTRUCTURE_PRODUCTION_FACTOR);
}

// ─── Programas: MILITARY_MODERNIZATION, OFFICER_LOYALTY_PROGRAM, CIVIC_ACTION_PROGRAM ──

/** Modernización militar: sube readiness en las 3 ramas hacia un máximo. */
export function applyMilitaryModernizationProgram(state: GameState): void {
  for (const branch of state.defenseBranches ?? []) {
    branch.readiness = Math.min(
      BALANCE.MILITARY_MODERNIZATION_READINESS_MAX,
      branch.readiness + BALANCE.MILITARY_MODERNIZATION_READINESS_INCREASE,
    );
  }
}

/** Programa de lealtad de oficiales: sube loyalty en las 3 ramas hacia un máximo. */
export function applyOfficerLoyaltyProgram(state: GameState): void {
  for (const branch of state.defenseBranches ?? []) {
    branch.loyalty = Math.min(
      BALANCE.OFFICER_LOYALTY_PROGRAM_LOYALTY_MAX,
      branch.loyalty + BALANCE.OFFICER_LOYALTY_PROGRAM_LOYALTY_INCREASE,
    );
  }
}

/** Acción cívica militar: inyecta directamente al stock de infrastructure_capacity (recurso, no catálogo — seguro tocarlo, ver resource-balance.ts). */
export function applyCivicActionProgram(state: GameState): void {
  const stock = (state.resourceStocks ?? []).find((s) => s.resourceType === "infrastructure_capacity");
  if (stock) {
    stock.quantity += BALANCE.CIVIC_ACTION_PROGRAM_INFRASTRUCTURE_BONUS;
  }
}

// ─── Crisis: GENERAL_DEFECTION y EQUIPMENT_CRISIS ──────────────────────────

/**
 * Defección/motín de una rama: loyalty crítica en alguna rama + baja
 * subordinación militar general. Penaliza readiness de esa rama
 * temporalmente Y presiona militarySubordination de inmediato (mismo patrón
 * que PRISON_RIOT con civilLiberties: se aplica en PASO 11, después de que
 * PASO 10 ya corrió regenerateRegimeMetrics este turno).
 */
export function detectGeneralDefection(state: GameState, rng: () => number): EventState[] {
  if (state.regimeMetrics.militarySubordination >= BALANCE.GENERAL_DEFECTION_SUBORDINATION_THRESHOLD) return [];

  const branches = state.defenseBranches ?? [];
  const disloyal = branches.filter((b) => b.loyalty < BALANCE.GENERAL_DEFECTION_LOYALTY_THRESHOLD);
  if (disloyal.length === 0) return [];

  if (rng() >= BALANCE.GENERAL_DEFECTION_BASE_PROB) return [];

  const worst = disloyal.reduce((a, b) => (a.loyalty < b.loyalty ? a : b));

  state.regimeMetrics.militarySubordination = Math.max(
    0,
    state.regimeMetrics.militarySubordination + BALANCE.GENERAL_DEFECTION_SUBORDINATION_PENALTY,
  );

  return [{
    id: `general-defection-${state.currentYear}-${state.currentMonth}`,
    type: "GENERAL_DEFECTION",
    severity: Math.round(100 - worst.loyalty),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Defección de generales: la lealtad deteriorada en la rama ${worst.branch} y la débil subordinación militar desembocan en un motín interno. El gobierno logra contenerlo, por ahora.`,
    effectsApplied: {
      branch: worst.branch,
      readinessPenalty: BALANCE.GENERAL_DEFECTION_READINESS_PENALTY,
      durationMonths: BALANCE.GENERAL_DEFECTION_DURATION_MONTHS,
      remainingMonths: BALANCE.GENERAL_DEFECTION_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Decrementa la duración de defecciones activas; resuelve al llegar a 0. */
export function applyGeneralDefectionEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "GENERAL_DEFECTION" && !e.resolvedAt);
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
 * Falla de equipamiento: gasto muy bajo + readiness ya deteriorada. Efecto
 * inmediato (sin duración, como BANK_RUN): golpe puntual de tesorería
 * (reparación de emergencia) + caída puntual de readiness en NAVY (la rama
 * más capital-intensiva, la primera en notar el desgaste de equipo).
 */
export function detectEquipmentCrisis(state: GameState, rng: () => number): EventState[] {
  const ministry = findDefenseMinistry(state);
  if (equipmentSpending(ministry) >= BALANCE.EQUIPMENT_CRISIS_SPENDING_THRESHOLD) return [];

  const navy = findBranch(state, "NAVY");
  if ((navy?.readiness ?? 100) >= BALANCE.EQUIPMENT_CRISIS_READINESS_THRESHOLD) return [];

  if (rng() >= BALANCE.EQUIPMENT_CRISIS_BASE_PROB) return [];

  const treasuryCost = Math.round(scaleByPopulation(BALANCE.EQUIPMENT_CRISIS_TREASURY_COST, state.population));
  state.treasury = Math.max(0, state.treasury - treasuryCost);

  if (navy) {
    navy.readiness = Math.max(0, navy.readiness - BALANCE.EQUIPMENT_CRISIS_READINESS_PENALTY);
  }

  return [{
    id: `equipment-crisis-${state.currentYear}-${state.currentMonth}`,
    type: "EQUIPMENT_CRISIS",
    severity: Math.round(Math.min(100, BALANCE.EQUIPMENT_CRISIS_READINESS_THRESHOLD - (navy?.readiness ?? 0) + 40)),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Falla de equipamiento: años de bajo gasto militar pasan factura — equipo naval obsoleto falla en pleno despliegue, forzando una reparación de emergencia.`,
    effectsApplied: { treasuryCost, readinessPenalty: BALANCE.EQUIPMENT_CRISIS_READINESS_PENALTY },
    resolvedAt: null,
  }];
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const DEFENSE_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "GENERAL_DEFECTION",
    notificationType: "crisis",
    notificationTitle: "Defección de generales",
    detect: (state, rng) => detectGeneralDefection(state, rng),
    applyEffects: (state) => {
      applyGeneralDefectionEffects(state);
      return [];
    },
  },
  {
    eventType: "EQUIPMENT_CRISIS",
    notificationType: "crisis",
    notificationTitle: "Falla de equipamiento",
    detect: (state, rng) => detectEquipmentCrisis(state, rng),
  },
];
