import { describe, it, expect } from "vitest";
import type { GameState } from "@/lib/engine/types";
import { generateMinistries, initialMinistryBudgetTotal } from "@/lib/game-factory";
import { createRNG } from "@/lib/rng";
import { processTurn } from "@/lib/engine/turn";
import { projectEconomyMonth } from "@/lib/engine/economy-projection";

function estado(overrides: Partial<GameState> = {}): GameState {
  const population = 10_000_000;
  const ministries = generateMinistries(initialMinistryBudgetTotal(population, 1)).map((m, i) => ({
    id: `m${i}`, key: m.key, budgetPercent: m.budgetPercent, efficiency: 55, internalCorruption: 5,
    subDecisions: { ...m.subDecisions }, ministerOfficialId: null,
    producedResources: {}, consumedResources: {}, healthBudgetSplit: {},
  }));
  return {
    gameId: "g", countryName: "Prueba", currentYear: 1, currentMonth: 3, treasury: 50_000_000, population,
    seed: "proyeccion", gdp: 0, povertyRate: 25, unemploymentRate: 8, sickRate: 5, crimeRate: 15, foodSecurity: 60,
    educationLevel: 50, inflation: 3, lifeExpectancy: 68, ministries,
    officials: [{
      id: "o1", name: "F", role: "MINISTER", specialty: null, ministryId: null, partyId: null, loyalty: 50, ambition: 30,
      wealth: 1, ideology: { economic: 0, social: 0, authority: 0 }, corruption: 10, skill: 50, reputation: 50, status: "ACTIVE",
    }],
    parties: [], senators: [], activeLaws: [], judicialCases: [], organisms: [],
    socialClasses: [
      { id: "s1", key: "MIDDLE", populationPercent: 100, averageIncome: 2000, approval: 50, demands: [], educationLevel: 60, healthAccess: 70 },
    ],
    regimeMetrics: {
      powerConcentration: 30, pressFreedom: 80, judicialIndependence: 80, politicalPluralism: 80,
      civilLiberties: 80, transparency: 75, militarySubordination: 85,
    },
    media: [], events: [], longRunningDecisions: [], programs: [], resourceStocks: [], regions: [], diseases: [],
    diseasePrevalences: [], diseaseMortality: 0, consecutiveLowApprovalMonths: 0, healthEfficiencyStreak: 0,
    consecutiveSaturationMonths: {}, sanctionsMultiplier: 1, tradeGoods: [], tradeFlows: [], tradeBalance: 0,
    totalImports: 0, totalExports: 0,
    ...overrides,
  } as GameState;
}

