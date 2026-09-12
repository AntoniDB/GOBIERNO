// ─── Ministerio de Economía — núcleo común (F3.2, Fase 3) ─────────────────────
// Segundo ministerio profundizado con el patrón de registros de la Fase 1.
// Las 4 piezas del núcleo común + el modelo monetario de PHASE2.md §7:
//
//  1. Catálogo propio — EconomicSector (PRIMARY/INDUSTRIAL/SERVICES),
//     sustituye al PIB agregado (solo eficiencia×presupuesto) que nunca leyó
//     `politicaIndustrial` ni `salarioMinimo`.
//  2. Programas — EMPLOYMENT_PLAN, SME_CREDIT, EXPORT_PROMOTION.
//  3. Recursos cross-ministry — produce `industrial_output` (sin consumidor
//     aún, igual que engineers antes de Economía).
//  4. Crisis — CAPITAL_FLIGHT, BANK_RUN.
//  5. Modelo monetario — `tasaInteres` y el organismo CENTRAL_BANK (creable
//     desde Justicia) pasan a amortiguar/acelerar la inflación de verdad.
//
// Funciones puras. La orquestación por turno vive en turn.ts; los registros
// (MINISTRY_PROGRAM_PROFILES, MINISTRY_RESOURCE_PROFILES, CRISIS_DETECTORS)
// importan de aquí en vez de conocer los detalles.

import type {
  GameState,
  EconomicSectorState,
  MinistryState,
  EventState,
} from "./types";
import { BALANCE } from "../balance";
import { getMinistryImpact } from "./indicators";
import { calculateInflation, calculateIncome, calculateExpenses } from "./economy";
import type { CrisisDetector } from "./health-crises";

const SECTORS: EconomicSectorState["sector"][] = ["PRIMARY", "INDUSTRIAL", "SERVICES"];

function findEconomyMinistry(state: GameState): MinistryState | undefined {
  return state.ministries.find((m) => m.key === "ECONOMY" || m.key === "economia");
}

function industrialPolicy(ministry: MinistryState | undefined): number {
  const raw = ministry?.subDecisions?.politicaIndustrial;
  return typeof raw === "number" ? raw : 50; // 50 = neutral si nunca se toco el slider
}

/**
 * Modificador de política industrial por sector: INDUSTRIAL crece con
 * proteccionismo (politicaIndustrial < 50), SERVICES con apertura (> 50).
 * PRIMARY es neutral en el núcleo común — más ligado a Agricultura-3.
 */
function policyModifier(sector: EconomicSectorState["sector"], politicaIndustrial: number): number {
  if (sector === "INDUSTRIAL") {
    return 1 + ((50 - politicaIndustrial) / 100) * BALANCE.ECONOMY_PROTECTIONISM_INDUSTRIAL_BONUS;
  }
  if (sector === "SERVICES") {
    return 1 + ((politicaIndustrial - 50) / 100) * BALANCE.ECONOMY_OPENNESS_SERVICES_BONUS;
  }
  return 1.0;
}

// ─── Catálogo: recalculo mensual ────────────────────────────────────────────

/**
 * Productividad de un sector: base + impacto del ministerio modulado por
 * política industrial, menos la penalidad temporal de crisis activas
 * (CAPITAL_FLIGHT afecta a los 3; BANK_RUN solo a SERVICES).
 */
export function calculateSectorProductivity(
  state: GameState,
  sector: EconomicSectorState["sector"],
  penalty = 0,
): number {
  const ministry = findEconomyMinistry(state);
  const ministryImpact = getMinistryImpact(state, "economia");
  const modifier = policyModifier(sector, industrialPolicy(ministry));

  const raw = BALANCE.ECONOMY_SECTOR_BASE + BALANCE.ECONOMY_SECTOR_FACTOR * ministryImpact * modifier;
  return Math.max(0, Math.min(100, raw - penalty));
}

/** Penalidad temporal activa sobre un sector, por crisis en curso este mes. */
function activeCrisisPenalty(state: GameState, sector: EconomicSectorState["sector"]): number {
  let penalty = 0;
  for (const ev of state.events) {
    if (ev.resolvedAt) continue;
    const fx = ev.effectsApplied as Record<string, unknown>;
    if (ev.type === "CAPITAL_FLIGHT" && (fx.remainingMonths as number) > 0) {
      penalty += (fx.productivityPenalty as number) ?? 0;
    }
  }
  return penalty;
}

/**
 * Recalcula el catálogo completo de sectores económicos. Se llama una vez
 * por turno (turn.ts) después de que la eficiencia ministerial ya está
 * actualizada. `outputShare` migra lentamente hacia el reparto proporcional
 * a la productividad relativa (no se fija directamente).
 */
