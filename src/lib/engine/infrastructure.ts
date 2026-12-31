// ─── Ministerio de Infraestructura — núcleo común (F5.1, Fase 5) ───────────────
// Primer módulo de Fase 5 (PHASE2.md §3 y §5). A diferencia de F3.1-F3.7 (que
// profundizaban uno de los 8 ministerios originales), esta sesión SIEMBRA un
// ministerio nuevo: `INFRASTRUCTURE` ya estaba en el enum `MinistryKey` desde
// el inicio del proyecto, pero `generateMinistries()` nunca lo creaba.
//
// Las 4 piezas del núcleo común:
//
//  1. Catálogo propio — Infrastructure (ENERGY/WATER/ROADS/RAIL/INTERNET/
//     HOUSING, ya en el enum `InfrastructureType` desde el esquema original,
//     nunca sembrado). `priorizacionUrbanoRural` tensiona los 6 tipos entre
//     sí: cada uno tiene una afinidad urbana natural
//     (INFRASTRUCTURE_URBAN_WEIGHT) — alinear la prioridad con esa afinidad
//     maximiza `coveragePercent` de ese tipo, desalinearla lo penaliza. No
//     hay una sola palanca que suba los 6 a la vez.
//  2. Programas — RURAL_ELECTRIFICATION_PROGRAM, BROADBAND_EXPANSION_PROGRAM,
//     INFRASTRUCTURE_MAINTENANCE_PROGRAM.
//  3. Recursos cross-ministry — INFRASTRUCTURE consume `infrastructure_capacity`
//     (producido por Defensa desde F3.4, sin consumidor hasta ahora —
//     "espera a Infraestructura (Fase 5)", cierra ese TODO explícito).
//  4. Crisis — INFRASTRUCTURE_COLLAPSE, BLACKOUT_CRISIS.
//
// Además (PHASE2.md §5, división regional): `calculateRegionalPoverty` lee
// los campos genéricos de `Region` (ya sembrados desde Salud-3A, hoy solo
// usados por Salud) para dar una lectura de pobreza por región — capa
// nueva, NO reemplaza el agregado nacional (`state.povertyRate`), que sigue
// siendo lo que el resto del motor consume.
//
// coveragePercent/condition usan DRIFT desde el día 1 (lección del bugfix
// de F3.1/F3.2, ver EDUCATION_CATALOG_DRIFT_RATE en balance.ts).
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import { indicatorShock } from "./shocks";
import type {
  GameState,
  InfrastructureState,
  InfrastructureType,
  MinistryState,
  RegionState,
  EconomicSectorState,
  SecurityCategoryState,
  EducationLevelState,
  DefenseBranchState,
  SocialProgramCoverageState,
  AgricultureSectorState,
  EventState,
} from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";
import { calculateGDPWithSectors } from "./economic-sectors";
import { calculateAggregateCrimeRate } from "./security";
import { calculateAggregateEducationLevel } from "./education";
import { calculateLoyaltyCoupRiskModifier } from "./defense";
import { calculatePovertyWithSocialPrograms } from "./social-development";
import { calculateFoodSecurityWithEnvironment } from "./environment";
import type { CrisisDetector } from "./health-crises";

const TYPES: InfrastructureType[] = ["ENERGY", "WATER", "ROADS", "RAIL", "INTERNET", "HOUSING"];

function findInfrastructureMinistry(state: GameState): MinistryState | undefined {
  return state.ministries.find((m) => m.key === "INFRASTRUCTURE" || m.key === "infraestructura");
}

function maintenancePriority(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.inversionMantenimiento;
  return typeof raw === "number" ? raw : 40; // 40 = valor de siembra por defecto
}

function urbanPriority(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.priorizacionUrbanoRural;
  return typeof raw === "number" ? raw : 50;
}

function findInfra(state: GameState, type: InfrastructureType): InfrastructureState | undefined {
  return (state.infrastructures ?? []).find((i) => i.type === type);
}

/** Alineación entre la priorización del jugador y la afinidad urbana/rural natural del tipo: 100 = alineación perfecta, 0 = opuestos totales. */
function alignment(type: InfrastructureType, priority: number): number {
  const naturalWeight = BALANCE.INFRASTRUCTURE_URBAN_WEIGHT[type];
  return 100 - Math.abs(naturalWeight - priority);
}

