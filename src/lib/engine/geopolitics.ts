// ─── Geopolítica — segunda sesión de Fase 5 (F5.2, PHASE2.md §1) ───────────────
// "Mayor impacto de fase 2" según PHASE2.md. Cierra el bucle que SPEC §4.6
// define pero el motor nunca implementó: la deriva autoritaria no tenía
// NINGÚN costo externo, pese a que `sanctionsMultiplier` ya existía como
// campo de GameState desde antes de esta sesión (con un TODO explícito en
// `TRADE_SANCTIONS_MULTIPLIER`, balance.ts) y `trade.ts` ya lo aplicaba a
// los flujos de importación — solo faltaba QUIÉN lo calculara.
//
// No se creó el ministerio FOREIGN_AFFAIRS en esta sesión: PHASE2.md ordena
// Geopolítica ANTES de "ministerios nuevos" (ítem #4), y el propio texto de
// integración habla de "funciones de relación diplomática, sanciones,
// alianzas" — no de sembrar un ministerio. `Country`/`Treaty` se modelan
// como mecánica automática derivada de política doméstica (regimeType), sin
// panel de decisiones propio todavía.
//
// Las piezas:
//  1. `calculateRegimeType` — misma clasificación que usa snapshot.ts
//     (`classifyRegime`), recalculada aquí porque `regimeType` no se
//     persiste en GameState (es derivado, no un campo de estado).
//  2. `calculateSanctionsMultiplier` — resuelve el TODO explícito.
//  3. `calculateGDPWithGeopolitics` — extiende `calculateGDPWithInfrastructure`
//     (F5.1) con el bono/penalidad de inversión extranjera por régimen
//     (SPEC §4.6: "Democracia plena: inversión extranjera +20%").
//  4. Catálogo — `Country` (ya en el esquema desde el inicio del proyecto,
//     sin seed ni lógica): `relationStatus` (ALLY/NEUTRAL/HOSTILE, un enum
//     discreto — no puede usar drift continuo como los catálogos de la
//     Fase 3) avanza UN escalón por mes, con probabilidad, hacia el estado
//     objetivo que implica el régimen actual.
//  5. Crisis — `DIPLOMATIC_ISOLATION`.
//
// Funciones puras. La orquestación por turno vive en turn.ts.

import type { GameState, CountryState, EventState, TreatyState } from "./types";
import { BALANCE } from "../balance";
import { createRNG } from "../rng";
import { classifyRegime } from "./regime";
import { calculateGlobalCorruption } from "./corruption";
import { calculateGeneralApproval } from "./approval";
import { getMinistryImpact } from "./indicators";
import { calculateAggregateCrimeRate } from "./security";
import { updateSecurityCategories } from "./security";
import { calculateGDPWithInfrastructure, calculateRegionalDispersionPenalty } from "./infrastructure";
import type { EconomicSectorState, InfrastructureState } from "./types";
import type { CrisisDetector } from "./health-crises";

type RegimeType = keyof typeof BALANCE.GEOPOLITICS_SANCTIONS_BY_REGIME;

/**
 * Clasifica el régimen actual — misma fórmula que usa `snapshot.ts`
 * (crimen agregado del catálogo F3.3, corrupción de officials, aprobación
 * general), recalculada aquí porque `regimeType` no se persiste en
 * GameState.
 */
export function calculateRegimeType(state: GameState): string {
  const crimeRate = calculateAggregateCrimeRate(updateSecurityCategories(state));
  const corruption = calculateGlobalCorruption(state.officials);
  const approval = calculateGeneralApproval(state, state.events);
  return classifyRegime(state.regimeMetrics, crimeRate, corruption, approval);
}

/** Multiplicador de sanciones por régimen — resuelve el TODO histórico de TRADE_SANCTIONS_MULTIPLIER. */
export function calculateSanctionsMultiplier(regimeType: string): number {
  return BALANCE.GEOPOLITICS_SANCTIONS_BY_REGIME[regimeType as RegimeType] ?? 1.0;
}

/** Factor de inversión extranjera por régimen (SPEC §4.6). */
export function calculateForeignInvestmentFactor(regimeType: string): number {
  return BALANCE.GEOPOLITICS_FOREIGN_INVESTMENT_BY_REGIME[regimeType as RegimeType] ?? 0;
}

