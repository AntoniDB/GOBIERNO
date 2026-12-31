// ─── Balance de recursos entre ministerios ────────────────────────────────────
// Sistema de dependencias cruzadas: los ministerios pueden declarar recursos
// que producen (output) y recursos que consumen (input).
//
// Cada mes el motor:
//  1. Calcula produccion total por tipo de recurso (suma de outputs)
//  2. Calcula consumo total por tipo de recurso (suma de inputs)
//  3. Actualiza el stock: stock[t] += prod[t] - cons[t], con floor 0
//  4. Aplica decaimiento de excedente (1-2% mensual solo al excedente)
//  5. Ajusta eficiencia de ministerios con deficit: eff *= min(1, stock/consumo)
//  6. Bonus por excedente: curva decreciente 1 - exp(-excedente/X)
//
// Reglas:
//  - Floor 0: el stock nunca es negativo. Deficit → penalizacion de eficiencia.
//  - Sin cap maximo: puede acumular libremente.
//  - Bonus por excedente decreciente: pasar de suficiente a abundante da bonus,
//    pero acumular indefinidamente no da ventaja desproporcionada.
//  - Decaimiento solo al excedente sobre la demanda corriente.

import type { GameState, MinistryState, ResourceStockState } from "./types";
import { BALANCE } from "../balance";
import { calculateMedicalProduction, calculateMedicalDemand } from "./medical-professionals";
import { calculateTeacherProduction, calculateTeacherDemand, calculateEngineerProduction } from "./education";
import { calculateIndustrialOutputProduction } from "./economic-sectors";
import { calculatePrisonCapacityProduction } from "./security";
import { calculateSoldierProduction, calculateSoldierDemand, calculateInfrastructureCapacityProduction } from "./defense";
import { calculatePrisonCapacityDemand } from "./justice-caseload";
import { calculateIndustrialOutputDemand } from "./agriculture";
import { calculateEngineersDemand } from "./social-development";
import { calculateInfrastructureCapacityDemand } from "./infrastructure";
import { calculateEngineerProductionFromScienceTech, calculateLabEquipmentDemand } from "./science-tech";
import { calculateVocationalTrainerDemand } from "./labor";

export interface ResourceType {
  key: string;
  label: string;
  /** Calibracion: X en 1 - exp(-excedente / X). Mas alto = bonus mas lento. */
  bonusX: number;
}

export const RESOURCE_TYPES: ResourceType[] = [
  { key: "medical_professionals", label: "Profesionales medicos", bonusX: 20 },
  { key: "engineers", label: "Ingenieros", bonusX: 25 },
  { key: "teachers", label: "Docentes", bonusX: 30 },
  { key: "soldiers", label: "Soldados", bonusX: 50 },
  { key: "infrastructure_capacity", label: "Capacidad de infraestructura", bonusX: 100 },
  { key: "industrial_output", label: "Produccion industrial", bonusX: 80 },
  { key: "prison_capacity", label: "Capacidad carcelaria", bonusX: 40 },
];

/**
 * Perfil de produccion/consumo de un recurso por un ministerio.
 * El motor central (calculateResourceFlows) itera sobre este registro sin
 * conocer detalles especificos de cada par ministerio→recurso. Reutilizable
 * para futuras dependencias (Defensa-3, Economia-3, etc.) sin tocar el motor.
 *
 *  - productionMode="fixed": usa el valor declarado en producedResources del
 *    ministerio (seed o ajustes del jugador). Util para outputs constantes.
 *  - productionMode="computed": llama a computeProduction(ministry, state) que
 *    calcula el output dinamicamente en runtime. Util para fórmulas que
 *    dependen de population, budget u otros datos variables.
 *  - consumptionMode: analogo para inputs.
 */
export interface ResourceProfile {
  key: string;
  productionMode: "fixed" | "computed";
  consumptionMode: "fixed" | "computed";
  computeProduction?: (ministry: MinistryState, state: GameState) => number;
  computeConsumption?: (ministry: MinistryState, state: GameState) => number;
}

/**
 * Registro tipado de perfiles de recursos por ministerio.
 * Cada entrada declara los perfiles que el ministerio produce/consume.
 * El motor los itera sin conocer detalles especificos — añadir dependencias
 * nuevas es añadir entradas aqui, no reescribir calculateResourceFlows.
 */
