// ─── Ministerio de Medio Ambiente — integración ligera (F5.3, Fase 5) ──────────
// Quinto ministerio de PHASE2.md §4, con integración deliberadamente más
// liviana que los 7 de la Fase 3 (ver balance.ts § "Resto de Fase 2"):
// conecta a UN indicador existente (Agricultura, F3.6) en vez de un núcleo
// común completo. PHASE2.md §8: "contaminación, emisiones... conectar a
// salud, agricultura, eventos" — se conecta a Agricultura, no a Salud, para
// no tocar el sistema de enfermedades (mucho más sensible y con tests
// extensos que este alcance ligero no justifica arriesgar).

import type { GameState, AgricultureSectorState, PollutionSourceState, EventState } from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";
import { calculateFoodSecurityWithTrade } from "./agriculture";
import type { CrisisDetector } from "./health-crises";

function findEnvironmentMinistry(state: GameState) {
  return state.ministries.find((m) => m.key === "ENVIRONMENT" || m.key === "medio_ambiente");
}

function regulationStrength(ministry: ReturnType<typeof findEnvironmentMinistry>): number {
  const raw = ministry?.subDecisions?.regulacionAmbiental;
  return typeof raw === "number" ? raw : 40; // 40 = valor de siembra por defecto
}

/**
 * Inversión en energías limpias — sembrada desde F5.3 (`game-factory.ts`) y
 * renderizada como slider real en `sub-decisions.tsx`, pero sin ningún
 * efecto en el motor hasta el catálogo de contaminación de esta sesión
 * (ver `calculateTargetPollution`). Hallazgo real, corregido de paso.
 */
function cleanEnergyInvestment(ministry: ReturnType<typeof findEnvironmentMinistry>): number {
  const raw = ministry?.subDecisions?.inversionEnergiasLimpias;
  return typeof raw === "number" ? raw : 30;
}

/** Calidad ambiental 0-100: sube con eficiencia ministerial y regulación estricta. */
export function calculateEnvironmentalQuality(state: GameState): number {
  const ministry = findEnvironmentMinistry(state);
  const ministryImpact = getMinistryImpact(state, "medio_ambiente");
  const regulation = regulationStrength(ministry);

  const raw =
    BALANCE.ENVIRONMENT_QUALITY_BASE +
    BALANCE.ENVIRONMENT_QUALITY_EFFICIENCY_FACTOR * ministryImpact +
    BALANCE.ENVIRONMENT_QUALITY_REGULATION_FACTOR * regulation;

  return Math.max(0, Math.min(100, raw));
}

// ─── Emisiones como concepto propio (cierra otro tercio de PHASE2.md #8,
// sept 2026) ──────────────────────────────────────────────────────────────
// Antes, "calidad ambiental" era el único indicador — un agregado de
// regulación + eficiencia ministerial, sin relación con cuánto contamina
// realmente el país. Se desglosa un concepto propio: la actividad
// industrial (Economía) y agroindustrial (Agricultura) generan emisiones,
// leyendo campos que esos ministerios ya calculan (mismo criterio de "no
// duplicar cálculo" del resto del proyecto) — la regulación ambiental
// MITIGA las emisiones por unidad de actividad (producción más limpia),
// no las elimina ni reduce la producción en sí.

/**
 * Emisiones 0-100: actividad del sector INDUSTRIAL (Economía) + AGROINDUSTRY
 * (Agricultura), mitigadas por la regulación ambiental del ministerio.
 */
export function calculateEmissionsLevel(state: GameState): number {
  const ministry = findEnvironmentMinistry(state);
  const regulation = regulationStrength(ministry);

  const industrial = (state.economicSectors ?? []).find((s) => s.sector === "INDUSTRIAL");
  const agroindustry = (state.agricultureSectors ?? []).find((s) => s.sector === "AGROINDUSTRY");

  const industrialActivity = industrial ? industrial.productivity * (industrial.outputShare / 100) : 0;
  const agroActivity = agroindustry ? agroindustry.yield * (agroindustry.landShare / 100) : 0;

  const mitigation = 1 - (regulation / 100) * BALANCE.EMISSIONS_REGULATION_MITIGATION;
  const raw =
    (industrialActivity * BALANCE.EMISSIONS_INDUSTRIAL_FACTOR + agroActivity * BALANCE.EMISSIONS_AGROINDUSTRY_FACTOR) *
    mitigation;

  return Math.max(0, Math.min(100, raw));
}

/**
 * Calidad ambiental con emisiones: extiende `calculateEnvironmentalQuality`
 * (legacy, sin cambios) restando una penalidad proporcional al nivel de
 * emisiones — mismo patrón de cadena que el resto del proyecto (el legacy
 * sigue calculando la base, esta capa aporta el término nuevo).
 */