/** Penalidad temporal activa sobre un tipo, por colapso de infraestructura este mes. */
function activeCollapsePenalty(state: GameState, type: InfrastructureType): number {
  let penalty = 0;
  for (const ev of state.events) {
    if (ev.resolvedAt) continue;
    const fx = ev.effectsApplied as Record<string, unknown>;
    if (ev.type === "INFRASTRUCTURE_COLLAPSE" && fx.type === type && (fx.remainingMonths as number) > 0) {
      penalty += (fx.coveragePenalty as number) ?? 0;
    }
  }
  return penalty;
}

/** Cobertura objetivo de un tipo (0-100): sube con la alineación urbano/rural y con priorizar obra nueva (mantenimiento bajo). */
export function calculateInfrastructureCoverage(state: GameState, type: InfrastructureType, penalty = 0): number {
  const ministry = findInfrastructureMinistry(state);
  const ministryImpact = getMinistryImpact(state, "infraestructura");
  const align = alignment(type, urbanPriority(ministry)) / 100;
  const newConstruction = (100 - maintenancePriority(ministry)) / 100;

  const raw =
    BALANCE.INFRASTRUCTURE_COVERAGE_BASE +
    BALANCE.INFRASTRUCTURE_COVERAGE_EFFICIENCY_FACTOR * ministryImpact +
    BALANCE.INFRASTRUCTURE_COVERAGE_ALIGNMENT_FACTOR * align +
    BALANCE.INFRASTRUCTURE_COVERAGE_NEW_CONSTRUCTION_FACTOR * newConstruction;

  return Math.max(0, Math.min(100, raw - penalty));
}

/** Estado de conservación objetivo de un tipo (0-100): sube con la eficiencia ministerial y con priorizar mantenimiento preventivo. */
export function calculateInfrastructureCondition(state: GameState, type: InfrastructureType): number {
  const ministry = findInfrastructureMinistry(state);
  const ministryImpact = getMinistryImpact(state, "infraestructura");
  const maintenance = maintenancePriority(ministry) / 100;

  const raw =
    BALANCE.INFRASTRUCTURE_CONDITION_BASE +
    BALANCE.INFRASTRUCTURE_CONDITION_EFFICIENCY_FACTOR * ministryImpact +
    BALANCE.INFRASTRUCTURE_CONDITION_MAINTENANCE_FACTOR * maintenance;

  return Math.max(0, Math.min(100, raw));
}

/**
 * Recalcula el catálogo completo de tipos de infraestructura. coveragePercent/
 * condition CONVERGEN (drift) hacia el objetivo de fórmula en vez de saltar
 * de golpe — ver INFRASTRUCTURE_CATALOG_DRIFT_RATE en balance.ts.
 */
export function updateInfrastructures(state: GameState): InfrastructureState[] {
  const existing = new Map((state.infrastructures ?? []).map((i) => [i.type, i]));
  const rate = BALANCE.INFRASTRUCTURE_CATALOG_DRIFT_RATE;

  return TYPES.map((type) => {
    const prev = existing.get(type);

    const targetCoverage = calculateInfrastructureCoverage(state, type, activeCollapsePenalty(state, type));
    const coveragePercent =
      prev?.coveragePercent === undefined ? targetCoverage : prev.coveragePercent + (targetCoverage - prev.coveragePercent) * rate;

    const targetCondition = calculateInfrastructureCondition(state, type);
    const condition = prev?.condition === undefined ? targetCondition : prev.condition + (targetCondition - prev.condition) * rate;

    return {
      id: prev?.id ?? `infrastructure-${type}`,
      type,
      coveragePercent: Math.round(coveragePercent * 100) / 100,
      condition: Math.round(condition * 100) / 100,
    };
  });
}

/** Calidad ponderada del catálogo: promedio de coveragePercent × condition / 100 de los 6 tipos, 0-1. */
export function calculateWeightedInfrastructureQuality(infrastructures: InfrastructureState[]): number {
  if (infrastructures.length === 0) return 0;
  const sum = infrastructures.reduce((acc, i) => acc + (i.coveragePercent / 100) * (i.condition / 100), 0);
  return sum / infrastructures.length;
}

/**
 * PIB con bono de infraestructura: extiende `calculateGDPWithSectors`
 * (Economía, F3.2) con un factor multiplicativo por calidad de
 * infraestructura — mismo patrón que las demás extensiones de la Fase 3/5
 * (el legacy sigue calculando la base, esta capa aporta el término nuevo).
 */
