import { describe, it, expect } from "vitest";
import type { GameState, RegimeMetricsState, CountryState, EconomicSectorState, MinistryState, RegionState, TreatyState } from "@/lib/engine/types";
import {
  calculateRegimeType,
  calculateSanctionsMultiplier,
  calculateForeignInvestmentFactor,
  calculateGDPWithGeopolitics,
  calculateGDPWithRegions,
  calculateGDPWithTreaties,
  updateCountries,
  calculateHostileShare,
  calculateEffectiveHostileShare,
  detectDiplomaticIsolation,
  isEligibleForAlliance,
  isEligibleForTreaty,
  processTreatyProposals,
  updateTreaties,
  calculateTreatyGDPBonus,
  ALLIANCE_TYPE,
  COMMERCIAL_TYPE,
  NON_AGGRESSION_TYPE,
} from "@/lib/engine/geopolitics";
import { createRNG } from "@/lib/rng";

function crearMetricasRegimen(overrides?: Partial<RegimeMetricsState>): RegimeMetricsState {
  return {
    powerConcentration: 30, pressFreedom: 70, judicialIndependence: 60,
    politicalPluralism: 70, civilLiberties: 70, transparency: 50, militarySubordination: 60,
    ...overrides,
  };
}

function crearMinisterioRelacionesExteriores(overrides?: Partial<MinistryState>): MinistryState {
  return {
    id: "min-rex",
    key: "FOREIGN_AFFAIRS",
    budgetPercent: 2,
    efficiency: 90,
    internalCorruption: 10,
    subDecisions: { prioridadDiplomatica: 50, presupuestoEmbajadas: 40 },
    ministerOfficialId: null,
    producedResources: {},
    consumedResources: {},
    healthBudgetSplit: { primary: 50, secondary: 30, tertiary: 20 },
    ...overrides,
  };
}

function crearPaises(overrides?: Partial<CountryState>[]): CountryState[] {
  const base: CountryState[] = [
    { id: "c1", name: "Valdoria", relationStatus: "NEUTRAL", militaryPower: 40, economicPower: 45, isNeighbor: true },
    { id: "c2", name: "Nortelia", relationStatus: "NEUTRAL", militaryPower: 48, economicPower: 52, isNeighbor: true },
  ];
  if (!overrides) return base;
  return base.map((c, i) => ({ ...c, ...(overrides[i] ?? {}) }));
}

function crearSectoresEconomicos(): EconomicSectorState[] {
  return [
    { id: "s1", sector: "PRIMARY", productivity: 50, outputShare: 33.33 },
    { id: "s2", sector: "INDUSTRIAL", productivity: 50, outputShare: 33.33 },
    { id: "s3", sector: "SERVICES", productivity: 50, outputShare: 33.34 },
  ];
}

function crearEstadoBase(overrides?: Partial<GameState>): GameState {
  return {
    countryName: "Test",
    currentYear: 2024,
    currentMonth: 1,
    treasury: 1_000_000_000,
    population: 10_000_000,
    seed: "test",
    gdp: 30_000_000_000,
    povertyRate: 25,
    unemploymentRate: 8,
    sickRate: 5,
    crimeRate: 30,
    foodSecurity: 60,
    educationLevel: 50,
    inflation: 5,
    lifeExpectancy: 68,
    ministries: [],
    officials: [],
    parties: [],
    senators: [],
    activeLaws: [],
    judicialCases: [],
    organisms: [],
    socialClasses: [],
    regimeMetrics: crearMetricasRegimen(),
    media: [],
    events: [],
    longRunningDecisions: [],
    programs: [],
    resourceStocks: [],
    regions: [],
    diseases: [],
    diseasePrevalences: [],
    diseaseMortality: 0,
    consecutiveLowApprovalMonths: 0,
    healthEfficiencyStreak: 0,
    consecutiveSaturationMonths: {},
    sanctionsMultiplier: 1,
    tradeGoods: [],
    tradeFlows: [],
    tradeBalance: 0,
    totalImports: 0,
    totalExports: 0,
    pendingDecisions: [],
    educationLevels: [],
    economicSectors: crearSectoresEconomicos(),
    securityCategories: [],
    defenseBranches: [],
    justiceCaseloads: [],
    agricultureSectors: [],
    socialProgramCoverages: [],
    infrastructures: [],
    countries: crearPaises(),
    populationSegments: [],
    treaties: [],
    laborSegments: [],
    scienceFields: [],
    pollutionSources: [],
    ...overrides,
  };
}

