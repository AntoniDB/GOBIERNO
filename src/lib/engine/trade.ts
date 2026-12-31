// ─── Sistema de comercio exterior generico (Salud-3B-i) ───────────────────────
// Catalogo de bienes comerciables y flujos de importacion/exportacion.
// Generico: los perfiles de cada ministerio declaran que bienes importan/exportan.
//
// IMPORT, cada mes el motor:
//  1. Calcula demanda por bien (poblacion * demandPerCapita)
//  2. Aplica sub-decision del jugador via targetVolume
//  3. Aplica restriccion por tesoreria (curva continua)
//  4. Aplica sanctionsMultiplier (reduce volumen, mantiene costo total)
//  5. Calcula costo total de importaciones y descuenta del tesoro
//  6. Calcula balanza comercial para MonthSnapshot
//
// sanctionsMultiplier en IMPORT: efecto dual intencional (ver tablas calibracion aprobadas)
//   effective_unit_cost = baseCost * sanctionsMultiplier
//   import_volume = target_volume * treasury_factor / sanctionsMultiplier
//   total_cost = import_volume * effective_unit_cost
//             = target_volume * treasury_factor * baseCost
//   → se cancela en costo total, pero reduce volumen recibido
//
// EXPORT (F4.3, Fase 4 — Economía): sin sub-decision de jugador, automatico.
// Volumen = excedente de industrial_output no consumido por Agricultura
// (calculateExportableIndustrialSurplus, economic-sectors.ts). Aqui
// sanctionsMultiplier SI reduce el ingreso total (menos compradores
// externos, no solo mas caro) — efecto asimetrico respecto a IMPORT,
// documentado en processTradeFlows.

import type {
  GameState,
  TradeGoodState,
  TradeFlowState,
  TradeGoodCategory,
} from "./types";
import { BALANCE } from "../balance";
import { exchangeRateOf } from "./foreign-trade";
import { TRADE_GOOD_CATALOG, type TradeGoodSeed } from "../seed-catalogs";
import { calculateExportableIndustrialSurplus } from "./economic-sectors";

const DEFAULT_GOOD_ID_PREFIX: Record<TradeGoodCategory, string> = {
  MEDICAMENTS_GENERIC: "tgood-gen",
  MEDICAMENTS_BRAND: "tgood-brand",
  AGRICULTURAL_STAPLE: "tgood-staple",
  INDUSTRIAL_MANUFACTURED: "tgood-manuf",
};

/**
 * Crea bienes por defecto para una partida nueva (desde TRADE_GOOD_CATALOG).
 */
export function createDefaultTradeGoods(
  idx: number,
  gameId: string,
): TradeGoodState[] {
  return TRADE_GOOD_CATALOG.map((good) => ({
    id: `${DEFAULT_GOOD_ID_PREFIX[good.category]}-${idx}`,
    gameId,
    key: good.key,
    category: good.category,
    name: good.name,
    description: good.description,
    baseCostPerUnit: good.baseCostPerUnit,
    unitDescription: good.unitDescription,
    demandPerCapita: good.demandPerCapita,
  }));
}

/**
 * Parámetros del flujo de importación inicial de un bien: cubre
 * `defaultFlowShare` de la demanda de la población dada, a costo base.
 */
export function defaultTradeFlowParams(
  population: number,
  good: Pick<TradeGoodSeed, "demandPerCapita" | "defaultFlowShare" | "baseCostPerUnit">,
): { volume: number; unitCost: number; monthlyCost: number } {
  const demand = calculateDemand(population, good.demandPerCapita);
  const volume = Math.ceil(demand * good.defaultFlowShare);
  return {
    volume,
    unitCost: good.baseCostPerUnit,
    monthlyCost: volume * good.baseCostPerUnit,
  };
}

/**
 * Calcula la demanda total de un bien en unidades/mes.
 *   demanda = poblacion * demandPerCapita
 */
export function calculateDemand(
  population: number,
  demandPerCapita: number,
): number {
  return Math.ceil(population * demandPerCapita);
}

/**
 * Factor de importacion por tesoreria (curva continua).
 *   factor = clamp(treasury / CRITICAL_THRESHOLD, MIN_FACTOR, 1.0)
 */
export function treasuryImportFactor(treasury: number): number {
  const raw = treasury / BALANCE.TRADE_TREASURY_CRITICAL_THRESHOLD;
  return Math.max(
    BALANCE.TRADE_IMPORT_MIN_FACTOR,
    Math.min(1.0, raw),
  );
}

/**
 * Aplica sanctionsMultiplier: reduce volumen, no cambia costo total.
 *   effective_cost = baseCost * multiplier
 *   volume_after_sanctions = volume / multiplier
 *   total_cost = volume_after_sanctions * effective_cost = volume * baseCost
 */
export function applySanctions(
  volume: number,
  baseCost: number,
  sanctionsMultiplier: number,
): { volume: number; unitCost: number } {
  const effectiveUnitCost = baseCost * sanctionsMultiplier;
  const adjustedVolume = volume / sanctionsMultiplier;
  return {
    volume: adjustedVolume,
    unitCost: effectiveUnitCost,
  };
}

/**
 * Orquesta el calculo de todos los flujos comerciales del mes.
 * Modifica state directamente:
 *  - Actualiza state.tradeFlows con los nuevos valores
 *  - Descuenta el costo total de importaciones del tesoro
 * Devuelve stats para el snapshot: totalImports, totalExports, tradeBalance
 */
