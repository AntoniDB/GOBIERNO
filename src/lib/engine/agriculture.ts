// ─── Ministerio de Agricultura — núcleo común (F3.6, Fase 3) ───────────────────
// Sexto ministerio profundizado con el patrón de registros de la Fase 1.
// Las 4 piezas del núcleo común:
//
//  1. Catálogo propio — AgricultureSector (SMALLHOLDER/AGROINDUSTRY, único
//     ministerio con solo 2 sub-decisiones en el SPEC — de ahí 2 sectores en
//     vez de 3), sustituye el uso inerte de subsidioPequenoProductor/
//     infraestructuraRural. También resuelve el gap de SPEC §5 ("seguridad
//     alimentaria: función de Agricultura.eficiencia, IMPORTACIONES" — antes
//     `calculateFoodSecurity` solo leía eficiencia, nunca importaciones) vía
//     `trade.ts`, ya genérico (solo hizo falta una categoría nueva de
//     TradeGoodCategory: AGRICULTURAL_STAPLE).
//  2. Programas — SMALLHOLDER_SUPPORT_PROGRAM, AGRIBUSINESS_MODERNIZATION,
//     RURAL_INFRASTRUCTURE_PROGRAM.
//  3. Recursos cross-ministry — Agricultura CONSUME `industrial_output`
//     (producido por Economía desde F3.2, sin consumidor hasta ahora):
//     mecanización, proporcional al peso de AGROINDUSTRY.
//  4. Crisis — DROUGHT, CROP_BLIGHT.
//
// yield/landShare usan DRIFT desde el día 1 (lección del bugfix de F3.1/
// F3.2, ver EDUCATION_CATALOG_DRIFT_RATE en balance.ts) para que el bono de
// los programas no se borre en el mismo turno cuando PASO 8 recalcula el
// catálogo.
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import type {
  GameState,
  AgricultureSectorState,
  MinistryState,
  EventState,
} from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";
import type { CrisisDetector } from "./health-crises";

const SECTORS: AgricultureSectorState["sector"][] = ["SMALLHOLDER", "AGROINDUSTRY"];

function findAgricultureMinistry(state: GameState): MinistryState | undefined {
  return state.ministries.find((m) => m.key === "AGRICULTURE" || m.key === "agricultura");
}

function smallholderSubsidy(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.subsidioPequenoProductor;
  return typeof raw === "number" ? raw : 50; // 0 = agroindustria, 100 = pequeño productor
}

function ruralInfrastructure(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.infraestructuraRural;
  return typeof raw === "number" ? raw : 40; // 40 = valor de siembra por defecto
}

function findSector(state: GameState, sector: AgricultureSectorState["sector"]): AgricultureSectorState | undefined {
  return (state.agricultureSectors ?? []).find((s) => s.sector === sector);
}

/** Penalidad temporal activa sobre un sector, por sequía o plaga este mes. */
function activeCrisisPenalty(state: GameState, sector: AgricultureSectorState["sector"]): number {
  let penalty = 0;
  for (const ev of state.events) {
    if (ev.resolvedAt) continue;
    const fx = ev.effectsApplied as Record<string, unknown>;
    if (ev.type === "DROUGHT" && (fx.remainingMonths as number) > 0) {
      penalty += (fx.yieldPenalty as number) ?? 0;
    }
    if (ev.type === "CROP_BLIGHT" && fx.sector === sector && (fx.remainingMonths as number) > 0) {
      penalty += (fx.yieldPenalty as number) ?? 0;
    }
  }
  return penalty;
}

/**
 * Rendimiento objetivo de un sector (0-100): SMALLHOLDER crece con
 * subsidioPequenoProductor y se beneficia más de infraestructuraRural
 * (caminos para llegar al mercado); AGROINDUSTRY crece con apertura hacia
 * el agronegocio y depende menos de la infraestructura rural (logística
 * propia) — su modernización real llega vía el consumo de industrial_output
 * (ver calculateIndustrialOutputDemand), no de esta fórmula directamente.
 */
export function calculateSectorYield(
  state: GameState,
  sector: AgricultureSectorState["sector"],
  penalty = 0,
): number {
  const ministry = findAgricultureMinistry(state);
  const ministryImpact = getMinistryImpact(state, "agricultura");
  const subsidy = smallholderSubsidy(ministry);
  const infra = ruralInfrastructure(ministry);

  let raw: number;
  if (sector === "SMALLHOLDER") {
    raw =
      BALANCE.AGRICULTURE_YIELD_BASE +
      BALANCE.AGRICULTURE_YIELD_EFFICIENCY_FACTOR * ministryImpact * (subsidy / 100) +
      BALANCE.AGRICULTURE_RURAL_INFRA_FACTOR_SMALLHOLDER * infra;
  } else {
    raw =
      BALANCE.AGRICULTURE_YIELD_BASE +
      BALANCE.AGRICULTURE_YIELD_EFFICIENCY_FACTOR * ministryImpact * ((100 - subsidy) / 100) +
      BALANCE.AGRICULTURE_RURAL_INFRA_FACTOR_AGROINDUSTRY * infra;
  }

  return Math.max(0, Math.min(100, raw - penalty));
}