export function calculateGDPWithInfrastructure(
  state: GameState,
  sectors?: EconomicSectorState[],
  infrastructures?: InfrastructureState[],
): number {
  const baseGDP = calculateGDPWithSectors(state, sectors);
  const quality = calculateWeightedInfrastructureQuality(infrastructures ?? state.infrastructures ?? []);
  return baseGDP * (1 + BALANCE.INFRASTRUCTURE_GDP_BONUS_FACTOR * quality);
}

// ─── Recurso cross-ministry: consumo de infrastructure_capacity ────────────

/** Demanda de `infrastructure_capacity`: proporcional a la cobertura total en expansión (más obra nueva consume más capacidad). */
export function calculateInfrastructureCapacityDemand(state: GameState): number {
  const ministry = findInfrastructureMinistry(state);
  if (!ministry) return 0;
  const totalCoverage = (state.infrastructures ?? []).reduce((acc, i) => acc + i.coveragePercent, 0);
  return Math.max(0, totalCoverage * BALANCE.INFRASTRUCTURE_CAPACITY_DEMAND_FACTOR);
}

// ─── División regional (PHASE2.md §5) — lectura, no reemplaza el agregado nacional ──

/**
 * Pobreza estimada por región: combina el agregado nacional con el perfil
 * propio de la región (`povertyRate`/`povertyModifier`, sembrados desde
 * Salud-3A pero solo leídos por Salud hasta ahora). Es una capa de LECTURA
 * nueva para UI/análisis — no reemplaza `state.povertyRate` (el agregado
 * nacional que sigue leyendo el resto del motor).
 */
export function calculateRegionalPoverty(region: RegionState, nationalPovertyRate: number): number {
  const local = region.povertyRate * region.povertyModifier;
  const raw =
    BALANCE.REGIONAL_POVERTY_NATIONAL_WEIGHT * nationalPovertyRate + BALANCE.REGIONAL_POVERTY_LOCAL_WEIGHT * local;
  return Math.max(0, Math.min(100, raw));
}

/** Desglose de pobreza por región, indexado por id de región. */
export function calculateRegionalPovertyBreakdown(state: GameState): Record<string, number> {
  const breakdown: Record<string, number> = {};
  for (const region of state.regions ?? []) {
    breakdown[region.id] = Math.round(calculateRegionalPoverty(region, state.povertyRate) * 100) / 100;
  }
  return breakdown;
}

// ─── Economía Capa A — regional (Fase 4, sept 2026) ─────────────────────────
// A diferencia de `calculateRegionalPovertyBreakdown` (puramente informativa,
// sin call site en turn.ts/snapshot.ts todavía), esta capa SÍ afecta un
// indicador real: `calculateGDPWithRegions` (geopolitics.ts, para evitar el
// import circular infrastructure.ts↔geopolitics.ts) la usa para penalizar
// el PIB nacional cuando la infraestructura está muy concentrada en pocas
// regiones — capacidad productiva ociosa en las regiones rezagadas que el
// agregado de sectores (economic-sectors.ts) no puede ver porque promedia
// todo el país. Vive aquí (no en economic-sectors.ts) porque este archivo ya
// es el dueño de "División regional" desde F5.1 — Region es una entidad
// genérica compartida, no propia de un ministerio (decisión F1.4).

/**
 * Participación económica relativa de una región: su cuota poblacional
 * ajustada por su infraestructura relativa al promedio nacional ponderado
 * — una región mejor conectada que el promedio produce más que su sola
 * cuota poblacional sugeriría (y viceversa). Solo informativo por región;
 * lo que efectivamente entra a `state.gdp` es el agregado de
 * `calculateRegionalDispersionPenalty`.
 */
export function calculateRegionalGDPShare(region: RegionState, weightedNationalInfra: number): number {
  if (weightedNationalInfra <= 0) return region.populationPercent;
  const relativeInfra = region.infrastructureLevel / weightedNationalInfra;
  return region.populationPercent * relativeInfra;
}

/** Desglose de participación económica por región, indexado por id de región. */
export function calculateRegionalGDPBreakdown(state: GameState): Record<string, number> {
  const regions = state.regions ?? [];
  if (regions.length === 0) return {};
  const totalPop = regions.reduce((acc, r) => acc + r.populationPercent, 0) || 100;
  const weightedNationalInfra = regions.reduce(
    (acc, r) => acc + r.infrastructureLevel * (r.populationPercent / totalPop),
    0
  );
  const breakdown: Record<string, number> = {};
  for (const region of regions) {
    breakdown[region.id] = Math.round(calculateRegionalGDPShare(region, weightedNationalInfra) * 100) / 100;
  }
  return breakdown;
}