export function processTradeFlows(state: GameState): {
  totalImports: number;
  totalExports: number;
  tradeBalance: number;
} {
  const treasury = state.treasury;
  const sanctionsMultiplier = state.sanctionsMultiplier ?? BALANCE.TRADE_SANCTIONS_MULTIPLIER;
  // Los medicamentos se pagan en moneda extranjera: la depreciación los encarece (tipo de cambio 100 = sin efecto)
  const fxFactor = exchangeRateOf(state) / BALANCE.FX_BASE;

  let totalImports = 0;
  let totalExports = 0; // excedente industrial exportado; las exportaciones agregadas las calcula foreign-trade.ts (paso 5d)

  // Determinar target volumes desde la sub-decision de TradeFlow
  // (valores persistidos en los flujos existentes)
  const medicamentosPop = state.population;

  // F4.3: excedente exportable de industrial_output, calculado una vez para
  // el/los flujo(s) EXPORT del turno — ver calculateExportableIndustrialSurplus
  // (economic-sectors.ts). remainingExportSurplus se reparte entre flujos
  // EXPORT activos (hoy solo hay uno) para no exportar el mismo excedente
  // dos veces; exportedVolume acumula lo REALMENTE vendido (ya reducido por
  // sanciones) para descontarlo del stock real después del loop.
  let remainingExportSurplus = calculateExportableIndustrialSurplus(state);
  let exportedVolume = 0;

  for (const flow of state.tradeFlows ?? []) {
    if (!flow.isActive) continue;

    const good = state.tradeGoods.find((g) => g.id === flow.tradeGoodId);
    if (!good) continue;

    if (flow.direction === "EXPORT") {
      // F4.3 (Fase 4, Economía): a diferencia de IMPORT (las sanciones
      // mantienen el costo total y solo reducen el volumen recibido por
      // el mismo gasto), aquí las sanciones SÍ reducen el ingreso total —
      // un régimen sancionado encuentra menos compradores externos
      // dispuestos a pagar el precio de lista, no solo paga más caro. Lo
      // no vendido por falta de compradores se queda en el stock, no se
      // pierde (a diferencia de lo efectivamente vendido, que sí se
      // descuenta del stock más abajo).
      const volume = remainingExportSurplus / sanctionsMultiplier;
      const unitCost = good.baseCostPerUnit;
      const monthlyRevenue = volume * unitCost;

      flow.monthlyVolume = volume;
      flow.unitCost = unitCost;
      flow.monthlyCost = monthlyRevenue;

      totalExports += monthlyRevenue;
      exportedVolume += volume;
      remainingExportSurplus = 0;
      continue;
    }

    if (flow.direction !== "IMPORT") continue;

    const demand = calculateDemand(medicamentosPop, good.demandPerCapita);
    const targetVolume = flow.targetVolume > 0 ? flow.targetVolume : demand;

    const treasuryFactor = treasuryImportFactor(treasury);
    const volumeAfterTreasury = targetVolume * treasuryFactor;
    const { volume, unitCost } = applySanctions(
      volumeAfterTreasury,
      good.baseCostPerUnit * fxFactor,
      sanctionsMultiplier,
    );
    const monthlyCost = volume * unitCost;

    flow.monthlyVolume = volume;
    flow.unitCost = unitCost;
    flow.monthlyCost = monthlyCost;

    totalImports += monthlyCost;
  }

  // F4.3: lo REALMENTE vendido (exportedVolume, ya reducido por sanciones) sale del stock de
  // industrial_output — si no se descontara, el mismo stock seguiría generando ingreso indefinidamente.
  if (exportedVolume > 0) {
    const stock = (state.resourceStocks ?? []).find((s) => s.resourceType === "industrial_output");
    if (stock) stock.quantity = Math.max(0, stock.quantity - exportedVolume);
  }

  // Importaciones restan y la venta del excedente industrial suma. Sin piso en 0: si no alcanza, el faltante
  // se financia con deuda al cerrar el mes (settlePublicDebt); un piso borraría el déficit sin costo.
  // Las exportaciones agregadas (productividad, tipo de cambio, aranceles) las suma foreign-trade.ts aparte: aquí
  // solo entra el excedente del stock de industrial_output (parques industriales), que parte en 0 y no altera el equilibrio.
  state.treasury -= totalImports - totalExports;

  const tradeBalance = totalExports - totalImports;

  return { totalImports, totalExports, tradeBalance };
}

/**
 * Calcula cobertura de importacion agregada (para UI y deteccion de escasez).
 *   coverage = total_volume_imported / total_demand_target
 *   Si coverage < TRADE_SHORTAGE_COVERAGE_THRESHOLD → escasez activa
 */
export function calculateImportCoverage(state: GameState): number {
  let totalVolume = 0;
  let totalTarget = 0;

  for (const flow of state.tradeFlows ?? []) {
    if (!flow.isActive || flow.direction !== "IMPORT") continue;
    totalVolume += flow.monthlyVolume;
    totalTarget += flow.targetVolume;
  }

  if (totalTarget <= 0) return 1.0;
  return Math.min(1.0, totalVolume / totalTarget);
}

/**
 * Determina si hay escasez de medicamentos activa segun el umbral definido.
 */
export function isMedicationShortage(state: GameState): boolean {
  const coverage = calculateImportCoverage(state);
  return coverage < BALANCE.TRADE_SHORTAGE_COVERAGE_THRESHOLD;
}