export function calculateEnvironmentalQualityWithEmissions(state: GameState): number {
  const baseQuality = calculateEnvironmentalQuality(state);
  const emissions = calculateEmissionsLevel(state);
  const penalty = (emissions / 100) * BALANCE.EMISSIONS_QUALITY_PENALTY_FACTOR;
  return Math.max(0, Math.min(100, baseQuality - penalty));
}

// ─── Catálogo de contaminación (núcleo común, sept 2026) ───────────────────
// Primer catálogo real de Ambiente — antes solo wrappers computados. 3
// medios (AIR/WATER/SOIL), cada uno con sensibilidad distinta a las 2
// palancas del ministerio: `inversionEnergiasLimpias` (recién conectada,
// ver arriba) mitiga fuerte AIR, débil WATER, nada SOIL; `regulacionAmbiental`
// mitiga las 3, mejor WATER/SOIL que AIR. Cubrir los 3 medios requiere
// AMBAS palancas, ninguna sola alcanza — tensión real, no una sola perilla.

function findPollutionSource(state: GameState, source: "AIR" | "WATER" | "SOIL"): PollutionSourceState | undefined {
  return (state.pollutionSources ?? []).find((p) => p.source === source);
}

function driftToward(prev: number | undefined, target: number, rate: number): number {
  if (prev === undefined) return target;
  return prev + (target - prev) * rate;
}

/** Actividad industrial/agroindustrial ya calculada por Economía/Agricultura — mismo dato que lee calculateEmissionsLevel, sin duplicar cálculo. */
function readActivity(state: GameState): { industrial: number; agro: number } {
  const industrial = (state.economicSectors ?? []).find((s) => s.sector === "INDUSTRIAL");
  const agroindustry = (state.agricultureSectors ?? []).find((s) => s.sector === "AGROINDUSTRY");
  return {
    industrial: industrial ? industrial.productivity * (industrial.outputShare / 100) : 0,
    agro: agroindustry ? agroindustry.yield * (agroindustry.landShare / 100) : 0,
  };
}

function calculateTargetPollution(state: GameState, source: "AIR" | "WATER" | "SOIL"): number {
  const ministry = findEnvironmentMinistry(state);
  const cleanEnergy = cleanEnergyInvestment(ministry) / 100;
  const regulation = regulationStrength(ministry) / 100;
  const { industrial, agro } = readActivity(state);

  let raw = BALANCE.POLLUTION_BASE;
  if (source === "AIR") {
    raw +=
      BALANCE.POLLUTION_INDUSTRIAL_AIR_FACTOR * industrial -
      BALANCE.POLLUTION_CLEAN_ENERGY_AIR_MITIGATION * cleanEnergy -
      BALANCE.POLLUTION_REGULATION_AIR_MITIGATION * regulation;
  } else if (source === "WATER") {
    raw +=
      BALANCE.POLLUTION_INDUSTRIAL_WATER_FACTOR * industrial +
      BALANCE.POLLUTION_AGRO_WATER_FACTOR * agro -
      BALANCE.POLLUTION_CLEAN_ENERGY_WATER_MITIGATION * cleanEnergy -
      BALANCE.POLLUTION_REGULATION_WATER_MITIGATION * regulation;
  } else {
    raw += BALANCE.POLLUTION_AGRO_SOIL_FACTOR * agro - BALANCE.POLLUTION_REGULATION_SOIL_MITIGATION * regulation;
  }

  return Math.max(0, Math.min(100, raw));
}

/**
 * Recalcula el catálogo de contaminación. Se llama una vez por turno
 * (turn.ts) después de que los sectores de Economía/Agricultura ya están
 * actualizados. pollutionLevel CONVERGE hacia el objetivo de fórmula
 * (drift) — misma regla desde el bugfix de F3.1/F3.2 (54c7fa4).
 */
export function updatePollutionSources(state: GameState): PollutionSourceState[] {
  const rate = BALANCE.POLLUTION_CATALOG_DRIFT_RATE;
  return (["AIR", "WATER", "SOIL"] as const).map((source) => {
    const prev = findPollutionSource(state, source);
    const target = calculateTargetPollution(state, source);
    return {
      id: prev?.id ?? `pollution-source-${source}`,
      source,
      pollutionLevel: Math.round(driftToward(prev?.pollutionLevel, target, rate) * 100) / 100,
    };
  });
}

function calculateAggregatePollution(sources: PollutionSourceState[]): number {
  if (sources.length === 0) return 0;
  return sources.reduce((acc, s) => acc + s.pollutionLevel, 0) / sources.length;
}