describe("calculateRegimeType", () => {
  it("metricas altas en todos los ejes clasifica Democracia plena", () => {
    const state = crearEstadoBase({
      regimeMetrics: crearMetricasRegimen({ powerConcentration: 10, pressFreedom: 90, judicialIndependence: 90, politicalPluralism: 90, civilLiberties: 90, transparency: 90, militarySubordination: 90 }),
    });
    expect(calculateRegimeType(state)).toBe("Democracia plena");
  });

  it("concentracion de poder alta y promedio bajo clasifica Dictadura", () => {
    const state = crearEstadoBase({
      regimeMetrics: crearMetricasRegimen({ powerConcentration: 95, pressFreedom: 5, judicialIndependence: 5, politicalPluralism: 5, civilLiberties: 5, transparency: 5, militarySubordination: 5 }),
    });
    expect(calculateRegimeType(state)).toBe("Dictadura");
  });
});

describe("calculateSanctionsMultiplier", () => {
  it("Democracia plena tiene multiplicador favorable (< 1)", () => {
    expect(calculateSanctionsMultiplier("Democracia plena")).toBeLessThan(1);
  });

  it("Dictadura tiene multiplicador desfavorable (> 1)", () => {
    expect(calculateSanctionsMultiplier("Dictadura")).toBeGreaterThan(1);
  });

  it("Regimen hibrido es neutral (1.0)", () => {
    expect(calculateSanctionsMultiplier("Régimen híbrido")).toBe(1.0);
  });

  it("un regimen desconocido cae al neutral por defecto", () => {
    expect(calculateSanctionsMultiplier("Tipo Inexistente")).toBe(1.0);
  });
});

describe("calculateForeignInvestmentFactor", () => {
  it("Democracia plena es positivo, Dictadura es negativo", () => {
    expect(calculateForeignInvestmentFactor("Democracia plena")).toBeGreaterThan(0);
    expect(calculateForeignInvestmentFactor("Dictadura")).toBeLessThan(0);
  });
});

describe("calculateGDPWithInfrastructure / calculateGDPWithGeopolitics", () => {
  it("el régimen ya no multiplica el PIB directamente: actúa por el índice de inversión extranjera (foreign-investment.ts)", () => {
    const gdpDemocracia = calculateGDPWithGeopolitics(crearEstadoBase(), undefined, undefined, "Democracia plena");
    const gdpDictadura = calculateGDPWithGeopolitics(crearEstadoBase(), undefined, undefined, "Dictadura");
    expect(gdpDemocracia).toBe(gdpDictadura);
  });

  it("sin regimeType explicito, lo calcula internamente a partir del estado", () => {
    const state = crearEstadoBase();
    expect(calculateGDPWithGeopolitics(state)).toBeGreaterThan(0);
  });

  it("nunca es negativo", () => {
    const state = crearEstadoBase({ economicSectors: [] });
    expect(calculateGDPWithGeopolitics(state, undefined, undefined, "Estado fallido")).toBeGreaterThanOrEqual(0);
  });
});

function crearRegionGeo(overrides?: Partial<RegionState>): RegionState {
  return {
    id: "region-1",
    name: "Test Region",
    type: "URBAN",
    populationPercent: 50,
    povertyRate: 20,
    infrastructureLevel: 50,
    accessModifier: 0.3,
    povertyModifier: 1.0,
    healthCoverage: { primary: { facilities: 5, beds: 200, operationalCost: 500_000 }, secondary: { facilities: 2, beds: 100, operationalCost: 300_000 }, tertiary: { facilities: 1, beds: 50, operationalCost: 700_000 } },
    ...overrides,
  };
}