/**
 * Recalcula el catálogo completo de sectores agrícolas. yield/landShare
 * CONVERGEN (drift) hacia el objetivo de fórmula en vez de saltar de golpe
 * — ver AGRICULTURE_CATALOG_DRIFT_RATE en balance.ts.
 */
export function updateAgricultureSectors(state: GameState): AgricultureSectorState[] {
  const existing = new Map((state.agricultureSectors ?? []).map((s) => [s.sector, s]));
  const rate = BALANCE.AGRICULTURE_CATALOG_DRIFT_RATE;

  const targetYields = SECTORS.map((sector) => calculateSectorYield(state, sector, activeCrisisPenalty(state, sector)));
  const yields = SECTORS.map((sector, i) => {
    const prev = existing.get(sector)?.yield;
    return prev === undefined ? targetYields[i] : prev + (targetYields[i] - prev) * rate;
  });
  const totalYield = yields.reduce((a, b) => a + b, 0);

  return SECTORS.map((sector, i) => {
    const sectorYield = yields[i];
    const prevShare = existing.get(sector)?.landShare ?? BALANCE.AGRICULTURE_SECTOR_SHARE_BASELINE;
    const targetShare = totalYield > 0 ? (sectorYield / totalYield) * 100 : prevShare;
    const landShare = prevShare + (targetShare - prevShare) * BALANCE.AGRICULTURE_LAND_SHARE_DRIFT_RATE;

    return {
      id: existing.get(sector)?.id ?? `agriculture-sector-${sector}`,
      sector,
      yield: Math.round(sectorYield * 100) / 100,
      landShare: Math.round(landShare * 100) / 100,
    };
  });
}

/** Factor de rendimiento ponderado por landShare, análogo a calculateWeightedProductivityFactor (Economía). */
export function calculateWeightedYieldFactor(sectors: AgricultureSectorState[]): number {
  if (sectors.length === 0) return 0.5; // sin catalogo aun: neutral
  return sectors.reduce((acc, s) => acc + (s.landShare / 100) * (s.yield / 100), 0);
}

/** Cobertura de importación de alimentos básicos: volumen importado / demanda poblacional, con tope. */
export function calculateFoodImportCoverage(state: GameState): number {
  const good = (state.tradeGoods ?? []).find((g) => g.category === "AGRICULTURAL_STAPLE");
  if (!good) return 0;
  const flow = (state.tradeFlows ?? []).find((f) => f.tradeGoodId === good.id && f.direction === "IMPORT" && f.isActive);
  if (!flow) return 0;
  const demand = state.population * good.demandPerCapita;
  if (demand <= 0) return 0;
  return Math.max(0, Math.min(BALANCE.FOOD_SECURITY_IMPORT_COVERAGE_CAP, flow.monthlyVolume / demand));
}

/**
 * Seguridad alimentaria con desglose sectorial e importaciones: reemplaza
 * `calculateFoodSecurity` (indicators.ts, legacy — solo eficiencia
 * ministerial, nunca leyó importaciones pese a que SPEC §5 lo pedía).
 */
export function calculateFoodSecurityWithTrade(state: GameState, sectors?: AgricultureSectorState[]): number {
  const resolvedSectors = sectors ?? state.agricultureSectors ?? [];
  const weightedYield = calculateWeightedYieldFactor(resolvedSectors) * 100;
  const importCoverage = calculateFoodImportCoverage(state);

  const raw =
    BALANCE.FOOD_SECURITY_BASE +
    BALANCE.FOOD_SECURITY_YIELD_FACTOR * weightedYield +
    BALANCE.FOOD_SECURITY_IMPORT_FACTOR * importCoverage;

  return Math.max(0, Math.min(100, raw));
}

// ─── Recurso cross-ministry: consumo de industrial_output ──────────────────

/** Demanda de `industrial_output`: mecanización, proporcional al peso de AGROINDUSTRY (SMALLHOLDER depende mucho menos). */
export function calculateIndustrialOutputDemand(state: GameState): number {
  const ministry = findAgricultureMinistry(state);
  if (!ministry) return 0;
  const agroindustry = findSector(state, "AGROINDUSTRY");
  if (!agroindustry) return 0;
  return Math.max(0, agroindustry.landShare * BALANCE.AGRICULTURE_INDUSTRIAL_OUTPUT_DEMAND_FACTOR);
}

// ─── Programas: SMALLHOLDER_SUPPORT_PROGRAM, AGRIBUSINESS_MODERNIZATION, RURAL_INFRASTRUCTURE_PROGRAM ──

/** Apoyo al pequeño productor: sube yield de SMALLHOLDER hacia un máximo. */
export function applySmallholderSupportProgram(state: GameState): void {
  const sector = findSector(state, "SMALLHOLDER");
  if (!sector) return;
  sector.yield = Math.min(BALANCE.SMALLHOLDER_SUPPORT_YIELD_MAX, sector.yield + BALANCE.SMALLHOLDER_SUPPORT_YIELD_INCREASE);
}