describe("proyección del próximo mes de la economía", () => {
  it("no modifica el estado del juego", () => {
    const s = estado();
    const antes = JSON.stringify(s);
    projectEconomyMonth(s, { budgetAdjustments: { HEALTH: 20 }, subDecisionChanges: { ECONOMY: { iva: 25 } } });
    expect(JSON.stringify(s)).toBe(antes);
  });

  it("la variación de caja proyectada coincide con la del turno real (sin deuda ni obras)", () => {
    // Tesoro holgado y sin deuda: la caja del turno es ingresos + emisión + aranceles − gastos − intervención.
    // El motor recalcula las eficiencias en el paso 5 (cambia el PIB y, con él, el comercio), de ahí la tolerancia.
    const s = estado({ inflation: 12, treasury: 1e12 });
    const input = { subDecisionChanges: { ECONOMY: { iva: 22, emisionMonetaria: 10 } }, budgetAdjustments: { DEFENSE: 12 } };
    const proy = projectEconomyMonth(s, input);
    const real = processTurn(s, input, createRNG("proy-1"));
    const cajaReal = real.newState.treasury - s.treasury;
    expect(Math.abs(cajaReal - proy.cashBalance)).toBeLessThan(0.03 * proy.revenue);
  });

  it("sin decisiones pendientes, la inflación proyectada es la del turno real", () => {
    const s = estado({ inflation: 18 });
    const proy = projectEconomyMonth(s);
    const real = processTurn(s, {}, createRNG("proy-2"));
    expect(proy.inflation).toBeCloseTo(real.newState.inflation, 1);
  });

  it("subir el IVA aumenta la recaudación proyectada y baja el déficit", () => {
    const s = estado();
    const base = projectEconomyMonth(s);
    const alto = projectEconomyMonth(s, { subDecisionChanges: { ECONOMY: { iva: 28 } } });
    expect(alto.revenue).toBeGreaterThan(base.revenue);
    expect(alto.cashBalance).toBeGreaterThan(base.cashBalance);
  });

  it("emitir dinero sube la inflación proyectada y el tesoro; sin Banco Central autónomo", () => {
    const s = estado({ inflation: 5 });
    const base = projectEconomyMonth(s);
    const emite = projectEconomyMonth(s, { subDecisionChanges: { ECONOMY: { emisionMonetaria: 25 } } });
    expect(emite.emission).toBeGreaterThan(0);
    expect(emite.inflationEquilibrium).toBeGreaterThan(base.inflationEquilibrium);
    expect(emite.cashBalance).toBeGreaterThan(base.cashBalance);
  });

  it("un déficit se proyecta como deuda nueva; un superávit con deuda, como amortización", () => {
    const deficit = projectEconomyMonth(estado({ treasury: 0 }), { budgetAdjustments: { DEFENSE: 40 } });
    expect(deficit.cashBalance).toBeLessThan(0);
    expect(deficit.debtIssued).toBeCloseTo(-deficit.cashBalance, 0);
    expect(deficit.debtAfter).toBeGreaterThan(0);
    const holgura = projectEconomyMonth(estado({ treasury: 1e12, publicDebt: 5e9 }));
    expect(holgura.debtIssued).toBe(0);
    expect(holgura.debtAmortized).toBeGreaterThan(0);
    expect(holgura.debtAfter).toBeLessThan(5e9);
  });

  it("subir los aranceles proyecta más ingreso arancelario y menos importaciones", () => {
    const s = estado();
    const base = projectEconomyMonth(s);
    const alto = projectEconomyMonth(s, { subDecisionChanges: { ECONOMY: { aranceles: 40 } } });
    expect(alto.tariffNet).toBeGreaterThan(base.tariffNet);
    expect(alto.imports).toBeLessThan(base.imports);
  });

  it("la intervención cambiaria cuesta tesoro y frena la moneda en el mes proyectado", () => {
    const s = estado({ inflation: 25, exchangeRate: 100, creditScore: 20 });
    const libre = projectEconomyMonth(s);
    const defendida = projectEconomyMonth(s, { subDecisionChanges: { ECONOMY: { intervencionCambiaria: 100 } } });
    expect(defendida.interventionCost).toBeGreaterThan(libre.interventionCost);
    expect(defendida.exchangeRate).toBeLessThan(libre.exchangeRate);
  });

  it("un valor fuera de rango se acota igual que en el turno; una clave desconocida se ignora", () => {
    const s = estado();
    const tope = projectEconomyMonth(s, { subDecisionChanges: { ECONOMY: { iva: 30 } } });
    const fuera = projectEconomyMonth(s, { subDecisionChanges: { ECONOMY: { iva: 9999 } } });
    expect(fuera.revenue).toBeCloseTo(tope.revenue, 4);
    const base = projectEconomyMonth(s);
    const desconocida = projectEconomyMonth(s, { subDecisionChanges: { ECONOMY: { noExiste: 5 } } });
    expect(desconocida.revenue).toBeCloseTo(base.revenue, 4);
  });

  it("la respuesta de austeridad recorta los gastos proyectados", () => {
    const s = estado({ debtCrisisMonths: 1, publicDebt: 1e10 });
    const sin = projectEconomyMonth(s);
    const auster = projectEconomyMonth(s, { debtCrisisResponse: "AUSTERITY" });
    expect(auster.ministryExpenses).toBeLessThan(sin.ministryExpenses);
  });
});