export const MINISTRY_RESOURCE_PROFILES: Record<string, ResourceProfile[]> = {
  ECONOMY: [
    {
      // F3.2: sin consumidor todavia — se acumula a la espera de
      // Defensa-3/Infraestructura, igual que engineers antes de Economia.
      key: "industrial_output",
      productionMode: "computed",
      computeProduction: (_min, state) => calculateIndustrialOutputProduction(state),
      consumptionMode: "fixed",
    },
  ],
  SECURITY: [
    {
      // F3.3: sin consumidor todavia — se acumula a la espera de Justicia
      // (F3.5), igual que industrial_output antes de Infraestructura.
      key: "prison_capacity",
      productionMode: "computed",
      computeProduction: (_min, state) => calculatePrisonCapacityProduction(state),
      consumptionMode: "fixed",
    },
  ],
  DEFENSE: [
    {
      // F3.4: auto-loop — Defensa produce Y consume soldiers (conscripcion
      // de tropasActivas vs sostenimiento de esas mismas tropas), igual
      // patron que Educacion con teachers. Resuelve el TODO historico.
      key: "soldiers",
      productionMode: "computed",
      computeProduction: (_min, state) => calculateSoldierProduction(state),
      consumptionMode: "computed",
      computeConsumption: (_min, state) => calculateSoldierDemand(state),
    },
    {
      // F3.4: sin consumidor todavia — se acumula a la espera de
      // Infraestructura (Fase 5). Resuelve el TODO historico.
      key: "infrastructure_capacity",
      productionMode: "computed",
      computeProduction: (_min, state) => calculateInfrastructureCapacityProduction(state),
      consumptionMode: "fixed",
    },
  ],
  JUSTICE: [
    {
      // F3.5: consume prison_capacity (producido por Seguridad desde F3.3,
      // sin consumidor hasta ahora) — resuelve el TODO explicito dejado en
      // esa sesion. Justicia no produce ningun recurso nuevo todavia.
      key: "prison_capacity",
      productionMode: "fixed",
      consumptionMode: "computed",
      computeConsumption: (_min, state) => calculatePrisonCapacityDemand(state),
    },
  ],
  AGRICULTURE: [
    {
      // F3.6: consume industrial_output (producido por Economia desde F3.2,
      // sin consumidor hasta ahora) — mecanizacion, proporcional al peso de
      // AGROINDUSTRY. Agricultura no produce ningun recurso nuevo todavia.
      key: "industrial_output",
      productionMode: "fixed",
      consumptionMode: "computed",
      computeConsumption: (_min, state) => calculateIndustrialOutputDemand(state),
    },
  ],
  SOCIAL_DEVELOPMENT: [
    {
      // F3.7: consume engineers (producido por Educacion desde F3.1, sin
      // consumidor hasta ahora) — infraestructura social (centros
      // comunitarios, guarderias, centros de dia), proporcional a la
      // cobertura total. Desarrollo Social no produce recursos nuevos.
      key: "engineers",
      productionMode: "fixed",
      consumptionMode: "computed",
      computeConsumption: (_min, state) => calculateEngineersDemand(state),
    },
  ],
  INFRASTRUCTURE: [
    {
      // F5.1: consume infrastructure_capacity (producido por Defensa desde
      // F3.4, sin consumidor hasta ahora) — cierra ese TODO explicito.
      // Infraestructura no produce ningun recurso nuevo todavia.
      key: "infrastructure_capacity",
      productionMode: "fixed",
      consumptionMode: "computed",
      computeConsumption: (_min, state) => calculateInfrastructureCapacityDemand(state),
    },
  ],
  ENVIRONMENT: [
    {
      // Nucleo comun (profundizacion de F5.3): consume infrastructure_
      // capacity (producido por Defensa desde F3.4, ya con 1 consumidor —
      // Infraestructura, F5.1 — este es el SEGUNDO) para proyectos de
      // energia limpia, proporcional a inversionEnergiasLimpias. Ambiente
      // no produce ningun recurso nuevo.
      key: "infrastructure_capacity",
      productionMode: "fixed",
      consumptionMode: "computed",
      computeConsumption: (_min, state) => calculateCleanEnergyInfraDemand(state),
    },
  ],
  SCIENCE_TECH: [
    {
      // F5.3: segundo productor de engineers (junto a Educacion, F3.1) —
      // el motor ya suma produccion del mismo tipo de recurso across
      // ministerios (ver calculateResourceFlows abajo).
      key: "engineers",
      productionMode: "computed",
      computeProduction: (_min, state) => calculateEngineerProductionFromScienceTech(state),
      consumptionMode: "fixed",
    },
    {
      // Nucleo comun (profundizacion de F5.3): consume industrial_output
      // (producido por Economia desde F3.2, ya con 1 consumidor —
      // Agricultura, F3.6 — este es el SEGUNDO) como equipo de laboratorio
      // para investigacion APPLIED. Reutiliza el recurso existente en vez
      // de crear uno nuevo.
      key: "industrial_output",
      productionMode: "fixed",
      consumptionMode: "computed",
      computeConsumption: (_min, state) => calculateLabEquipmentDemand(state),
    },
  ],
  EDUCATION: [
    {
      key: "medical_professionals",
      productionMode: "computed",
      // output = (budget/100) × (efficiency/100) × population × FACTOR_CONVERSION
      computeProduction: (_min, state) => calculateMedicalProduction(state),
      consumptionMode: "fixed",
    },
    {
      // F3.1: auto-loop — Educacion produce Y consume teachers (primaria/
      // secundaria necesitan la planta docente que forma el propio nivel
      // superior). Desinvertir en superior degrada la calidad de los otros
      // niveles via escasez, sin tocar `efficiency` de gestion.
      key: "teachers",
      productionMode: "computed",
      computeProduction: (_min, state) => calculateTeacherProduction(state),
      consumptionMode: "computed",
      computeConsumption: (_min, state) => calculateTeacherDemand(state),
    },
    {
      // F3.1: sin consumidor todavia — se acumula a la espera de
      // Economia-3/Infraestructura, igual que medical_professionals
      // esperaba a que existiera Salud.
      key: "engineers",
      productionMode: "computed",
      computeProduction: (_min, state) => calculateEngineerProduction(state),
      consumptionMode: "fixed",
    },
  ],
  HEALTH: [
    {
      key: "medical_professionals",
      productionMode: "fixed",
      consumptionMode: "computed",
      // demanda = Σ regional beds × MEDICS_PER_BED
      computeConsumption: (_min, state) => calculateMedicalDemand(state),
    },
  ],
  LABOR: [
    {
      // Nucleo comun (profundizacion de F5.3): consume teachers (producido
      // por Educacion desde F3.1, ya con 1 consumidor — Desarrollo Social,
      // F3.7 — este es el SEGUNDO) como instructores de capacitacion
      // vocacional. Trabajo no produce ningun recurso nuevo.
      key: "teachers",
      productionMode: "fixed",
      consumptionMode: "computed",
      computeConsumption: (_min, state) => calculateVocationalTrainerDemand(state),
    },
  ],
};