/**
 * Calidad ambiental con contaminación por medio: extiende
 * `calculateEnvironmentalQualityWithEmissions` (sin cambios) restando una
 * penalidad adicional, moderada, por el promedio de los 3 medios — nuevo
 * final de la cadena de calidad ambiental. `sources` opcional (mismo
 * patrón que `calculateEducationLevelWithRegions`, infrastructure.ts) para
 * uso sin mutar `state` desde contextos de solo lectura.
 */
export function calculateEnvironmentalQualityWithPollutionSources(
  state: GameState,
  sources?: PollutionSourceState[],
): number {
  const baseQuality = calculateEnvironmentalQualityWithEmissions(state);
  const aggregate = calculateAggregatePollution(sources ?? state.pollutionSources ?? []);
  const penalty = (aggregate / 100) * BALANCE.POLLUTION_QUALITY_PENALTY_FACTOR;
  return Math.max(0, Math.min(100, baseQuality - penalty));
}

// ─── Recurso cross-ministry: infraestructura de energía limpia ─────────────

/**
 * demanda_infra_limpia = inversionEnergiasLimpias × FACTOR — reutiliza
 * `infrastructure_capacity` (Defensa, F3.4), ya con 1 consumidor —
 * Infraestructura, F5.1 — este es el SEGUNDO.
 */
export function calculateCleanEnergyInfraDemand(state: GameState): number {
  const ministry = findEnvironmentMinistry(state);
  if (!ministry) return 0;
  return Math.max(0, cleanEnergyInvestment(ministry) * BALANCE.ENVIRONMENT_CLEAN_ENERGY_INFRA_DEMAND_FACTOR);
}

/**
 * Seguridad alimentaria con efecto ambiental: extiende
 * `calculateFoodSecurityWithTrade` (Agricultura, F3.6) con un bono/penalidad
 * por calidad ambiental — mismo patrón de extensión que la cadena de PIB
 * (Sectores → Infraestructura → Geopolítica). Usa la calidad CON
 * contaminación por medio (nuevo final de la cadena de calidad ambiental).
 */
export function calculateFoodSecurityWithEnvironment(state: GameState, sectors?: AgricultureSectorState[]): number {
  const baseFoodSecurity = calculateFoodSecurityWithTrade(state, sectors);
  const quality = calculateEnvironmentalQualityWithPollutionSources(state);
  const bonus = ((quality - 50) / 50) * BALANCE.ENVIRONMENT_FOOD_SECURITY_FACTOR;
  return Math.max(0, Math.min(100, baseFoodSecurity + bonus));
}

// ─── Programas operativos ───────────────────────────────────────────────────

/** Monitoreo de calidad del aire: baja pollutionLevel AIR hacia un mínimo. */
export function applyAirQualityMonitoringProgram(state: GameState): void {
  const air = findPollutionSource(state, "AIR");
  if (!air) return;
  air.pollutionLevel = Math.max(BALANCE.AIR_QUALITY_MONITORING_POLLUTION_MIN, air.pollutionLevel - BALANCE.AIR_QUALITY_MONITORING_POLLUTION_DECREASE);
}

/** Tratamiento de agua: baja pollutionLevel WATER hacia un mínimo. */
export function applyWaterTreatmentProgram(state: GameState): void {
  const water = findPollutionSource(state, "WATER");
  if (!water) return;
  water.pollutionLevel = Math.max(BALANCE.WATER_TREATMENT_POLLUTION_MIN, water.pollutionLevel - BALANCE.WATER_TREATMENT_POLLUTION_DECREASE);
}

/** Reforestación: baja pollutionLevel SOIL hacia un mínimo, y da un bono MENOR a AIR. */
export function applyReforestationProgram(state: GameState): void {
  const soil = findPollutionSource(state, "SOIL");
  if (soil) {
    soil.pollutionLevel = Math.max(BALANCE.REFORESTATION_SOIL_POLLUTION_MIN, soil.pollutionLevel - BALANCE.REFORESTATION_SOIL_POLLUTION_DECREASE);
  }
  const air = findPollutionSource(state, "AIR");
  if (air) {
    air.pollutionLevel = Math.max(0, air.pollutionLevel - BALANCE.REFORESTATION_AIR_POLLUTION_DECREASE);
  }
}

// ─── Crisis: WATER_CONTAMINATION_CRISIS ────────────────────────────────────

/**
 * Contaminación del agua: WATER muy alto daña temporalmente el yield de
 * AGROINDUSTRY (mismo patrón de duración que TEACHER_STRIKE/LABOR_STRIKE_
 * WAVE) — sin tocar Salud, mismo criterio ya documentado (PHASE2.md #8).
 */
