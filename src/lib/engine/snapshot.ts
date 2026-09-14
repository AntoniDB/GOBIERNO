// ─── Creación de snapshot mensual ────────────────────────────────────────────
// Captura el estado del país en un momento dado para guardar en la serie
// histórica. Funciones puras y deterministas.

import type { GameState, MonthSnapshotData } from "./types";
import { calculateApprovalByClass, calculateGeneralApproval } from "./approval";
import { calculateGlobalCorruption } from "./corruption";
import { classifyRegime } from "./regime";
import {
  calculateHealthRegional,
  calculateGini,
} from "./indicators";
import { updateEducationLevels } from "./education";
import { updateEconomicSectors, calculateInflationWithMonetaryModel } from "./economic-sectors";
import { updateSecurityCategories } from "./security";
import { updateAgricultureSectors } from "./agriculture";
import { updateSocialProgramCoverages } from "./social-development";
import { updateInfrastructures, calculateCrimeRateWithRegions, calculateEducationLevelWithRegions, calculatePovertyWithRegionalDispersion, calculateFoodSecurityWithRegions } from "./infrastructure";
import { calculateGDPWithTreaties } from "./geopolitics";
import { updateLaborSegments, calculateUnemploymentWithLaborSegments } from "./labor";

/**
 * Crea un snapshot mensual del estado del país.
 * Recopila todos los indicadores calculados, aprobación, corrupción,
 * PIB y clasificación de régimen en un solo objeto para almacenar
 * en la serie histórica.
 *
 * @param state - Estado completo del juego después del procesamiento del turno
 * @param year - Año actual
 * @param month - Mes actual
 * @returns Snapshot con todos los indicadores y clasificaciones
 */
export function createMonthSnapshot(
  state: GameState,
  year: number,
  month: number
): MonthSnapshotData {
  // ── Eventos de este mes ────────────────────────────────────────────────
  const eventsThisMonth = state.events.filter(
    (e) => e.year === year && e.month === month
  );

  // ── Indicadores sociales (desde indicators.ts) ─────────────────────────
  // F3.7/Fase 4: catálogo de cobertura social + penalización por dispersión
  // regional de pobreza (Desarrollo Social Capa A), no el legacy
  // `calculatePoverty` simple ni solo el catálogo de cobertura.
  const freshSocialCoverages = updateSocialProgramCoverages(state);
  const povertyRate = calculatePovertyWithRegionalDispersion(state, freshSocialCoverages);
  // Nucleo comun de Trabajo (profundizacion de F5.3): catalogo de segmentos,
  // no el wrapper simple. Solo lectura — no muta state.laborSegments (esta
  // funcion no persiste), mismo patron que calculateEducationLevelWithRegions.
  const unemploymentRate = calculateUnemploymentWithLaborSegments(state, updateLaborSegments(state));
  const sickRate = calculateHealthRegional(state);
  // F3.6: catálogo de sectores + importaciones, no el legacy `foodSecurity` simple.
  const freshAgricultureSectors = updateAgricultureSectors(state);
  // F5.3/Fase 4: bono/penalidad de calidad ambiental (Medio Ambiente) +
  // bono/penalidad de infraestructura rural regional (Agricultura Capa A).
  const foodSecurity = calculateFoodSecurityWithRegions(state, freshAgricultureSectors);
  // F3.3/Fase 4: agregado del catálogo por categoría + penalización/bono
  // por acceso estatal regional (Seguridad Capa A), no el legacy
  // `crimeRate` simple ni solo el agregado de categorías.
  const crimeRate = calculateCrimeRateWithRegions(state, updateSecurityCategories(state));
  // F3.1/Fase 4: agregado del catálogo por nivel + bono/penalización por
  // infraestructura regional (Educación Capa A), no el legacy
  // eficiencia×presupuesto ni solo el agregado de niveles.
  const educationLevel = calculateEducationLevelWithRegions(state, updateEducationLevels(state));
  const gini = calculateGini(state, state.activeLaws);
  // F3.2: catálogo de sectores recalculado fresco (mismo motivo que
  // educationLevel arriba) y modelo monetario (tasa de interés + Banco
  // Central) en vez del legacy solo-deficit-fiscal.
  const freshSectors = updateEconomicSectors(state);
  // F5.1: bono de infraestructura, no el legacy `calculateGDPWithSectors` solo.
  const freshInfrastructures = updateInfrastructures(state);
  // F5.2/Fase 4/tratados: bono/penalidad de inversion extranjera por
  // regimen + penalizacion por dispersion regional de infraestructura
  // (Economía Capa A) + bono por alianzas activas, no el legacy
  // `calculateGDPWithInfrastructure` solo. regimeType se recalcula adentro
  // (no se reutiliza el de mas abajo para no reordenar esta funcion).
  const gdp = calculateGDPWithTreaties(state, freshSectors, freshInfrastructures);
  const inflation = calculateInflationWithMonetaryModel(state);

  // ── Aprobación general ─────────────────────────────────────────────────
  const approval = calculateGeneralApproval(state, eventsThisMonth);

  // ── Corrupción global (promedio ponderado de funcionarios) ──────────────
  const corruption = calculateGlobalCorruption(state.officials);

  // ── Clasificación de régimen ───────────────────────────────────────────
  const regimeType = classifyRegime(
    state.regimeMetrics,
    crimeRate,
    corruption,
    approval
  );

  return {
    year,
    month,
    treasury: state.treasury,
    gdp,
    population: state.population,
    approval,
    corruption,
    povertyRate,
    unemploymentRate,
    sickRate,
    crimeRate,
    foodSecurity,
    educationLevel,
    inflation,
    gini,
    regimeType,
    regimeMetrics: { ...state.regimeMetrics },
    lifeExpectancy: state.lifeExpectancy,
    activeLrdCount: (state.longRunningDecisions ?? []).filter((d) => d.status === "IN_PROGRESS").length,
    lrdMonthlyCost: (state.longRunningDecisions ?? [])
      .filter((d) => d.status === "IN_PROGRESS")
      .reduce((sum, d) => sum + d.monthlyCost, 0),
    lrdCompletedThisMonth: (state.longRunningDecisions ?? []).filter((d) => {
      if (d.status !== "COMPLETED" || !d.completedAt) return false;
      const date = new Date(d.completedAt);
      return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month;
    }).length,
    lrdCancelledThisMonth: (state.longRunningDecisions ?? []).filter((d) => {
      if (d.status !== "CANCELLED" || !d.cancelledAt) return false;
      const date = new Date(d.cancelledAt);
      return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month;
    }).length,
    activeProgramsCount: (state.programs ?? []).filter((p) => p.status === "ACTIVE").length,
    programMonthlyCost: (state.programs ?? [])
      .filter((p) => p.status === "ACTIVE")
      .reduce((sum, p) => sum + p.monthlyCost, 0),
    diseasePrevalences: (state.diseases ?? []).map((d) => {
      const prev = state.diseasePrevalences.find((p) => p.diseaseId === d.id);
      return {
        diseaseId: d.id,
        name: d.name,
        category: d.category,
        prevalence: prev?.currentPrevalence ?? d.prevalenceBase,
      };
    }),
    tradeBalance: state.tradeBalance,
    totalImports: state.totalImports,
    totalExports: state.totalExports,
  };
}