function getBonusX(resourceType: string): number {
  const rt = RESOURCE_TYPES.find((r) => r.key === resourceType);
  return rt?.bonusX ?? 50;
}

/**
 * Calcula la eficiencia ajustada de un ministerio segun el balance
 * de recursos que consume.
 *
 * @param ministry - Ministerio a evaluar
 * @param stocks - Stocks actuales de recursos
 * @returns Factor de eficiencia [0, 1.5] — 1.0 = eficiencia nominal
 */
export function calculateResourceEfficiency(
  ministry: MinistryState,
  stocks: ResourceStockState[]
): number {
  const consumed = ministry.consumedResources ?? {};
  const consumedEntries = Object.entries(consumed);

  if (consumedEntries.length === 0) return 1.0;

  let efficiencyFactor = 1.0;

  for (const [resourceType, demanded] of consumedEntries) {
    const stock = stocks.find((s) => s.resourceType === resourceType);
    const available = stock?.quantity ?? 0;

    if (demanded <= 0) continue;

    // Si hay deficit: penalizacion proporcional
    if (available < demanded) {
      const deficitFactor = available / demanded;
      efficiencyFactor *= deficitFactor;
    }
    // Si hay excedente: bonus decreciente
    else {
      const surplus = available - demanded;
      const bonus = 1 - Math.exp(-surplus / getBonusX(resourceType));
      efficiencyFactor *= (1 + bonus * BALANCE.RESOURCE_SURPLUS_BONUS_CAP);
    }
  }

  return Math.max(BALANCE.RESOURCE_EFFICIENCY_FLOOR, Math.min(1.5, efficiencyFactor));
}

/**
 * Calcula produccion y consumo nacional de cada tipo de recurso
 * a partir de los perfiles declarados por cada ministerio.
 *
 * Para cada ministerio, recorre sus perfiles en MINISTRY_RESOURCE_PROFILES:
 *  - si productionMode="computed", usa computeProduction(ministry, state)
 *  - si productionMode="fixed", usa el valor de producedResources del ministerio
 *    escalado por su efficiency / 100 (legacy: outputs fijos del seed escalan
 *    por la eficiencia de gestion).
 *
 * Analogamente para consumption. Un ministerio puede declarar solo production,
 * solo consumption, o ambas (en cuyo caso produce el neto para él o los dos
 * se acumulan por separado).
 */
