// ─── Funciones puras de economía ─────────────────────────────────────────────
// Cálculo de ingresos fiscales, gastos, tesorería, inflación y PIB.

import type { GameState } from "./types";
import { BALANCE } from "../balance";

/**
 * Ingresos fiscales = poblaciónActiva * ingresoPerCápita * tasaImpositiva.
 * - poblaciónActiva = 60% de population
 * - ingresoPerCápita = BALANCE.BASE_MONTHLY_INCOME_PER_CAPITA
 * - tasaImpositiva = BALANCE.TAX_RATE_BASE + suma de modificadores de leyes activas
 */
export function calculateIncome(state: GameState): number {
  const activePopulation = state.population * 0.6;
  const incomePerCapita = BALANCE.BASE_MONTHLY_INCOME_PER_CAPITA;

  // Tasa impositiva base + modificadores de leyes activas
  let taxRate = BALANCE.TAX_RATE_BASE;
  for (const law of state.activeLaws) {
    const effects = law.effectsJson as Record<string, unknown>;
    const modifier = effects["taxRateModifier"];
    if (typeof modifier === "number") {
      taxRate += modifier;
    }
    const taxRev = effects["taxRevenue"];
    if (typeof taxRev === "number") {
      taxRate += taxRev / 100; // taxRevenue viene en %, convertir a decimal
    }
  }

  return activePopulation * incomePerCapita * taxRate;
}

/**
 * Gastos = presupuestos ministeriales (% del ingreso) + salarios officials
 *          + presupuestos de organismos + costo de leyes activas.
 */
export function calculateExpenses(state: GameState): number {
  const income = calculateIncome(state);

  // Presupuestos ministeriales: cada ministerio recibe budgetPercent % del ingreso
  let ministryExpenses = 0;
  for (const ministry of state.ministries) {
    ministryExpenses += (ministry.budgetPercent / 100) * income;
  }

  // Salarios de officials (cada official activo cobra salario base)
  const activeOfficialCount = state.officials.filter((o) => o.status === "ACTIVE").length;
  const officialSalaries = activeOfficialCount * BALANCE.BASE_SALARY_PER_MINISTER;

  // Presupuestos de organismos
  let organismExpenses = 0;
  for (const org of state.organisms) {
    organismExpenses += org.monthlyBudget;
  }

  // Costo de leyes activas que tengan un costo definido en effectsJson
  let lawCosts = 0;
  for (const law of state.activeLaws) {
    const effects = law.effectsJson as Record<string, unknown>;
    const cost = effects["monthlyCost"] ?? effects["cost"];
    if (typeof cost === "number") {
      lawCosts += cost;
    }
  }

  const total = ministryExpenses + officialSalaries + organismExpenses + lawCosts;

  return total;
}

/**
 * Tesorería del mes = tesorería anterior + ingresos - gastos.
 */
export function calculateTreasury(
  prevTreasury: number,
  income: number,
  expenses: number
): number {
  return prevTreasury + income - expenses;
}

/**
 * Inflación = inflación base + (déficit como % del ingreso) * factor de déficit.
 * Si no hay ingreso pero sí déficit, se asume 100% de déficit.
 */
export function calculateInflation(
  state: GameState,
  expenses: number,
  income: number
): number {
  const deficit = Math.max(0, expenses - income);
  const deficitPercent =
    income > 0 ? (deficit / income) * 100 : deficit > 0 ? 100 : 0;

  return (
    BALANCE.BASE_INFLATION +
    deficitPercent * BALANCE.INFLATION_DEFICIT_FACTOR
  );
}

/**
 * PIB = population * ingresoPerCapitaMensual * 12 * (eficienciaEconomia/100).
 * La eficiencia de Economia representa la calidad pura de gestion del ministerio
 * (0-100%), sin ponderar por presupuesto. El PIB depende de la economia general,
 * no solo de cuanto invierte el ministerio.
 */
export function calculateGDP(state: GameState): number {
  const baseGDP =
    state.population * BALANCE.BASE_MONTHLY_INCOME_PER_CAPITA * 12;

  // Buscar eficiencia del ministerio de Economia (gestion pura, 0-100%)
  const economyMinistry = state.ministries.find(
    (m) => m.key === "economia" || m.key === "ECONOMY"
  );
  const efficiency = economyMinistry?.efficiency ?? 50;

  let gdp = baseGDP * (efficiency / 100);

  // Aplicar modificadores de leyes activas
  for (const law of state.activeLaws) {
    const effects = law.effectsJson as Record<string, unknown>;
    const gdpMod = effects["gdp"];
    if (typeof gdpMod === "number") {
      gdp += gdp * (gdpMod / 100);
    }
  }

  return Math.max(0, gdp);
}