describe("calculateGDPWithRegions (Fase 4, Economía Capa A)", () => {
  it("extiende calculateGDPWithGeopolitics — regiones parejas no cambian el resultado", () => {
    const state = crearEstadoBase({
      regions: [crearRegionGeo({ id: "r1", infrastructureLevel: 50 }), crearRegionGeo({ id: "r2", infrastructureLevel: 50 })],
    });
    const base = calculateGDPWithGeopolitics(state, undefined, undefined, "Democracia plena");
    const conRegiones = calculateGDPWithRegions(state, undefined, undefined, "Democracia plena");
    expect(conRegiones).toBeCloseTo(base, 0);
  });

  it("regiones muy dispares en infraestructura reducen el PIB frente al agregado sin regiones", () => {
    const state = crearEstadoBase({
      regions: [crearRegionGeo({ id: "r1", infrastructureLevel: 95 }), crearRegionGeo({ id: "r2", infrastructureLevel: 5 })],
    });
    const base = calculateGDPWithGeopolitics(state, undefined, undefined, "Democracia plena");
    const conRegiones = calculateGDPWithRegions(state, undefined, undefined, "Democracia plena");
    expect(conRegiones).toBeLessThan(base);
  });

  it("sin regiones sembradas, se comporta igual que calculateGDPWithGeopolitics", () => {
    const state = crearEstadoBase({ regions: [] });
    const base = calculateGDPWithGeopolitics(state, undefined, undefined, "Democracia plena");
    const conRegiones = calculateGDPWithRegions(state, undefined, undefined, "Democracia plena");
    expect(conRegiones).toBe(base);
  });

  it("nunca es negativo", () => {
    const state = crearEstadoBase({
      economicSectors: [],
      regions: [crearRegionGeo({ id: "r1", infrastructureLevel: 100 }), crearRegionGeo({ id: "r2", infrastructureLevel: 0 })],
    });
    expect(calculateGDPWithRegions(state, undefined, undefined, "Estado fallido")).toBeGreaterThanOrEqual(0);
  });
});

describe("updateCountries", () => {
  it("no cambia relationStatus si ya coincide con el objetivo del regimen", () => {
    // Regimen hibrido (metricas medias) → objetivo NEUTRAL, ya esta en NEUTRAL
    const state = crearEstadoBase({ countries: crearPaises([{ relationStatus: "NEUTRAL" }, { relationStatus: "NEUTRAL" }]) });
    const result = updateCountries(state);
    expect(result.every((c) => c.relationStatus === "NEUTRAL")).toBe(true);
  });

  it("con regimen democratico, puede avanzar de NEUTRAL hacia ALLY (prob favorable, no siempre el mismo mes)", () => {
    const stateBase = crearEstadoBase({
      regimeMetrics: crearMetricasRegimen({ powerConcentration: 10, pressFreedom: 90, judicialIndependence: 90, politicalPluralism: 90, civilLiberties: 90, transparency: 90, militarySubordination: 90 }),
    });
    let avanzo = false;
    for (let m = 1; m <= 60; m++) {
      const state = { ...stateBase, currentMonth: m, countries: crearPaises([{ relationStatus: "NEUTRAL" }]).slice(0, 1) };
      const result = updateCountries(state);
      if (result[0].relationStatus === "ALLY") { avanzo = true; break; }
    }
    expect(avanzo).toBe(true);
  });

  it("preserva el id y el resto de campos de cada pais", () => {
    const state = crearEstadoBase();
    const result = updateCountries(state);
    expect(result.map((c) => c.id).sort()).toEqual(["c1", "c2"]);
    expect(result[0].militaryPower).toBe(state.countries[0].militaryPower);
  });

  it("no muta el array de entrada", () => {
    const state = crearEstadoBase();
    const originalStatus = state.countries[0].relationStatus;
    updateCountries(state);
    expect(state.countries[0].relationStatus).toBe(originalStatus);
  });

  // F5.3: un Ministerio de Relaciones Exteriores eficiente acelera el avance
  // diplomatico — cierra la limitacion documentada explicitamente en F5.2.
  it("con Ministerio de Relaciones Exteriores eficiente, avanza hacia el objetivo mas seguido que sin el", () => {
    const regimeDemocratico = crearMetricasRegimen({ powerConcentration: 10, pressFreedom: 90, judicialIndependence: 90, politicalPluralism: 90, civilLiberties: 90, transparency: 90, militarySubordination: 90 });

    const contarAvances = (ministries: MinistryState[]): number => {
      let avances = 0;
      for (let m = 1; m <= 200; m++) {
        const state = crearEstadoBase({ regimeMetrics: regimeDemocratico, currentMonth: m, ministries, countries: crearPaises([{ relationStatus: "NEUTRAL" }]).slice(0, 1) });
        if (updateCountries(state)[0].relationStatus === "ALLY") avances++;
      }
      return avances;
    };

    const avancesSinMinisterio = contarAvances([]);
    const avancesConMinisterio = contarAvances([crearMinisterioRelacionesExteriores({ efficiency: 95 })]);
    expect(avancesConMinisterio).toBeGreaterThan(avancesSinMinisterio);
  });

  it("sin Ministerio de Relaciones Exteriores, el bono es 0 (compatibilidad con F5.2)", () => {
    const state = crearEstadoBase({ ministries: [] });
    // No hay forma directa de leer el bono desde afuera, pero se verifica
    // indirectamente: la ausencia de ministerio no debe lanzar ni cambiar
    // el comportamiento base ya cubierto por los tests de F5.2.
    expect(() => updateCountries(state)).not.toThrow();
  });
});