/**
 * Penalización/bono agregado al PIB por dispersión regional de
 * infraestructura: a mayor desviación estándar ponderada por población
 * entre regiones, mayor la penalización (regiones muy desiguales
 * desperdician capacidad productiva). Acotado a
 * ±REGIONAL_GDP_DISPERSION_CAP para no dominar el cálculo del PIB — mismo
 * espíritu que el bono/penalidad de inversión extranjera de geopolitics.ts.
 */
export function calculateRegionalDispersionPenalty(state: GameState): number {
  const regions = state.regions ?? [];
  if (regions.length < 2) return 0;
  const totalPop = regions.reduce((acc, r) => acc + r.populationPercent, 0) || 100;
  const mean = regions.reduce((acc, r) => acc + r.infrastructureLevel * (r.populationPercent / totalPop), 0);
  const variance = regions.reduce(
    (acc, r) => acc + (r.populationPercent / totalPop) * Math.pow(r.infrastructureLevel - mean, 2),
    0
  );
  const stdDev = Math.sqrt(variance);
  // stdDev de infraestructura (0-100) rara vez supera ~30 en la práctica —
  // se normaliza dividiendo entre 50 para que el factor quede en un rango
  // manejable antes de aplicar REGIONAL_GDP_DISPERSION_FACTOR.
  const raw = -(stdDev / 50) * BALANCE.REGIONAL_GDP_DISPERSION_FACTOR;
  return Math.max(-BALANCE.REGIONAL_GDP_DISPERSION_CAP, Math.min(BALANCE.REGIONAL_GDP_DISPERSION_CAP, raw));
}

// ─── Seguridad Capa A — regional (Fase 4, sept 2026) ────────────────────────
// Mismo espíritu que la Capa A de Economía (arriba): a diferencia de
// calculateRegionalPovertyBreakdown (F5.1, informativa, sin call site real),
// esta SÍ afecta un indicador real — calculateCrimeRateWithRegions extiende
// calculateAggregateCrimeRate (security.ts) con la dificultad de acceso
// estatal promedio (accessModifier, campo genérico de Region sembrado desde
// Salud-3A). Vive aquí, no en security.ts, por el mismo motivo que la Capa A
// de Economía: Region es una entidad genérica compartida (decisión F1.4),
// toda lectura regional vive junta independientemente de qué indicador afecte.

/**
 * Penalización/bono al crimen nacional por dificultad de acceso estatal
 * promedio (ponderada por población): regiones con `accessModifier` alto
 * (mal acceso — el mismo campo que ya penaliza la cobertura de salud en
 * indicators.ts) son más difíciles de patrullar/vigilar, así que un
 * promedio nacional peor que el punto neutro (0.5) eleva el crimen efectivo
 * más allá de lo que el agregado de categorías por sí solo captura — y un
 * promedio mejor lo reduce. Acotado a ±REGIONAL_CRIME_ACCESS_CAP.
 */
export function calculateRegionalAccessCrimePenalty(state: GameState): number {
  const regions = state.regions ?? [];
  if (regions.length === 0) return 0;
  const totalPop = regions.reduce((acc, r) => acc + r.populationPercent, 0) || 100;
  const weightedAccess = regions.reduce(
    (acc, r) => acc + (r.accessModifier ?? 0.5) * (r.populationPercent / totalPop),
    0
  );
  // 0.5 es el punto neutro: ni penaliza ni beneficia. Los presets sembrados
  // (game-factory.ts:generateRegions) varían entre ~0.1 (capital, buen
  // acceso) y ~0.9 (region remota, mal acceso).
  const raw = (weightedAccess - 0.5) * BALANCE.REGIONAL_CRIME_ACCESS_FACTOR;
  return Math.max(-BALANCE.REGIONAL_CRIME_ACCESS_CAP, Math.min(BALANCE.REGIONAL_CRIME_ACCESS_CAP, raw));
}

/**
 * Crimen nacional con dificultad de acceso regional: extiende
 * `calculateAggregateCrimeRate` (security.ts) — mismo patrón de wrapper-chain
 * que el resto de la Fase 3/4/5.
 */