export function updateEconomicSectors(state: GameState): EconomicSectorState[] {
  const existing = new Map((state.economicSectors ?? []).map((s) => [s.sector, s]));

  // productivity CONVERGE hacia el objetivo de formula (drift) en vez de
  // saltar de golpe — de lo contrario, este PASO 8 borraria en el mismo
  // turno cualquier bono que EMPLOYMENT_PLAN/SME_CREDIT/EXPORT_PROMOTION
  // (PASO 4c, antes) acaben de aplicar. Ver ECONOMY_PRODUCTIVITY_DRIFT_RATE
  // en balance.ts para el postmortem completo (mismo bug que Educacion).
  const targetProductivities = SECTORS.map((sector) =>
    calculateSectorProductivity(state, sector, activeCrisisPenalty(state, sector)),
  );
  const productivities = SECTORS.map((sector, i) => {
    const prev = existing.get(sector)?.productivity;
    return prev === undefined
      ? targetProductivities[i]
      : prev + (targetProductivities[i] - prev) * BALANCE.ECONOMY_PRODUCTIVITY_DRIFT_RATE;
  });
  const totalProductivity = productivities.reduce((a, b) => a + b, 0);

  return SECTORS.map((sector, i) => {
    const productivity = productivities[i];
    const prevShare = existing.get(sector)?.outputShare ?? BALANCE.ECONOMY_SECTOR_SHARE_BASELINE;
    const targetShare = totalProductivity > 0 ? (productivity / totalProductivity) * 100 : prevShare;
    const outputShare = prevShare + (targetShare - prevShare) * BALANCE.ECONOMY_SHARE_DRIFT_RATE;

    return {
      id: existing.get(sector)?.id ?? `econ-sector-${sector}`,
      sector,
      productivity: Math.round(productivity * 100) / 100,
      outputShare: Math.round(outputShare * 100) / 100,
    };
  });
}

/** Factor de productividad ponderado por outputShare, usado por calculateGDPWithSectors. */
export function calculateWeightedProductivityFactor(sectors: EconomicSectorState[]): number {
  if (sectors.length === 0) return 0.5; // sin catalogo aun: neutral, igual que efficiency=50 legacy
  return sectors.reduce((acc, s) => acc + (s.outputShare / 100) * (s.productivity / 100), 0);
}

/**
 * PIB con desglose sectorial: reemplaza el factor `efficiency/100` de
 * calculateGDP (economy.ts) por el promedio ponderado de productividad de
 * los 3 sectores. Mantiene el resto de la formula (base poblacional +
 * modificadores de leyes activas) igual.
 */
export function calculateGDPWithSectors(state: GameState, sectors?: EconomicSectorState[]): number {
  const baseGDP = state.population * BALANCE.BASE_MONTHLY_INCOME_PER_CAPITA * 12;
  const productivityFactor = calculateWeightedProductivityFactor(sectors ?? state.economicSectors ?? []);

  let gdp = baseGDP * productivityFactor;

  for (const law of state.activeLaws) {
    const effects = law.effectsJson as Record<string, unknown>;
    const gdpMod = effects["gdp"];
    if (typeof gdpMod === "number") gdp += gdp * (gdpMod / 100);
  }

  return Math.max(0, gdp);
}

// ─── Modelo monetario (PHASE2.md §7) ────────────────────────────────────────

/**
 * Amortiguación por tasa de interés: tasas altas frenan la inflación (y la
 * economía), tasas bajas la aceleran. Neutral en ECONOMY_NEUTRAL_INTEREST_RATE.
 */
export function calculateInterestRateDamping(state: GameState): number {
  const ministry = findEconomyMinistry(state);
  const raw = ministry?.subDecisions?.tasaInteres;
  const tasaInteres = typeof raw === "number" ? raw : BALANCE.ECONOMY_NEUTRAL_INTEREST_RATE;

  const damping =
    1 - (tasaInteres - BALANCE.ECONOMY_NEUTRAL_INTEREST_RATE) * BALANCE.ECONOMY_INTEREST_RATE_DAMPING_FACTOR;
  return Math.max(BALANCE.ECONOMY_INFLATION_DAMPING_MIN, Math.min(BALANCE.ECONOMY_INFLATION_DAMPING_MAX, damping));
}

/**
 * Amortiguación del Banco Central: autónomo y efectivo reduce inflación.
 * Sin el organismo creado, no hay efecto (damping = 1.0) — antes de F3.2,
 * este era el comportamiento SIEMPRE, incluso con el banco creado.
 */