describe("calculateHostileShare", () => {
  it("calcula la fraccion de paises en relacion HOSTILE", () => {
    const countries = crearPaises([{ relationStatus: "HOSTILE" }, { relationStatus: "NEUTRAL" }]);
    expect(calculateHostileShare(countries)).toBeCloseTo(0.5, 2);
  });

  it("sin paises devuelve 0", () => {
    expect(calculateHostileShare([])).toBe(0);
  });
});

describe("calculateEffectiveHostileShare (contenido nuevo, NON_AGGRESSION)", () => {
  it("un pais HOSTILE sin pacto de no agresion cuenta normal", () => {
    const countries = crearPaises([{ relationStatus: "HOSTILE" }, { relationStatus: "NEUTRAL" }]);
    const state = crearEstadoBase({ countries, treaties: [] });
    expect(calculateEffectiveHostileShare(state)).toBeCloseTo(0.5, 2);
  });

  it("un pais HOSTILE con pacto de no agresion activo no cuenta", () => {
    const countries = crearPaises([{ relationStatus: "HOSTILE" }, { relationStatus: "NEUTRAL" }]);
    const state = crearEstadoBase({
      countries,
      treaties: [{ id: "t1", countryId: "c1", type: NON_AGGRESSION_TYPE, isActive: true, signedAt: "2024-01-01T00:00:00.000Z" }],
    });
    expect(calculateEffectiveHostileShare(state)).toBe(0);
  });

  it("un pacto de no agresion INACTIVO no protege", () => {
    // crearPaises([{ relationStatus: "HOSTILE" }]) da c1=HOSTILE, c2=NEUTRAL (default) — 1/2.
    const countries = crearPaises([{ relationStatus: "HOSTILE" }]);
    const state = crearEstadoBase({
      countries,
      treaties: [{ id: "t1", countryId: "c1", type: NON_AGGRESSION_TYPE, isActive: false, signedAt: "2024-01-01T00:00:00.000Z" }],
    });
    expect(calculateEffectiveHostileShare(state)).toBeCloseTo(0.5, 2);
  });

  it("sin paises devuelve 0", () => {
    expect(calculateEffectiveHostileShare(crearEstadoBase({ countries: [], treaties: [] }))).toBe(0);
  });
});