export function calculateCrimeRateWithRegions(
  state: GameState,
  categories?: SecurityCategoryState[],
): number {
  const baseCrimeRate = calculateAggregateCrimeRate(categories ?? state.securityCategories ?? []);
  const penalty = calculateRegionalAccessCrimePenalty(state);
  // Choque persistente de los eventos (Issue 25): las crisis criminales suben el crimen y se disipan solas
  return Math.max(0, Math.min(100, baseCrimeRate * (1 + penalty) + indicatorShock(state, "crimeRate")));
}

// ─── Educación Capa A — regional (Fase 4, sept 2026) ────────────────────────
// Mismo espíritu que las Capas A de Economía y Seguridad: entra a un
// indicador real (state.educationLevel), no es solo informativa. A
// diferencia de Seguridad (que usa `accessModifier` — dificultad de acceso
// físico), Educación usa `infrastructureLevel` — deliberado, para no repetir
// el mismo mecanismo dos veces: escuelas necesitan edificios/electricidad/
// internet, que es justamente lo que ese campo genérico de Region mide.

/**
 * Bono/penalización a la calidad educativa nacional por infraestructura
 * regional promedio (ponderada por población): regiones con
 * `infrastructureLevel` por encima del punto neutro (50, el punto medio
 * observado en los presets sembrados — game-factory.ts:generateRegions)
 * tienen escuelas mejor equipadas, elevando la calidad efectiva más allá
 * de lo que el agregado de niveles (EducationLevelState) por sí solo
 * captura; por debajo, la penaliza. Acotado a
 * ±REGIONAL_EDUCATION_INFRA_CAP.
 */
export function calculateRegionalEducationInfrastructureBonus(state: GameState): number {
  const regions = state.regions ?? [];
  if (regions.length === 0) return 0;
  const totalPop = regions.reduce((acc, r) => acc + r.populationPercent, 0) || 100;
  const weightedInfra = regions.reduce(
    (acc, r) => acc + r.infrastructureLevel * (r.populationPercent / totalPop),
    0
  );
  const raw = ((weightedInfra - 50) / 50) * BALANCE.REGIONAL_EDUCATION_INFRA_FACTOR;
  return Math.max(-BALANCE.REGIONAL_EDUCATION_INFRA_CAP, Math.min(BALANCE.REGIONAL_EDUCATION_INFRA_CAP, raw));
}

/**
 * Calidad educativa nacional con infraestructura regional: extiende
 * `calculateAggregateEducationLevel` (education.ts) — mismo patrón de
 * wrapper-chain que el resto de la Fase 3/4/5.
 */
export function calculateEducationLevelWithRegions(
  state: GameState,
  levels?: EducationLevelState[],
): number {
  const baseLevel = calculateAggregateEducationLevel(levels ?? state.educationLevels ?? []);
  const bonus = calculateRegionalEducationInfrastructureBonus(state);
  return Math.max(0, Math.min(100, baseLevel * (1 + bonus)));
}

// ─── Defensa Capa A — regional (Fase 4, sept 2026) ──────────────────────────
// Defensa no tiene un "aggregate scalar" propio como crimeRate/educationLevel
// que envolver — su indicador real hacia el resto del motor es el modificador
// de riesgo de golpe (calculateLoyaltyCoupRiskModifier, defense.ts), un
// término ADITIVO que game-over.ts suma directo a coupRisk (no un agregado
// que se recalcula de cero). Esta Capa A extiende ESE término, mismo patrón
// de wrapper-chain que las otras Capas A pero sobre un aditivo en vez de un
// promedio. A propósito es ASIMÉTRICO — solo penaliza, nunca bonifica —
// mismo espíritu que el término base (que solo activa bajo el umbral de
// lealtad, nunca resta riesgo por encima de él).

/**
 * Modificador adicional de riesgo de golpe por dificultad de acceso estatal
 * regional promedio (ponderada por población): territorio mal conectado
 * (accessModifier alto) tensiona la logística militar y el control
 * territorial más allá de lo que la lealtad de las ramas por sí sola
 * captura. Solo penaliza (nunca resta riesgo por buen acceso). Acotado a
 * REGIONAL_DEFENSE_ACCESS_CAP.
 */
export function calculateRegionalDefenseCoupRiskModifier(state: GameState): number {
  const regions = state.regions ?? [];
  if (regions.length === 0) return 0;
  const totalPop = regions.reduce((acc, r) => acc + r.populationPercent, 0) || 100;
  const weightedAccess = regions.reduce(
    (acc, r) => acc + (r.accessModifier ?? 0.5) * (r.populationPercent / totalPop),
    0
  );
  const raw = Math.max(0, weightedAccess - 0.5) * BALANCE.REGIONAL_DEFENSE_ACCESS_FACTOR;
  return Math.min(BALANCE.REGIONAL_DEFENSE_ACCESS_CAP, raw);
}