/**
 * PIB con efecto geopolítico: extiende `calculateGDPWithInfrastructure`
 * (F5.1) con el bono/penalidad de inversión extranjera por régimen — mismo
 * patrón de extensión que el resto de la Fase 3/5 (el legacy sigue
 * calculando la base).
 */
export function calculateGDPWithGeopolitics(
  state: GameState,
  sectors?: EconomicSectorState[],
  infrastructures?: InfrastructureState[],
  regimeType?: string,
): number {
  const baseGDP = calculateGDPWithInfrastructure(state, sectors, infrastructures);
  const investmentFactor = calculateForeignInvestmentFactor(regimeType ?? calculateRegimeType(state));
  return Math.max(0, baseGDP * (1 + investmentFactor));
}

/**
 * PIB con dispersión regional (Fase 4, Economía Capa A): extiende
 * `calculateGDPWithGeopolitics` con la penalización de
 * `calculateRegionalDispersionPenalty` (infrastructure.ts). Vive aquí y no
 * en infrastructure.ts para evitar un import circular (geopolitics.ts ya
 * importa de infrastructure.ts para `calculateGDPWithInfrastructure`) — es
 * el nuevo final de la cadena que usa turn.ts/snapshot.ts.
 */
export function calculateGDPWithRegions(
  state: GameState,
  sectors?: EconomicSectorState[],
  infrastructures?: InfrastructureState[],
  regimeType?: string,
): number {
  const baseGDP = calculateGDPWithGeopolitics(state, sectors, infrastructures, regimeType);
  const penalty = calculateRegionalDispersionPenalty(state);
  return Math.max(0, baseGDP * (1 + penalty));
}

// ─── Tratados — ALLIANCE (contenido nuevo, sept 2026) ───────────────────────
// Resuelve el gap documentado desde F5.2: "Country/Treaty se modelan como
// mecánica automática... sin panel de decisiones propio todavía. Treaty
// sigue sin usar". Primer tipo implementado de un `type` genérico (mismo
// patrón que ProgramType/TradeGoodCategory) — otros tipos (pacto de no
// agresión, tratado comercial) quedan para una sesión futura.
//
// Reglas: solo se puede proponer ALLIANCE con un país en relationStatus
// ALLY (no tiene sentido narrativo formalizar una alianza con un país
// hostil o neutral). Una vez firmado, da un bono al PIB proporcional al
// economicPower del país mientras el tratado siga activo. Se rompe SOLO
// automáticamente si el país deja de estar en ALLY — no hay disolución
// manual del jugador (mismo espíritu que otros mecanismos automáticos de
// esta sesión, ej. calculateLoyaltyCoupRiskModifier).

const ALLIANCE_TYPE = "ALLIANCE";

/** Un país es elegible para una nueva ALIANZA si está en ALLY y no tiene ya una activa. */
export function isEligibleForAlliance(
  countryId: string,
  countries: CountryState[],
  treaties: TreatyState[],
): boolean {
  const country = countries.find((c) => c.id === countryId);
  if (!country || country.relationStatus !== "ALLY") return false;
  const yaAliado = treaties.some((t) => t.countryId === countryId && t.type === ALLIANCE_TYPE && t.isActive);
  return !yaAliado;
}

/**
 * Procesa las propuestas de tratado del jugador (PASO 1 de turn.ts, igual
 * que budgetAdjustments/newOrganisms): crea un TreatyState ACTIVE por cada
 * countryId elegible. Propuestas a países no elegibles se ignoran
 * silenciosamente (mismo criterio que otras validaciones de input en
 * turn.ts, ej. clamps de budgetPercent).
 */
export function processTreatyProposals(
  state: GameState,
  countryIds: string[],
  generateId: (index: number) => string,
): TreatyState[] {
  const countries = state.countries ?? [];
  const existing = state.treaties ?? [];
  const newTreaties: TreatyState[] = [];
  let index = 0;
  for (const countryId of countryIds) {
    if (!isEligibleForAlliance(countryId, countries, [...existing, ...newTreaties])) continue;
    newTreaties.push({
      id: generateId(index++),
      countryId,
      type: ALLIANCE_TYPE,
      isActive: true,
      // Mismo patron que ActiveLawState.activatedAt / MinistryProgramState.deactivatedAt
      // (programs.ts) — timestamp real, no year/month del juego.
      signedAt: new Date().toISOString(),
    });
  }
  return newTreaties;
}