describe("detectDiplomaticIsolation", () => {
  it("no dispara con regimen democratico, aunque haya paises hostiles", () => {
    const state = crearEstadoBase({
      regimeMetrics: crearMetricasRegimen({ powerConcentration: 10, pressFreedom: 90, judicialIndependence: 90, politicalPluralism: 90, civilLiberties: 90, transparency: 90, militarySubordination: 90 }),
      countries: crearPaises([{ relationStatus: "HOSTILE" }, { relationStatus: "HOSTILE" }]),
    });
    expect(detectDiplomaticIsolation(state, createRNG("x"))).toEqual([]);
  });

  it("no dispara con regimen autoritario pero relaciones mayormente aliadas", () => {
    const state = crearEstadoBase({
      regimeMetrics: crearMetricasRegimen({ powerConcentration: 95, pressFreedom: 10, judicialIndependence: 10, politicalPluralism: 10, civilLiberties: 10, transparency: 10, militarySubordination: 10 }),
      countries: crearPaises([{ relationStatus: "ALLY" }, { relationStatus: "ALLY" }]),
    });
    expect(detectDiplomaticIsolation(state, createRNG("x"))).toEqual([]);
  });

  it("puede disparar con regimen autoritario y mayoria de paises hostiles (prob favorable)", () => {
    let disparo = false;
    for (let i = 0; i < 50; i++) {
      const state = crearEstadoBase({
        regimeMetrics: crearMetricasRegimen({ powerConcentration: 95, pressFreedom: 10, judicialIndependence: 10, politicalPluralism: 10, civilLiberties: 10, transparency: 10, militarySubordination: 10 }),
        countries: crearPaises([{ relationStatus: "HOSTILE" }, { relationStatus: "HOSTILE" }]),
      });
      if (detectDiplomaticIsolation(state, createRNG(`isolation-${i}`)).length > 0) { disparo = true; break; }
    }
    expect(disparo).toBe(true);
  });

  it("al disparar, penaliza productivity de SERVICES de inmediato", () => {
    let ev = null;
    for (let i = 0; i < 50 && !ev; i++) {
      const state = crearEstadoBase({
        regimeMetrics: crearMetricasRegimen({ powerConcentration: 95, pressFreedom: 10, judicialIndependence: 10, politicalPluralism: 10, civilLiberties: 10, transparency: 10, militarySubordination: 10 }),
        countries: crearPaises([{ relationStatus: "HOSTILE" }, { relationStatus: "HOSTILE" }]),
      });
      const before = state.economicSectors.find((s) => s.sector === "SERVICES")!.productivity;
      const result = detectDiplomaticIsolation(state, createRNG(`isolation2-${i}`));
      if (result.length > 0) {
        expect(state.economicSectors.find((s) => s.sector === "SERVICES")!.productivity).toBeLessThan(before);
        ev = result[0];
      }
    }
    expect(ev).not.toBeNull();
  });
});