/**
 * Modificador de riesgo de golpe con dificultad de acceso regional: extiende
 * `calculateLoyaltyCoupRiskModifier` (defense.ts) — mismo patrón de
 * wrapper-chain que el resto de la Fase 3/4/5, aplicado a un término
 * aditivo en vez de un agregado promedio.
 */
export function calculateLoyaltyCoupRiskModifierWithRegions(
  state: GameState,
  branches?: DefenseBranchState[],
): number {
  const baseModifier = calculateLoyaltyCoupRiskModifier(branches ?? state.defenseBranches ?? []);
  const regionalModifier = calculateRegionalDefenseCoupRiskModifier(state);
  return baseModifier + regionalModifier;
}

// ─── Desarrollo Social Capa A — regional (Fase 4, sept 2026) ────────────────
// Mismo espíritu que las Capas A anteriores: entra a un indicador real
// (state.povertyRate), a diferencia de calculateRegionalPovertyBreakdown
// (F5.1, informativa) que hasta ahora no tenía NINGÚN consumidor —
// literalmente el gap que F5.1 dejó documentado ("Pendiente: afectar
// aprobación/estabilidad por región de forma real — hoy solo se lee, no se
// aplica ningún efecto de vuelta al juego"). Esta capa por fin le da un
// consumidor real a esa lectura, en vez de dejarla como reporte muerto.

/**
 * Penalización a la pobreza nacional por dispersión regional (desviación
 * estándar ponderada por población de `calculateRegionalPovertyBreakdown`,
 * F5.1): regiones muy desiguales en pobreza generan más descontento/mayor
 * pobreza efectiva de la que el promedio nacional simple sugiere — mismo
 * patrón matemático que `calculateRegionalDispersionPenalty` (Economía,
 * F4.1), aquí SIEMPRE positivo (nunca reduce pobreza — dispersión alta es
 * estrictamente mala, no hay "buena dispersión" simétrica). Acotado a
 * `REGIONAL_POVERTY_DISPERSION_CAP`.
 */
export function calculateRegionalPovertyDispersionPenalty(state: GameState): number {
  const regions = state.regions ?? [];
  if (regions.length < 2) return 0;
  const breakdown = calculateRegionalPovertyBreakdown(state);
  const totalPop = regions.reduce((acc, r) => acc + r.populationPercent, 0) || 100;
  const mean = regions.reduce((acc, r) => acc + (breakdown[r.id] ?? 0) * (r.populationPercent / totalPop), 0);
  const variance = regions.reduce(
    (acc, r) => acc + (r.populationPercent / totalPop) * Math.pow((breakdown[r.id] ?? 0) - mean, 2),
    0
  );
  const stdDev = Math.sqrt(variance);
  // stdDev de pobreza regional (0-100) rara vez supera ~30 en la práctica —
  // mismo criterio de normalización (÷50) que calculateRegionalDispersionPenalty.
  const raw = (stdDev / 50) * BALANCE.REGIONAL_POVERTY_DISPERSION_FACTOR;
  return Math.min(BALANCE.REGIONAL_POVERTY_DISPERSION_CAP, raw);
}

/**
 * Pobreza nacional con dispersión regional: extiende
 * `calculatePovertyWithSocialPrograms` (social-development.ts) — mismo
 * patrón de wrapper-chain que el resto de la Fase 3/4/5.
 */
export function calculatePovertyWithRegionalDispersion(
  state: GameState,
  coverages?: SocialProgramCoverageState[],
): number {
  const basePoverty = calculatePovertyWithSocialPrograms(state, coverages);
  // Aditivo en puntos porcentuales (no multiplicativo): povertyRate ya es
  // una escala de puntos 0-100, igual que coupRisk — mismo criterio que
  // calculateRegionalDefenseCoupRiskModifier (F4.9), a diferencia de las
  // Capas A que envuelven un factor multiplicativo (PIB/crimen/educación).
  const penalty = calculateRegionalPovertyDispersionPenalty(state);
  return Math.max(0, Math.min(100, basePoverty + penalty));
}