export function calculateCentralBankDamping(state: GameState): number {
  const bank = state.organisms.find((o) => o.type === "CENTRAL_BANK");
  if (!bank) return 1.0;

  const strength = (bank.autonomyLevel / 100) * (bank.effectiveness / 100);
  const damping = 1 - strength * BALANCE.ECONOMY_CENTRAL_BANK_DAMPING_FACTOR;
  return Math.max(BALANCE.ECONOMY_INFLATION_DAMPING_MIN, damping);
}

/**
 * Inflación con modelo monetario: la fórmula de déficit fiscal existente
 * (economy.ts:calculateInflation) se amortigua/acelera por tasa de interés
 * y por la fuerza del Banco Central. Reemplaza a
 * indicators.ts:calculateInflationSimple.
 */
export function calculateInflationWithMonetaryModel(state: GameState): number {
  const income = calculateIncome(state);
  const expenses = calculateExpenses(state);
  const baseInflation = calculateInflation(state, expenses, income);

  const interestDamping = calculateInterestRateDamping(state);
  const bankDamping = calculateCentralBankDamping(state);

  return Math.max(0, baseInflation * interestDamping * bankDamping);
}

// ─── Recursos cross-ministry: producción industrial ────────────────────────

/**
 * output_industrial = (productivityIndustrial/100) × (outputShareIndustrial/100)
 *                     × (efficiency/100) × population × factor
 * Sin consumidor todavía — se acumula a la espera de Defensa-3/Infraestructura.
 */
export function calculateIndustrialOutputProduction(state: GameState): number {
  const ministry = findEconomyMinistry(state);
  if (!ministry) return 0;
  const industrial = (state.economicSectors ?? []).find((s) => s.sector === "INDUSTRIAL");
  if (!industrial) return 0;

  return (
    (industrial.productivity / 100) *
    (industrial.outputShare / 100) *
    (ministry.efficiency / 100) *
    state.population *
    BALANCE.INDUSTRIAL_OUTPUT_FACTOR
  );
}

// ─── Comercio exterior (F4.3, Fase 4) ───────────────────────────────────────

/**
 * Excedente de `industrial_output` disponible para exportar: una fracción
 * (`ECONOMY_EXPORT_SURPLUS_SHARE`) del stock acumulado en
 * `state.resourceStocks` — el mismo stock que Agricultura consume
 * (F3.6) y que antes de esta sesión solo decaía si nadie lo usaba
 * (RESOURCE_DECAY_RATE, muy lento). No exporta el 100% del stock: deja
 * margen para el bono de eficiencia por excedente
 * (`calculateResourceEfficiency`, resource-balance.ts) y para el consumo
 * de Agricultura del mes siguiente. `trade.ts:processTradeFlows` lee esto
 * para dimensionar el único flujo EXPORT del juego, y descuenta lo
 * exportado del stock (ver `depleteIndustrialExportStock` en trade.ts).
 */
export function calculateExportableIndustrialSurplus(state: GameState): number {
  const stock = (state.resourceStocks ?? []).find((s) => s.resourceType === "industrial_output");
  if (!stock || stock.quantity <= 0) return 0;
  return stock.quantity * BALANCE.ECONOMY_EXPORT_SURPLUS_SHARE;
}

// ─── Programas operativos ───────────────────────────────────────────────────

function findSector(state: GameState, sector: EconomicSectorState["sector"]): EconomicSectorState | undefined {
  return (state.economicSectors ?? []).find((s) => s.sector === sector);
}

/**
 * Plan de empleo público en el sector primario: sube productivity de
 * PRIMARY hacia un máximo. NO toca `unemploymentRate` directamente — ese
 * campo se recalcula desde cero en PASO 8 del motor (ver NOTA en
 * balance.ts), así que cualquier programa que lo tocara en PASO 4c
 * perdería su efecto ahí mismo.
 */
export function applyEmploymentPlanBonus(state: GameState): void {
  const sector = findSector(state, "PRIMARY");
  if (!sector) return;
  sector.productivity = Math.min(
    BALANCE.EMPLOYMENT_PLAN_PRODUCTIVITY_MAX,
    sector.productivity + BALANCE.EMPLOYMENT_PLAN_PRODUCTIVITY_INCREASE,
  );
}

/** Credito a PyMEs: sube productivity de INDUSTRIAL hacia un maximo. */
export function applySmeCreditProgram(state: GameState): void {
  const sector = findSector(state, "INDUSTRIAL");
  if (!sector) return;
  sector.productivity = Math.min(
    BALANCE.SME_CREDIT_PRODUCTIVITY_MAX,
    sector.productivity + BALANCE.SME_CREDIT_PRODUCTIVITY_INCREASE,
  );
}