/**
 * Rompe automáticamente los tratados ACTIVE cuyo país ya no está en ALLY —
 * se llama DESPUÉS de `updateCountries` (mismo orden que
 * `applyDrugPolicyRegimePressure`/`applyCulturalInvestmentRegimePressure`:
 * el efecto lee el estado YA actualizado del turno, no el del turno
 * anterior).
 */
export function updateTreaties(state: GameState, countries: CountryState[]): TreatyState[] {
  return (state.treaties ?? []).map((treaty) => {
    if (!treaty.isActive || treaty.type !== ALLIANCE_TYPE) return treaty;
    const country = countries.find((c) => c.id === treaty.countryId);
    if (!country || country.relationStatus !== "ALLY") return { ...treaty, isActive: false };
    return treaty;
  });
}

/**
 * Bono al PIB por tratados ALLIANCE activos: suma
 * `(economicPower/100) × TREATY_ALLIANCE_GDP_BONUS_PER_TREATY` por cada
 * tratado, acotado a `TREATY_ALLIANCE_GDP_BONUS_CAP` para que aliarse con
 * todos los vecinos no infle el PIB sin límite.
 */
export function calculateTreatyGDPBonus(state: GameState): number {
  const countries = state.countries ?? [];
  const treaties = state.treaties ?? [];
  let raw = 0;
  for (const treaty of treaties) {
    if (!treaty.isActive || treaty.type !== ALLIANCE_TYPE) continue;
    const country = countries.find((c) => c.id === treaty.countryId);
    if (!country) continue;
    raw += (country.economicPower / 100) * BALANCE.TREATY_ALLIANCE_GDP_BONUS_PER_TREATY;
  }
  return Math.min(BALANCE.TREATY_ALLIANCE_GDP_BONUS_CAP, raw);
}

/**
 * PIB con bono de tratados: extiende `calculateGDPWithRegions` — nuevo
 * final de la cadena de PIB (`calculateGDPWithSectors → WithInfrastructure
 * → WithGeopolitics → WithRegions → WithTreaties`).
 */
export function calculateGDPWithTreaties(
  state: GameState,
  sectors?: EconomicSectorState[],
  infrastructures?: InfrastructureState[],
  regimeType?: string,
): number {
  const baseGDP = calculateGDPWithRegions(state, sectors, infrastructures, regimeType);
  const bonus = calculateTreatyGDPBonus(state);
  return Math.max(0, baseGDP * (1 + bonus));
}

const RELATION_ORDER: CountryState["relationStatus"][] = ["HOSTILE", "NEUTRAL", "ALLY"];

/** Relación objetivo hacia la que un país deriva según el régimen actual (SPEC §4.6). */
function targetRelationStatus(regimeType: string): CountryState["relationStatus"] {
  if (regimeType === "Democracia plena" || regimeType === "Democracia defectuosa") return "ALLY";
  if (regimeType === "Régimen híbrido") return "NEUTRAL";
  return "HOSTILE"; // Autoritarismo electoral, Dictadura, Estado fallido
}

/**
 * Bono a la probabilidad de avance diplomático por el Ministerio de
 * Relaciones Exteriores (F5.3) — cierra la limitación documentada
 * explícitamente en F5.2 ("Country/Treaty sin ministerio dueño"). Un
 * cuerpo diplomático eficiente acelera el avance hacia el estado objetivo,
 * sin ministerio el bono es 0 (compatibilidad total con partidas previas
 * a F5.3 y con el comportamiento de F5.2).
 */
function foreignAffairsShiftBonus(state: GameState): number {
  const ministry = state.ministries.find((m) => m.key === "FOREIGN_AFFAIRS" || m.key === "relaciones_exteriores");
  if (!ministry) return 0;
  const ministryImpact = getMinistryImpact(state, "relaciones_exteriores");
  return (ministryImpact / 100) * BALANCE.FOREIGN_AFFAIRS_SHIFT_PROB_BONUS_FACTOR;
}