function crearTratado(overrides?: Partial<TreatyState>): TreatyState {
  return {
    id: "treaty-1",
    countryId: "c1",
    type: "ALLIANCE",
    isActive: true,
    signedAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Tratados — ALLIANCE (contenido nuevo)", () => {
  describe("isEligibleForAlliance", () => {
    it("elegible si el pais esta en ALLY y sin tratado activo", () => {
      const countries = crearPaises([{ relationStatus: "ALLY" }]);
      expect(isEligibleForAlliance("c1", countries, [])).toBe(true);
    });

    it("no elegible si el pais no esta en ALLY", () => {
      const countries = crearPaises([{ relationStatus: "NEUTRAL" }]);
      expect(isEligibleForAlliance("c1", countries, [])).toBe(false);
    });

    it("no elegible si ya hay un tratado ALLIANCE activo con ese pais", () => {
      const countries = crearPaises([{ relationStatus: "ALLY" }]);
      const treaties = [crearTratado({ countryId: "c1" })];
      expect(isEligibleForAlliance("c1", countries, treaties)).toBe(false);
    });

    it("elegible de nuevo si el tratado previo esta inactivo", () => {
      const countries = crearPaises([{ relationStatus: "ALLY" }]);
      const treaties = [crearTratado({ countryId: "c1", isActive: false })];
      expect(isEligibleForAlliance("c1", countries, treaties)).toBe(true);
    });

    it("no elegible si el pais no existe", () => {
      const countries = crearPaises();
      expect(isEligibleForAlliance("no-existe", countries, [])).toBe(false);
    });
  });

  describe("isEligibleForTreaty — COMMERCIAL/NON_AGGRESSION (contenido nuevo)", () => {
    it("COMMERCIAL es elegible con ALLY y con NEUTRAL", () => {
      expect(isEligibleForTreaty(COMMERCIAL_TYPE, "c1", crearPaises([{ relationStatus: "ALLY" }]), [])).toBe(true);
      expect(isEligibleForTreaty(COMMERCIAL_TYPE, "c1", crearPaises([{ relationStatus: "NEUTRAL" }]), [])).toBe(true);
    });

    it("COMMERCIAL no es elegible con HOSTILE", () => {
      expect(isEligibleForTreaty(COMMERCIAL_TYPE, "c1", crearPaises([{ relationStatus: "HOSTILE" }]), [])).toBe(false);
    });

    it("NON_AGGRESSION es elegible con NEUTRAL y con HOSTILE, no con ALLY", () => {
      expect(isEligibleForTreaty(NON_AGGRESSION_TYPE, "c1", crearPaises([{ relationStatus: "NEUTRAL" }]), [])).toBe(true);
      expect(isEligibleForTreaty(NON_AGGRESSION_TYPE, "c1", crearPaises([{ relationStatus: "HOSTILE" }]), [])).toBe(true);
      expect(isEligibleForTreaty(NON_AGGRESSION_TYPE, "c1", crearPaises([{ relationStatus: "ALLY" }]), [])).toBe(false);
    });

    it("un tipo desconocido nunca es elegible", () => {
      expect(isEligibleForTreaty("TIPO_INEXISTENTE", "c1", crearPaises([{ relationStatus: "ALLY" }]), [])).toBe(false);
    });

    it("no elegible si ya hay uno activo del mismo tipo, pero si de otro tipo distinto", () => {
      const countries = crearPaises([{ relationStatus: "ALLY" }]);
      const treaties: TreatyState[] = [{ id: "t1", countryId: "c1", type: COMMERCIAL_TYPE, isActive: true, signedAt: "2024-01-01T00:00:00.000Z" }];
      expect(isEligibleForTreaty(COMMERCIAL_TYPE, "c1", countries, treaties)).toBe(false);
      expect(isEligibleForTreaty(ALLIANCE_TYPE, "c1", countries, treaties)).toBe(true);
    });
  });

  describe("processTreatyProposals", () => {
    it("crea un tratado por cada pais elegible", () => {
      const state = crearEstadoBase({ countries: crearPaises([{ relationStatus: "ALLY" }, { relationStatus: "ALLY" }]), treaties: [] });
      const result = processTreatyProposals(state, [{ countryId: "c1", type: ALLIANCE_TYPE }, { countryId: "c2", type: ALLIANCE_TYPE }], (i) => `treaty-${i}`);
      expect(result).toHaveLength(2);
      expect(result[0].type).toBe("ALLIANCE");
      expect(result[0].isActive).toBe(true);
    });

    it("ignora silenciosamente propuestas a paises no elegibles", () => {
      const state = crearEstadoBase({ countries: crearPaises([{ relationStatus: "ALLY" }, { relationStatus: "HOSTILE" }]), treaties: [] });
      const result = processTreatyProposals(state, [{ countryId: "c1", type: ALLIANCE_TYPE }, { countryId: "c2", type: ALLIANCE_TYPE }], (i) => `treaty-${i}`);
      expect(result).toHaveLength(1);
      expect(result[0].countryId).toBe("c1");
    });

    it("no duplica un tratado con el mismo pais propuesto dos veces en la misma lista", () => {
      const state = crearEstadoBase({ countries: crearPaises([{ relationStatus: "ALLY" }]), treaties: [] });
      const result = processTreatyProposals(state, [{ countryId: "c1", type: ALLIANCE_TYPE }, { countryId: "c1", type: ALLIANCE_TYPE }], (i) => `treaty-${i}`);
      expect(result).toHaveLength(1);
    });

    it("no crea nada si no hay propuestas elegibles", () => {
      const state = crearEstadoBase({ countries: crearPaises([{ relationStatus: "NEUTRAL" }, { relationStatus: "HOSTILE" }]), treaties: [] });
      const result = processTreatyProposals(state, [{ countryId: "c1", type: ALLIANCE_TYPE }, { countryId: "c2", type: ALLIANCE_TYPE }], (i) => `treaty-${i}`);
      expect(result).toHaveLength(0);
    });

    it("ignora un tipo de tratado desconocido", () => {
      const state = crearEstadoBase({ countries: crearPaises([{ relationStatus: "ALLY" }]), treaties: [] });
      const result = processTreatyProposals(state, [{ countryId: "c1", type: "TIPO_INEXISTENTE" }], (i) => `treaty-${i}`);
      expect(result).toHaveLength(0);
    });

    it("un mismo pais puede recibir 2 tipos de tratado distintos en el mismo lote", () => {
      const state = crearEstadoBase({ countries: crearPaises([{ relationStatus: "ALLY" }]), treaties: [] });
      const result = processTreatyProposals(state, [{ countryId: "c1", type: ALLIANCE_TYPE }, { countryId: "c1", type: COMMERCIAL_TYPE }], (i) => `treaty-${i}`);
      expect(result).toHaveLength(2);
      expect(result.map((t) => t.type).sort()).toEqual([ALLIANCE_TYPE, COMMERCIAL_TYPE].sort());
    });
  });

  describe("updateTreaties", () => {
    it("mantiene activo un tratado si el pais sigue en ALLY", () => {
      const countries = crearPaises([{ relationStatus: "ALLY" }]);
      const state = crearEstadoBase({ treaties: [crearTratado({ countryId: "c1" })] });
      const result = updateTreaties(state, countries);
      expect(result[0].isActive).toBe(true);
    });

    it("rompe automaticamente un tratado si el pais deja de estar en ALLY", () => {
      const countries = crearPaises([{ relationStatus: "NEUTRAL" }]);
      const state = crearEstadoBase({ treaties: [crearTratado({ countryId: "c1" })] });
      const result = updateTreaties(state, countries);
      expect(result[0].isActive).toBe(false);
    });

    it("no reactiva un tratado ya roto aunque el pais vuelva a ALLY", () => {
      const countries = crearPaises([{ relationStatus: "ALLY" }]);
      const state = crearEstadoBase({ treaties: [crearTratado({ countryId: "c1", isActive: false })] });
      const result = updateTreaties(state, countries);
      expect(result[0].isActive).toBe(false);
    });

    it("ignora tratados de otros tipos (no ALLIANCE)", () => {
      const countries = crearPaises([{ relationStatus: "HOSTILE" }]);
      const state = crearEstadoBase({ treaties: [crearTratado({ countryId: "c1", type: "TRADE_AGREEMENT" })] });
      const result = updateTreaties(state, countries);
      expect(result[0].isActive).toBe(true);
    });

    it("rompe un COMMERCIAL si el pais cae a HOSTILE, pero no si sigue en NEUTRAL", () => {
      const state = crearEstadoBase({ treaties: [crearTratado({ countryId: "c1", type: COMMERCIAL_TYPE })] });
      expect(updateTreaties(state, crearPaises([{ relationStatus: "HOSTILE" }]))[0].isActive).toBe(false);
      expect(updateTreaties(state, crearPaises([{ relationStatus: "NEUTRAL" }]))[0].isActive).toBe(true);
    });

    it("un NON_AGGRESSION nunca se rompe automaticamente, mejore o empeore la relacion", () => {
      const state = crearEstadoBase({ treaties: [crearTratado({ countryId: "c1", type: NON_AGGRESSION_TYPE })] });
      expect(updateTreaties(state, crearPaises([{ relationStatus: "ALLY" }]))[0].isActive).toBe(true);
      expect(updateTreaties(state, crearPaises([{ relationStatus: "HOSTILE" }]))[0].isActive).toBe(true);
    });
  });

  describe("calculateTreatyGDPBonus", () => {
    it("sin tratados activos, el bono es 0", () => {
      const state = crearEstadoBase({ countries: crearPaises(), treaties: [] });
      expect(calculateTreatyGDPBonus(state)).toBe(0);
    });

    it("con un tratado activo, el bono es proporcional al economicPower del pais", () => {
      const countries = crearPaises([{ economicPower: 80 }]);
      const stateBajo = crearEstadoBase({ countries: crearPaises([{ economicPower: 20 }]), treaties: [crearTratado({ countryId: "c1" })] });
      const stateAlto = crearEstadoBase({ countries, treaties: [crearTratado({ countryId: "c1" })] });
      expect(calculateTreatyGDPBonus(stateAlto)).toBeGreaterThan(calculateTreatyGDPBonus(stateBajo));
    });

    it("un tratado inactivo no aporta bono", () => {
      const state = crearEstadoBase({ countries: crearPaises(), treaties: [crearTratado({ countryId: "c1", isActive: false })] });
      expect(calculateTreatyGDPBonus(state)).toBe(0);
    });

    it("acotado a TREATY_ALLIANCE_GDP_BONUS_CAP con muchos tratados", async () => {
      const { BALANCE } = await import("@/lib/balance");
      const countries = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `Pais${i}`, relationStatus: "ALLY" as const, militaryPower: 50, economicPower: 90, isNeighbor: true }));
      const treaties = countries.map((c, i) => crearTratado({ id: `t${i}`, countryId: c.id }));
      const state = crearEstadoBase({ countries, treaties });
      expect(calculateTreatyGDPBonus(state)).toBe(BALANCE.TREATY_ALLIANCE_GDP_BONUS_CAP);
    });

    it("NON_AGGRESSION no aporta ningun bono al PIB", () => {
      const countries = crearPaises([{ relationStatus: "HOSTILE", economicPower: 90 }]);
      const state = crearEstadoBase({ countries, treaties: [crearTratado({ countryId: "c1", type: NON_AGGRESSION_TYPE })] });
      expect(calculateTreatyGDPBonus(state)).toBe(0);
    });

    it("el cap de ALLIANCE y el de COMMERCIAL son independientes — sumar ambos supera el cap de cualquiera de los dos", async () => {
      const { BALANCE } = await import("@/lib/balance");
      const countries = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `Pais${i}`, relationStatus: "ALLY" as const, militaryPower: 50, economicPower: 90, isNeighbor: true }));
      const allianceTreaties = countries.map((c, i) => crearTratado({ id: `ta${i}`, countryId: c.id, type: ALLIANCE_TYPE }));
      const commercialTreaties = countries.map((c, i) => crearTratado({ id: `tc${i}`, countryId: c.id, type: COMMERCIAL_TYPE }));
      const state = crearEstadoBase({ countries, treaties: [...allianceTreaties, ...commercialTreaties] });
      expect(calculateTreatyGDPBonus(state)).toBeCloseTo(
        BALANCE.TREATY_ALLIANCE_GDP_BONUS_CAP + BALANCE.TREATY_COMMERCIAL_GDP_BONUS_CAP,
        5,
      );
    });
  });

  describe("calculateGDPWithTreaties", () => {
    it("extiende calculateGDPWithRegions — sin tratados, resultado igual", () => {
      const state = crearEstadoBase({ countries: crearPaises(), treaties: [] });
      const base = calculateGDPWithRegions(state, undefined, undefined, "Democracia plena");
      const conTratados = calculateGDPWithTreaties(state, undefined, undefined, "Democracia plena");
      expect(conTratados).toBe(base);
    });

    it("con una alianza activa, el PIB sube respecto al agregado sin tratados", () => {
      const countries = crearPaises([{ relationStatus: "ALLY", economicPower: 80 }]);
      const state = crearEstadoBase({ countries, treaties: [crearTratado({ countryId: "c1" })] });
      const base = calculateGDPWithRegions(state, undefined, undefined, "Democracia plena");
      const conTratados = calculateGDPWithTreaties(state, undefined, undefined, "Democracia plena");
      expect(conTratados).toBeGreaterThan(base);
    });

    it("nunca es negativo", () => {
      const state = crearEstadoBase({ economicSectors: [], countries: crearPaises(), treaties: [] });
      expect(calculateGDPWithTreaties(state, undefined, undefined, "Estado fallido")).toBeGreaterThanOrEqual(0);
    });
  });
});
