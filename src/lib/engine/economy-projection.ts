/**
 * Proyección del próximo mes de la economía ("qué pasa si") para el panel de Economía.
 *
 * Aplica sobre una copia del estado las decisiones pendientes del jugador (presupuestos, sub-decisiones de
 * cualquier ministerio y la respuesta a una crisis de deuda) y recorre, con las MISMAS funciones puras del
 * motor y en el mismo orden que `processTurn` (pasos 1i, 1j, 2, 3, 4, 5d, 8 y 13b), la caja, la inflación,
 * el comercio, el tipo de cambio, la deuda y la calificación del mes siguiente.
 *
 * Es una estimación, no una promesa: no incluye el azar (eventos), ni leyes o organismos nuevos, ni los
 * cambios de eficiencia o corrupción del mes (se toman los valores vigentes), ni el costo de obras y programas
 * nuevos. El ciclo económico se toma en su índice vigente (el mes siguiente puede moverlo). Como "actual" se usa la misma proyección sin decisiones pendientes, así la diferencia mide solo
 * el efecto de lo que el jugador cambió.
 */

import { BALANCE } from "../balance";
import type { GameState, TurnInput } from "./types";
import {
  calculateCommittedSpending,
  calculateGDP,
  calculateIncome,
  calculateTaxRevenue,
  fixedExpenseBreakdown,
} from "./economy";
import { applyCentralBankPolicy, calculateInflation, monetaryEmission } from "./monetary";
import { applySubDecisionChanges } from "./sub-decisions";
import { applyDebtCrisisResponse, settleMonth, updateCreditScore } from "./debt-crisis";
import {
  exchangeRateOf,
  exchangeRateTarget,
  interventionCost,
  interventionLevel,
  monthlyExports,
  monthlyOtherImports,
  nextExchangeRate,
  tariffRevenueDelta,
  exportTaxRevenue,
} from "./foreign-trade";
import { ftaCoverage } from "./free-trade";
import { calculateRegimeType } from "./geopolitics";
import { fdiIndexOf, fdiTarget, incentiveCost, monthlyRemittances, nextFdi } from "./foreign-investment";
import { debtToGdp, monthlyDebtInterest } from "./fiscal";
import { ratingFromScore, type Rating } from "./rating";
import { industryFactor, industryRatio } from "./industry";
import { projectIndustrySupply } from "./economy-projects";

export interface EconomyProjection {
  /** Recaudación tributaria del mes */
  revenue: number;
  /** Evasión fiscal (0-1) */
  evasion: number;
  /** Dinero emitido por el Banco Central/Tesoro */
  emission: number;
  /** Presupuestos de los ministerios (suma de % × recaudación) */
  ministryExpenses: number;
  /** Salarios, organismos, leyes, sub-decisiones e intereses */
  fixedExpenses: number;
  /** Obras, programas e importaciones de medicamentos en curso (se cobran aparte) */
  otherOutflows: number;
  /** Intereses de la deuda (ya incluidos en los gastos fijos) */
  interest: number;
  /** Ingreso arancelario neto respecto del inicial */
  tariffNet: number;
  /** Ingreso por aranceles de exportación (retenciones) */
  exportTax: number;
  /** Costo de las exenciones a la inversión extranjera */
  incentivesCost: number;
  /** Costo de defender el tipo de cambio */
  interventionCost: number;
  /** Caja del mes: ingresos + emisión + aranceles − gastos − otros − intervención − incentivos */
  cashBalance: number;
  /** Deuda nueva, amortizada y déficit monetizado (mercados cerrados) */
  debtIssued: number;
  debtAmortized: number;
  monetized: number;
  debtAfter: number;
  debtToGdp: number;
  inflation: number;
  /** Inflación a la que tiende la economía con estas políticas */
  inflationEquilibrium: number;
  exports: number;
  imports: number;
  tradeBalance: number;
  exchangeRate: number;
  creditScore: number | null;
  rating: Rating | null;
  gdp: number;
  /** Razón oferta/demanda de producción industrial con las decisiones aplicadas (banda neutral: 1,0–1,1) */
  industryRatio: number;
  /** Factor sobre la eficiencia de Salud, Defensa y Agricultura por la industria (1 = sin efecto) */
  industryFactor: number;
  /** Inversión extranjera (índice, 100 = inicial) al cierre del mes proyectado */
  foreignInvestment: number;
  /** Remesas de utilidades del mes (suman a las importaciones) */
  remittances: number;
  /** Cobertura del libre comercio (0-1) */
  tradeCoverage: number;
}

/** Copia profunda del estado (el motor muta lo que recibe; el panel no puede tocar el estado del juego). */
function cloneState(state: GameState): GameState {
  return typeof structuredClone === "function" ? structuredClone(state) : (JSON.parse(JSON.stringify(state)) as GameState);
}