/** Modernización del agronegocio: sube yield de AGROINDUSTRY hacia un máximo. */
export function applyAgribusinessModernizationProgram(state: GameState): void {
  const sector = findSector(state, "AGROINDUSTRY");
  if (!sector) return;
  sector.yield = Math.min(BALANCE.AGRIBUSINESS_MODERNIZATION_YIELD_MAX, sector.yield + BALANCE.AGRIBUSINESS_MODERNIZATION_YIELD_INCREASE);
}

/** Infraestructura rural acelerada: sube yield en los 2 sectores, en menor medida que los programas dirigidos. */
export function applyRuralInfrastructureProgram(state: GameState): void {
  for (const sector of state.agricultureSectors ?? []) {
    sector.yield = Math.min(BALANCE.RURAL_INFRASTRUCTURE_YIELD_MAX, sector.yield + BALANCE.RURAL_INFRASTRUCTURE_YIELD_INCREASE);
  }
}

// ─── Crisis: DROUGHT y CROP_BLIGHT ──────────────────────────────────────────

/**
 * Sequía: infraestructura de riego (infraestructuraRural) débil. Penaliza
 * yield de los 2 sectores temporalmente, mismo patrón remainingMonths que
 * TEACHER_STRIKE/CAPITAL_FLIGHT.
 */
export function detectDrought(state: GameState, rng: () => number): EventState[] {
  const ministry = findAgricultureMinistry(state);
  if (ruralInfrastructure(ministry) >= BALANCE.DROUGHT_RURAL_INFRA_THRESHOLD) return [];
  if (rng() >= BALANCE.DROUGHT_BASE_PROB) return [];

  return [{
    id: `drought-${state.currentYear}-${state.currentMonth}`,
    type: "DROUGHT",
    severity: Math.round(BALANCE.DROUGHT_RURAL_INFRA_THRESHOLD - ruralInfrastructure(ministry) + 40),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Sequía: la débil infraestructura de riego deja al sector agrícola sin capacidad de respuesta ante la falta de lluvias. Las cosechas caen en todo el país.`,
    effectsApplied: {
      yieldPenalty: BALANCE.DROUGHT_YIELD_PENALTY,
      durationMonths: BALANCE.DROUGHT_DURATION_MONTHS,
      remainingMonths: BALANCE.DROUGHT_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Decrementa la duración de sequías activas; resuelve al llegar a 0. */
export function applyDroughtEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "DROUGHT" && !e.resolvedAt);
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
 * Plaga agrícola: el sector con peor yield sostenido (subinversión crónica)
 * sufre un brote. Penaliza solo ese sector, mismo patrón que TEACHER_STRIKE
 * (afecta al peor, no un umbral fijo compartido).
 */
export function detectCropBlight(state: GameState, rng: () => number): EventState[] {
  const worst = [...(state.agricultureSectors ?? [])].sort((a, b) => a.yield - b.yield)[0];
  if (!worst || worst.yield >= BALANCE.CROP_BLIGHT_YIELD_THRESHOLD) return [];
  if (rng() >= BALANCE.CROP_BLIGHT_BASE_PROB) return [];

  return [{
    id: `crop-blight-${state.currentYear}-${state.currentMonth}`,
    type: "CROP_BLIGHT",
    severity: Math.round(100 - worst.yield),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Plaga agrícola: el sector ${worst.sector.toLowerCase()}, ya debilitado por la subinversión sostenida, sufre un brote de plaga que arrasa buena parte de la cosecha.`,
    effectsApplied: {
      sector: worst.sector,
      yieldPenalty: BALANCE.CROP_BLIGHT_YIELD_PENALTY,
      durationMonths: BALANCE.CROP_BLIGHT_DURATION_MONTHS,
      remainingMonths: BALANCE.CROP_BLIGHT_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Decrementa la duración de plagas activas; resuelve al llegar a 0. */
export function applyCropBlightEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "CROP_BLIGHT" && !e.resolvedAt);
  for (const ev of active) {
    const fx = ev.effectsApplied as Record<string, unknown>;
    const remaining = (fx.remainingMonths as number) ?? 0;
    fx.remainingMonths = remaining - 1;
    if ((fx.remainingMonths as number) <= 0) {
      ev.resolvedAt = `${state.currentYear}-${state.currentMonth}`;
    }
  }
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const AGRICULTURE_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "DROUGHT",
    notificationType: "crisis",
    notificationTitle: "Sequía",
    detect: (state, rng) => detectDrought(state, rng),
    applyEffects: (state) => {
      applyDroughtEffects(state);
      return [];
    },
  },
  {
    eventType: "CROP_BLIGHT",
    notificationType: "crisis",
    notificationTitle: "Plaga agrícola",
    detect: (state, rng) => detectCropBlight(state, rng),
    applyEffects: (state) => {
      applyCropBlightEffects(state);
      return [];
    },
  },
];