export function detectWaterContaminationCrisis(state: GameState, rng: () => number): EventState[] {
  const water = findPollutionSource(state, "WATER");
  if (!water) return [];
  if (water.pollutionLevel < BALANCE.WATER_CONTAMINATION_THRESHOLD) return [];
  if (rng() >= BALANCE.WATER_CONTAMINATION_BASE_PROB) return [];

  return [{
    id: `water-contamination-${state.currentYear}-${state.currentMonth}`,
    type: "WATER_CONTAMINATION_CRISIS",
    severity: Math.round(water.pollutionLevel),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Contaminación del agua: niveles críticos en cursos de agua dañan los cultivos de agroindustria de la región.`,
    effectsApplied: {
      yieldPenalty: BALANCE.WATER_CONTAMINATION_YIELD_PENALTY,
      durationMonths: BALANCE.WATER_CONTAMINATION_DURATION_MONTHS,
      remainingMonths: BALANCE.WATER_CONTAMINATION_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Aplica/decrementa el efecto de contaminaciones activas sobre el yield de AGROINDUSTRY. */
export function applyWaterContaminationEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "WATER_CONTAMINATION_CRISIS" && !e.resolvedAt);
  for (const ev of active) {
    const fx = ev.effectsApplied as Record<string, unknown>;
    const agroindustry = (state.agricultureSectors ?? []).find((s) => s.sector === "AGROINDUSTRY");
    const remaining = (fx.remainingMonths as number) ?? 0;

    if (agroindustry && remaining > 0) {
      agroindustry.yield = Math.max(0, agroindustry.yield - (fx.yieldPenalty as number));
    }

    fx.remainingMonths = remaining - 1;
    if ((fx.remainingMonths as number) <= 0) {
      ev.resolvedAt = `${state.currentYear}-${state.currentMonth}`;
    }
  }
}

// ─── Crisis: NATURAL_DISASTER (cierra PHASE2.md #8, sept 2026) ──────────────
// Environment era el único de los 9 ministerios sembrados sin ningún
// CrisisDetector propio. Calidad ambiental baja (subinversión sostenida)
// intensifica el riesgo de un desastre natural — efecto inmediato (sin
// duración, mismo criterio que BLACKOUT_CRISIS/BANK_RUN) sobre
// infrastructureLevel de una región RURAL al azar (las más expuestas a
// inundaciones/sequías). Se recupera con AGRICULTURE_IRRIGATION_SYSTEM_
// CONSTRUCTION o el plan nacional de modernización — cierra un loop
// temático con esas LRD.

/**
 * Desastre natural: calidad ambiental (CON emisiones Y contaminación por
 * medio — nuevo final de la cadena, núcleo común de Ambiente — para que la
 * degradación real intensifique el riesgo, no solo la gestión ministerial)
 * por debajo del umbral intensifica el riesgo. Golpea infrastructureLevel
 * de una región RURAL elegida al azar (permanente, como BLACKOUT_CRISIS —
 * se repara con una LRD, no decae solo).
 */
export function detectNaturalDisaster(state: GameState, rng: () => number): EventState[] {
  const quality = calculateEnvironmentalQualityWithPollutionSources(state);
  if (quality >= BALANCE.NATURAL_DISASTER_QUALITY_THRESHOLD) return [];

  const ruralRegions = (state.regions ?? []).filter((r) => r.type === "RURAL");
  if (ruralRegions.length === 0) return [];

  if (rng() >= BALANCE.NATURAL_DISASTER_BASE_PROB) return [];

  const target = ruralRegions[Math.floor(rng() * ruralRegions.length)];
  target.infrastructureLevel = Math.max(0, target.infrastructureLevel - BALANCE.NATURAL_DISASTER_INFRA_PENALTY);

  return [{
    id: `natural-disaster-${target.id}-${state.currentYear}-${state.currentMonth}`,
    type: "NATURAL_DISASTER",
    severity: Math.round(100 - quality),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Desastre natural en ${target.name}: la degradación ambiental sostenida agravó una inundación/sequía que dañó infraestructura rural. La región requiere reconstrucción.`,
    effectsApplied: { regionId: target.id, infraPenalty: BALANCE.NATURAL_DISASTER_INFRA_PENALTY },
    resolvedAt: null,
  }];
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const ENVIRONMENT_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "NATURAL_DISASTER",
    notificationType: "crisis",
    notificationTitle: "Desastre natural",
    detect: (state, rng) => detectNaturalDisaster(state, rng),
  },
  {
    eventType: "WATER_CONTAMINATION_CRISIS",
    notificationType: "crisis",
    notificationTitle: "Contaminación del agua",
    detect: (state, rng) => detectWaterContaminationCrisis(state, rng),
    applyEffects: (state) => {
      applyWaterContaminationEffects(state);
      return [];
    },
  },
];