export function calculateResourceFlows(
  ministries: MinistryState[],
  state?: GameState,
): { production: Record<string, number>; consumption: Record<string, number> } {
  const production: Record<string, number> = {};
  const consumption: Record<string, number> = {};

  for (const ministry of ministries) {
    const profiles = MINISTRY_RESOURCE_PROFILES[ministry.key] ?? [];

    // Si hay perfiles declarados, usarlos como fuente de verdad
    if (profiles.length > 0) {
      for (const profile of profiles) {
        // Produccion
        let prodAmount = 0;
        if (profile.productionMode === "computed" && profile.computeProduction && state) {
          prodAmount = profile.computeProduction(ministry, state);
        } else if (profile.productionMode === "fixed") {
          prodAmount = ((ministry.producedResources ?? {})[profile.key] ?? 0) * (ministry.efficiency / 100);
        }
        if (prodAmount !== 0) {
          production[profile.key] = (production[profile.key] ?? 0) + prodAmount;
        }

        // Consumo
        let consAmount = 0;
        if (profile.consumptionMode === "computed" && profile.computeConsumption && state) {
          consAmount = profile.computeConsumption(ministry, state);
        } else if (profile.consumptionMode === "fixed") {
          consAmount = (ministry.consumedResources ?? {})[profile.key] ?? 0;
        }
        if (consAmount !== 0) {
          consumption[profile.key] = (consumption[profile.key] ?? 0) + consAmount;
        }
      }
      continue;
    }

    // Fallback: ministerio sin perfil declarado — usar producedResources/
    // consumedResources del seed (legacy, antes de MINISTRY_RESOURCE_PROFILES).
    for (const [resourceType, amount] of Object.entries(ministry.producedResources ?? {})) {
      const effectiveAmount = amount * (ministry.efficiency / 100);
      production[resourceType] = (production[resourceType] ?? 0) + effectiveAmount;
    }
    for (const [resourceType, amount] of Object.entries(ministry.consumedResources ?? {})) {
      consumption[resourceType] = (consumption[resourceType] ?? 0) + amount;
    }
  }

  return { production, consumption };
}

/**
 * Aplica decaimiento al excedente de cada tipo de recurso.
 * Solo se degrada la cantidad que excede la demanda corriente.
 *
 * @param stocks - Stocks actuales
 * @param consumption - Consumo nacional por tipo
 * @returns Nuevos stocks con decaimiento aplicado
 */
export function applyResourceDecay(
  stocks: ResourceStockState[],
  consumption: Record<string, number>
): ResourceStockState[] {
  return stocks.map((stock) => {
    const demanded = consumption[stock.resourceType] ?? 0;
    const surplus = Math.max(0, stock.quantity - demanded);

    if (surplus <= 0) return { ...stock };

    const decay = surplus * BALANCE.RESOURCE_DECAY_RATE;
    return {
      ...stock,
      quantity: Math.max(0, stock.quantity - decay),
    };
  });
}

/**
 * Actualiza los stocks de recursos con la produccion y consumo del mes.
 * Asegura floor 0 (stock nunca negativo).
 *
 * @param stocks - Stocks actuales
 * @param production - Produccion nacional por tipo
 * @param consumption - Consumo nacional por tipo
 * @returns Nuevos stocks actualizados
 */
export function updateResourceStocks(
  stocks: ResourceStockState[],
  production: Record<string, number>,
  consumption: Record<string, number>
): ResourceStockState[] {
  const allTypes = new Set([
    ...Object.keys(stocks.reduce((acc, s) => ({ ...acc, [s.resourceType]: true }), {} as Record<string, boolean>)),
    ...Object.keys(production),
    ...Object.keys(consumption),
  ]);

  const result: ResourceStockState[] = [];

  for (const resourceType of allTypes) {
    const existing = stocks.find((s) => s.resourceType === resourceType);
    const prod = production[resourceType] ?? 0;
    const cons = consumption[resourceType] ?? 0;
    const currentQty = existing?.quantity ?? 0;

    const newQty = Math.max(0, currentQty + prod - cons);

    result.push({
      id: existing?.id ?? `rs-${resourceType}`,
      resourceType,
      quantity: Math.round(newQty * 100) / 100,
    });
  }

  return result;
}

/**
 * Orquestador mensual: calcula flujos, actualiza stocks, aplica decaimiento,
 * y ajusta eficiencias de cada ministerio segun balance de recursos.
 *
 * @param state - Estado completo del juego (mutado in-place)
 */
export function processResourceBalance(state: GameState): void {
  // 1. Calcular produccion y consumo nacional (usando perfiles dinamicos)
  const { production, consumption } = calculateResourceFlows(state.ministries, state);

  // 2. Actualizar stocks con produccion y consumo
  state.resourceStocks = updateResourceStocks(
    state.resourceStocks ?? [],
    production,
    consumption
  );

  // 3. Aplicar decaimiento de excedente
  state.resourceStocks = applyResourceDecay(state.resourceStocks, consumption);

  // 4. Ajustar eficiencia de cada ministerio segun recursos disponibles
  for (const ministry of state.ministries) {
    const resourceEff = calculateResourceEfficiency(ministry, state.resourceStocks);
    ministry.efficiency = Math.round(ministry.efficiency * resourceEff * 100) / 100;
  }
}