/**
 * Recalcula las relaciones con países vecinos. `relationStatus` es un enum
 * discreto, no un número — en vez de drift continuo, cada mes hay una
 * probabilidad de avanzar UN escalón (no saltar directo) hacia el estado
 * objetivo que implica el régimen actual. Mismo espíritu de "no saltar de
 * golpe" que el resto de los catálogos, adaptado a un campo categórico.
 */
export function updateCountries(state: GameState): CountryState[] {
  const regimeType = calculateRegimeType(state);
  const target = targetRelationStatus(regimeType);
  const targetIdx = RELATION_ORDER.indexOf(target);
  const shiftProb = BALANCE.GEOPOLITICS_RELATION_SHIFT_PROB + foreignAffairsShiftBonus(state);

  return (state.countries ?? []).map((country) => {
    const currentIdx = RELATION_ORDER.indexOf(country.relationStatus);
    if (currentIdx === targetIdx) return { ...country };

    const rng = createRNG(`geopolitics-${country.id}-${state.currentYear}-${state.currentMonth}`);
    if (rng() >= shiftProb) return { ...country };

    const step = currentIdx < targetIdx ? 1 : -1;
    return { ...country, relationStatus: RELATION_ORDER[currentIdx + step] };
  });
}

/** % de países vecinos en relación HOSTILE, 0-1. */
export function calculateHostileShare(countries: CountryState[]): number {
  if (countries.length === 0) return 0;
  return countries.filter((c) => c.relationStatus === "HOSTILE").length / countries.length;
}

// ─── Crisis: DIPLOMATIC_ISOLATION ───────────────────────────────────────────

/**
 * Aislamiento diplomático: mayoría de países en relación HOSTILE + régimen
 * autoritario/dictatorial. Efecto inmediato (sin duración, como BANK_RUN):
 * golpe puntual al PIB vía productivity de SERVICES (el sector más expuesto
 * al comercio exterior) — cruza a economicSectors, mismo criterio que
 * BLACKOUT_CRISIS.
 */
export function detectDiplomaticIsolation(state: GameState, rng: () => number): EventState[] {
  const regimeType = calculateRegimeType(state);
  if (regimeType !== "Autoritarismo electoral" && regimeType !== "Dictadura" && regimeType !== "Estado fallido") return [];

  const hostileShare = calculateHostileShare(state.countries ?? []);
  if (hostileShare < BALANCE.DIPLOMATIC_ISOLATION_HOSTILE_SHARE_THRESHOLD) return [];

  if (rng() >= BALANCE.DIPLOMATIC_ISOLATION_BASE_PROB) return [];

  for (const sector of state.economicSectors ?? []) {
    if (sector.sector === "SERVICES") {
      sector.productivity = Math.max(0, sector.productivity - BALANCE.DIPLOMATIC_ISOLATION_SERVICES_PRODUCTIVITY_PENALTY);
    }
  }

  return [{
    id: `diplomatic-isolation-${state.currentYear}-${state.currentMonth}`,
    type: "DIPLOMATIC_ISOLATION",
    severity: Math.round(hostileShare * 100),
    year: state.currentYear,
    month: state.currentMonth,
    description: `Aislamiento diplomático: la mayoría de los países vecinos rompen relaciones comerciales normales ante la deriva autoritaria del régimen. El sector de servicios, el más expuesto al comercio exterior, sufre el golpe.`,
    effectsApplied: { servicesProductivityPenalty: BALANCE.DIPLOMATIC_ISOLATION_SERVICES_PRODUCTIVITY_PENALTY },
    resolvedAt: null,
  }];
}

/** Registro para CRISIS_DETECTORS (health-crises.ts). Clave sin ministerio real — el registro solo agrupa, no requiere una clave de MinistryKey (ver turn.ts: itera Object.values, ignora las claves). */
export const GEOPOLITICS_CRISIS_DETECTORS: CrisisDetector[] = [
  {
    eventType: "DIPLOMATIC_ISOLATION",
    notificationType: "crisis",
    notificationTitle: "Aislamiento diplomático",
    detect: (state, rng) => detectDiplomaticIsolation(state, rng),
  },
];