export function projectEconomyMonth(state: GameState, input: TurnInput = {}): EconomyProjection {
  const s = cloneState(state);

  // 1a/1b. Decisiones del jugador, con los mismos límites y validaciones que el turno
  for (const [key, percent] of Object.entries(input.budgetAdjustments ?? {})) {
    const ministry = s.ministries.find((m) => m.key === key);
    if (ministry && typeof percent === "number" && Number.isFinite(percent)) {
      ministry.budgetPercent = Math.max(BALANCE.MIN_BUDGET_PERCENT, Math.min(BALANCE.MAX_BUDGET_PERCENT, percent));
    }
  }
  applySubDecisionChanges(s.ministries, input.subDecisionChanges);
  // 1i/1j. Un Banco Central autónomo manda sobre la tasa y la emisión; la crisis de deuda recorta o declara default
  applyCentralBankPolicy(s, input.subDecisionChanges?.ECONOMY);
  applyDebtCrisisResponse(s, input.debtCrisisResponse);

  // 2-3. Recaudación, emisión y gastos (mismo cálculo que el turno, sin el desglose de depuración de calculateExpenses)
  const tax = calculateTaxRevenue(s);
  const revenue = calculateIncome(s);
  const emission = monetaryEmission(s.ministries, revenue);
  const fixed = fixedExpenseBreakdown(s);
  const ministryExpenses = s.ministries.reduce((sum, m) => sum + (m.budgetPercent / 100) * revenue, 0);
  const expenses = ministryExpenses + fixed.total;
  const otherOutflows = calculateCommittedSpending(s) - fixed.total;
  const interest = monthlyDebtInterest(s);

  // 5d. Comercio exterior y tipo de cambio
  const monthlyGdp = calculateGDP(s) / 12;
  const exports = monthlyExports(s, monthlyGdp);
  const otherImports = monthlyOtherImports(s, monthlyGdp);
  const medicineImports = (s.tradeFlows ?? [])
    .filter((f) => f.isActive && f.direction === "IMPORT")
    .reduce((sum, f) => sum + f.monthlyCost, 0);
  const remittances = monthlyRemittances(s, monthlyGdp);
  const imports = otherImports + medicineImports + remittances;
  const tradeBalance = exports - imports;
  const tradeCoverage = ftaCoverage(s);
  const tariffNet = tariffRevenueDelta(s.ministries, otherImports, tradeCoverage);
  const exportTax = exportTaxRevenue(s.ministries, exports);
  const incentivesCost = incentiveCost(s.ministries, monthlyGdp);
  const fx = nextExchangeRate(
    exchangeRateOf(s),
    exchangeRateTarget({ tradeDeficit: -tradeBalance, monthlyGdp, inflation: s.inflation, creditScore: s.creditScore }),
    interventionLevel(s.ministries),
  );
  const intervention = interventionCost(fx.avoidedMove, monthlyGdp);
  s.exchangeRate = fx.rate;
  s.foreignInvestment = nextFdi(fdiIndexOf(s), fdiTarget(s, calculateRegimeType(s)));

  // 4. Caja y 13b. Deuda del mes (nueva, amortizada o monetizada con los mercados cerrados)
  const cashBalance = revenue + emission + tariffNet + exportTax - expenses - otherOutflows - intervention - incentivesCost;
  s.treasury += cashBalance;
  const settle = settleMonth(s, expenses, revenue);

  // 8. Inflación (con la emisión y el déficit de este mes)
  const inflation = calculateInflation(s, { taxRevenue: revenue, expenses, emission });
  s.inflation = inflation.inflation;
  s.gdp = calculateGDP(s);

  // 13b. Calificación con los fundamentos ya proyectados
  updateCreditScore(s, { monthlyRevenue: revenue, monthlyExpenses: expenses });

  return {
    revenue,
    evasion: tax.evasion,
    emission,
    ministryExpenses,
    fixedExpenses: fixed.total,
    otherOutflows,
    interest,
    tariffNet,
    exportTax,
    incentivesCost,
    interventionCost: intervention,
    cashBalance,
    debtIssued: settle.issued,
    debtAmortized: settle.amortized,
    monetized: settle.monetized,
    debtAfter: s.publicDebt ?? 0,
    debtToGdp: debtToGdp(s.publicDebt ?? 0, s.gdp),
    inflation: inflation.inflation,
    inflationEquilibrium: inflation.equilibrium,
    exports,
    imports,
    tradeBalance,
    exchangeRate: fx.rate,
    creditScore: s.creditScore ?? null,
    rating: ratingFromScore(s.creditScore),
    gdp: s.gdp,
    industryRatio: industryRatio(s.ministries, projectIndustrySupply(s)),
    industryFactor: industryFactor(industryRatio(s.ministries, projectIndustrySupply(s))),
    foreignInvestment: s.foreignInvestment ?? BALANCE.FDI_BASE,
    remittances,
    tradeCoverage,
  };
}