// ─── Agricultura Capa A — regional (Fase 4, sept 2026) ──────────────────────
// Mismo espíritu que las otras Capas A: entra a un indicador real
// (state.foodSecurity), extendiendo la cadena existente
// (calculateFoodSecurityWithTrade [Agricultura, F3.6] →
// calculateFoodSecurityWithEnvironment [Ambiente, F5.3] →
// calculateFoodSecurityWithRegions [aquí]).
//
// DIFERENCIA con las 6 Capas A anteriores: todas promedian TODAS las
// regiones por igual. Esta es la PRIMERA que filtra por `type` de región
// — solo las `RURAL` — porque la seguridad alimentaria depende
// específicamente de la infraestructura de las zonas productoras, no del
// promedio nacional (una capital con excelente infraestructura no
// compensa que las zonas rurales estén aisladas).

/**
 * Bono/penalización a la seguridad alimentaria por infraestructura de las
 * regiones RURAL promedio (ponderada por población, solo entre regiones
 * `type === "RURAL"`): mejor infraestructura rural (caminos, electrificación)
 * facilita sacar la cosecha a mercado; peor infraestructura la dificulta,
 * más allá de lo que el catálogo de sectores por sí solo captura. Si no hay
 * regiones rurales sembradas, no hay bono ni penalización. Acotado a
 * `±REGIONAL_FOOD_SECURITY_INFRA_CAP`.
 */
export function calculateRegionalFoodSecurityBonus(state: GameState): number {
  const ruralRegions = (state.regions ?? []).filter((r) => r.type === "RURAL");
  if (ruralRegions.length === 0) return 0;
  const totalRuralPop = ruralRegions.reduce((acc, r) => acc + r.populationPercent, 0) || 100;
  const weightedInfra = ruralRegions.reduce(
    (acc, r) => acc + r.infrastructureLevel * (r.populationPercent / totalRuralPop),
    0
  );
  const raw = ((weightedInfra - 50) / 50) * BALANCE.REGIONAL_FOOD_SECURITY_INFRA_FACTOR;
  return Math.max(-BALANCE.REGIONAL_FOOD_SECURITY_INFRA_CAP, Math.min(BALANCE.REGIONAL_FOOD_SECURITY_INFRA_CAP, raw));
}

/**
 * Seguridad alimentaria con infraestructura rural regional: extiende
 * `calculateFoodSecurityWithEnvironment` (environment.ts) — nuevo final de
 * la cadena (`calculateFoodSecurityWithTrade → WithEnvironment →
 * WithRegions`).
 */
export function calculateFoodSecurityWithRegions(
  state: GameState,
  sectors?: AgricultureSectorState[],
): number {
  const baseFoodSecurity = calculateFoodSecurityWithEnvironment(state, sectors);
  const bonus = calculateRegionalFoodSecurityBonus(state);
  // Choque persistente de los eventos (Issue 25): los desastres bajan la seguridad alimentaria y se disipan solos
  return Math.max(0, Math.min(100, baseFoodSecurity * (1 + bonus) + indicatorShock(state, "foodSecurity")));
}

// ─── Programas: RURAL_ELECTRIFICATION_PROGRAM, BROADBAND_EXPANSION_PROGRAM, INFRASTRUCTURE_MAINTENANCE_PROGRAM ──

/** Electrificación rural: sube coveragePercent de ENERGY hacia un máximo. */
export function applyRuralElectrificationProgram(state: GameState): void {
  const infra = findInfra(state, "ENERGY");
  if (!infra) return;
  infra.coveragePercent = Math.min(BALANCE.RURAL_ELECTRIFICATION_COVERAGE_MAX, infra.coveragePercent + BALANCE.RURAL_ELECTRIFICATION_COVERAGE_INCREASE);
}

/** Expansión de banda ancha: sube coveragePercent de INTERNET hacia un máximo. */
export function applyBroadbandExpansionProgram(state: GameState): void {
  const infra = findInfra(state, "INTERNET");
  if (!infra) return;
  infra.coveragePercent = Math.min(BALANCE.BROADBAND_EXPANSION_COVERAGE_MAX, infra.coveragePercent + BALANCE.BROADBAND_EXPANSION_COVERAGE_INCREASE);
}

/** Mantenimiento acelerado: sube condition en los 6 tipos hacia un máximo. */
export function applyInfrastructureMaintenanceProgram(state: GameState): void {
  for (const infra of state.infrastructures ?? []) {
    infra.condition = Math.min(BALANCE.INFRASTRUCTURE_MAINTENANCE_CONDITION_MAX, infra.condition + BALANCE.INFRASTRUCTURE_MAINTENANCE_CONDITION_INCREASE);
  }
}