/** Promocion de exportaciones: sube productivity de SERVICES hacia un maximo. */
export function applyExportPromotionProgram(state: GameState): void {
  const sector = findSector(state, "SERVICES");
  if (!sector) return;
  sector.productivity = Math.min(
    BALANCE.EXPORT_PROMOTION_PRODUCTIVITY_MAX,
    sector.productivity + BALANCE.EXPORT_PROMOTION_PRODUCTIVITY_INCREASE,
  );
}

// ─── Crisis: CAPITAL_FLIGHT y BANK_RUN ──────────────────────────────────────

/**
 * Fuga de capitales: inflación alta + baja transparencia. Penaliza la
 * productividad de los 3 sectores temporalmente (mismo patrón de
 * remainingMonths que TEACHER_STRIKE en education.ts).
 */
export function detectCapitalFlight(state: GameState, rng: () => number): EventState[] {
  if (state.inflation < BALANCE.CAPITAL_FLIGHT_INFLATION_THRESHOLD) return [];
  if (state.regimeMetrics.transparency >= BALANCE.CAPITAL_FLIGHT_TRANSPARENCY_THRESHOLD) return [];
  if (rng() >= BALANCE.CAPITAL_FLIGHT_BASE_PROB) return [];

  return [{
    id: `capital-flight-${state.currentYear}-${state.currentMonth}`,
    type: "CAPITAL_FLIGHT",
    severity: Math.round(Math.min(100, state.inflation * 3)),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Fuga de capitales: la inflación del ${state.inflation.toFixed(1)}% junto a la baja transparencia del gobierno empuja a los inversores a retirar capital del país.`,
    effectsApplied: {
      productivityPenalty: BALANCE.CAPITAL_FLIGHT_PRODUCTIVITY_PENALTY,
      durationMonths: BALANCE.CAPITAL_FLIGHT_DURATION_MONTHS,
      remainingMonths: BALANCE.CAPITAL_FLIGHT_DURATION_MONTHS,
    },
    resolvedAt: null,
  }];
}

/** Decrementa la duración de fugas de capitales activas; resuelve al llegar a 0. */
export function applyCapitalFlightEffects(state: GameState): void {
  const active = state.events.filter((e) => e.type === "CAPITAL_FLIGHT" && !e.resolvedAt);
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
 * Corrida bancaria: inflación muy alta + Banco Central débil o inexistente.
 * Efecto inmediato (sin duración, a diferencia de CAPITAL_FLIGHT): golpe de
 * tesorería + caída puntual de productividad de SERVICES (sector financiero).
 */
export function detectBankRun(state: GameState, rng: () => number): EventState[] {
  if (state.inflation < BALANCE.BANK_RUN_INFLATION_THRESHOLD) return [];
  if (calculateCentralBankDamping(state) < 0.8) return []; // banco fuerte ya mitiga el riesgo
  if (rng() >= BALANCE.BANK_RUN_BASE_PROB) return [];

  const treasuryLoss = Math.round(state.treasury * BALANCE.BANK_RUN_TREASURY_LOSS_RATIO);
  state.treasury = Math.max(0, state.treasury - treasuryLoss);

  const services = findSector(state, "SERVICES");
  if (services) {
    services.productivity = Math.max(0, services.productivity - BALANCE.BANK_RUN_SERVICES_PRODUCTIVITY_PENALTY);
  }

  return [{
    id: `bank-run-${state.currentYear}-${state.currentMonth}`,
    type: "BANK_RUN",
    severity: Math.round(Math.min(100, state.inflation * 2.5)),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Corrida bancaria: la inflación del ${state.inflation.toFixed(1)}% y la ausencia de un Banco Central fuerte disparan el pánico financiero. El tesoro pierde M$ ${(treasuryLoss / 1_000_000).toFixed(0)}.`,
    effectsApplied: { treasuryLoss, servicesProductivityPenalty: BALANCE.BANK_RUN_SERVICES_PRODUCTIVITY_PENALTY },
    resolvedAt: null,
  }];
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). */
export const ECONOMY_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "CAPITAL_FLIGHT",
    notificationType: "crisis",
    notificationTitle: "Fuga de capitales",
    detect: (state, rng) => detectCapitalFlight(state, rng),
    applyEffects: (state) => {
      applyCapitalFlightEffects(state);
      return [];
    },
  },
  {
    eventType: "BANK_RUN",
    notificationType: "crisis",
    notificationTitle: "Corrida bancaria",
    detect: (state, rng) => detectBankRun(state, rng),
  },
];