// ─── Crisis: INFRASTRUCTURE_COLLAPSE y BLACKOUT_CRISIS ─────────────────────

/**
 * Colapso de infraestructura: el tipo con peor condition sostenida
 * (subinversión crónica) falla. Penaliza coveragePercent de ese tipo
 * temporalmente + golpe puntual de tesorería, mismo patrón que
 * EQUIPMENT_CRISIS.
 */
export function detectInfrastructureCollapse(state: GameState, rng: () => number): EventState[] {
  const worst = [...(state.infrastructures ?? [])].sort((a, b) => a.condition - b.condition)[0];
  if (!worst || worst.condition >= BALANCE.INFRASTRUCTURE_COLLAPSE_CONDITION_THRESHOLD) return [];
  if (rng() >= BALANCE.INFRASTRUCTURE_COLLAPSE_BASE_PROB) return [];

  state.treasury = Math.max(0, state.treasury - BALANCE.INFRASTRUCTURE_COLLAPSE_TREASURY_COST);

  return [{
    id: `infrastructure-collapse-${state.currentYear}-${state.currentMonth}`,
    type: "INFRASTRUCTURE_COLLAPSE",
    severity: Math.round(100 - worst.condition),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Colapso de infraestructura: la red de ${worst.type.toLowerCase()}, deteriorada por años de subinversión, sufre una falla mayor. El gobierno destina fondos de emergencia a la reparación.`,
    effectsApplied: {
      type: worst.type,
      coveragePenalty: BALANCE.INFRASTRUCTURE_COLLAPSE_COVERAGE_PENALTY,
      durationMonths: BALANCE.INFRASTRUCTURE_COLLAPSE_DURATION_MONTHS,
      remainingMonths: BALANCE.INFRASTRUCTURE_COLLAPSE_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Decrementa la duración de colapsos activos; resuelve al llegar a 0. */
export function applyInfrastructureCollapseEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "INFRASTRUCTURE_COLLAPSE" && !e.resolvedAt);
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
 * Apagón nacional: ENERGY con condition Y coverage críticos a la vez.
 * Efecto inmediato (sin duración, como BANK_RUN): penaliza productivity de
 * los 3 sectores económicos por igual — un apagón detiene fábricas,
 * comercio y hasta el campo mecanizado. Cruza a economicSectors
 * directamente, mismo criterio que otras crisis que tocan campos
 * compartidos de otro ministerio.
 */
export function detectBlackoutCrisis(state: GameState, rng: () => number): EventState[] {
  const energy = findInfra(state, "ENERGY");
  if (!energy) return [];
  if (energy.condition >= BALANCE.BLACKOUT_CRISIS_CONDITION_THRESHOLD) return [];
  if (energy.coveragePercent >= BALANCE.BLACKOUT_CRISIS_COVERAGE_THRESHOLD) return [];
  if (rng() >= BALANCE.BLACKOUT_CRISIS_BASE_PROB) return [];

  for (const sector of state.economicSectors ?? []) {
    sector.productivity = Math.max(0, sector.productivity - BALANCE.BLACKOUT_CRISIS_PRODUCTIVITY_PENALTY);
  }

  return [{
    id: `blackout-crisis-${state.currentYear}-${state.currentMonth}`,
    type: "BLACKOUT_CRISIS",
    severity: Math.round(100 - energy.condition),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Apagón nacional: la red eléctrica, con cobertura y mantenimiento críticos a la vez, colapsa por completo durante varias horas. La actividad económica se detiene en todo el país.`,
    effectsApplied: { productivityPenalty: BALANCE.BLACKOUT_CRISIS_PRODUCTIVITY_PENALTY },
    resolvedAt: null,
  }];
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const INFRASTRUCTURE_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "INFRASTRUCTURE_COLLAPSE",
    notificationType: "crisis",
    notificationTitle: "Colapso de infraestructura",
    detect: (state, rng) => detectInfrastructureCollapse(state, rng),
    applyEffects: (state) => {
      applyInfrastructureCollapseEffects(state);
      return [];
    },
  },
  {
    eventType: "BLACKOUT_CRISIS",
    notificationType: "crisis",
    notificationTitle: "Apagón nacional",
    detect: (state, rng) => detectBlackoutCrisis(state, rng),
  },
];
