// ─── Simulación multi-turno en memoria (proxy de playtest) ──────────────────
// No requiere DB (no hay Postgres real en este entorno): arma un GameState
// completo con las mismas funciones generate* de game-factory.ts que usa
// seed-game.ts, y corre processTurn() N meses seguidos con input vacío
// (ningún ajuste del jugador), detectando anomalías que los tests unitarios
// no cubren porque exigen que TODOS los subsistemas convivan turno a turno.
//
// Uso: npx tsx scripts/simulate.ts
//
// No es un sustituto de jugar de verdad (el jugador real ajusta presupuestos,
// activa programas, responde a decisiones bloqueantes) — es un piso de
// validación de integración antes de decidir cómo seguir.

import {
  getPresetConfig,
  generateSeed,
  generateParties,
  generateOfficials,
  generateMinistries,
  generateRegions,
  generateSocialClasses,
  generateMedia,
  generateEducationLevels,
  generateLaborSegments,
  generateScienceFields,
  generateEconomicSectors,
  generateSecurityCategories,
  generateDefenseBranches,
  generateJusticeCaseloads,
  generateAgricultureSectors,
  generateSocialProgramCoverages,
  generateInfrastructures,
  generateCountries,
  generatePopulationSegments,
  generateTradeGoodsAndFlows,
  DISEASE_CATALOG,
  type PresetKey,
  type Difficulty,
} from "../src/lib/game-factory";
import { processTurn } from "../src/lib/engine/turn";
import { createRNG } from "../src/lib/rng";
import type { GameState, TurnInput, MinistryState, OfficialState } from "../src/lib/engine/types";

// ── Construcción del estado inicial (misma composición que seed-game.ts) ────

export function buildInitialState(preset: PresetKey, difficulty: Difficulty, seed: string): GameState {
  const cfg = getPresetConfig(preset, difficulty);

  const partyData = generateParties();
  const parties = partyData.map((p, i) => ({
    id: `party-${i}`,
    name: p.name,
    ideology: p.ideology,
    leaderOfficialId: null,
    popularity: p.popularity,
    seatsLower: p.seatsLower,
    seatsUpper: p.seatsUpper,
  }));

  const officialData = generateOfficials(cfg.initialCorruption);
  const officials: OfficialState[] = officialData.map((o, i) => ({
    id: `official-${i}`,
    name: o.name,
    role: o.role,
    specialty: o.specialty ?? null,
    ministryId: null,
    partyId: null,
    loyalty: o.loyalty,
    ambition: o.ambition,
    wealth: o.wealth,
    ideology: o.ideology,
    corruption: o.corruption,
    skill: o.skill,
    reputation: o.reputation,
    status: "ACTIVE",
  }));

  // Contralor (no viene de generateOfficials — mismo patrón que seed-game.ts)
  const contralorId = "official-contralor";
  officials.push({
    id: contralorId,
    name: "Contralor de prueba",
    role: "COMPTROLLER",
    specialty: null,
    ministryId: null,
    partyId: null,
    loyalty: 60,
    ambition: 20,
    wealth: 60000,
    ideology: { economic: 0, social: 20, authority: 0 },
    corruption: Math.min(100, Math.max(1, Math.round(cfg.initialCorruption * 0.3))),
    skill: 75,
    reputation: 70,
    status: "ACTIVE",
  });

  const ministryData = generateMinistries();
  const ministerOfficialIndexFor = (ministryIndex: number): number =>
    ministryIndex < 8 ? ministryIndex : 18 + (ministryIndex - 8);
  const ministries: MinistryState[] = ministryData.map((m, i) => {
    const ministerId = officials[ministerOfficialIndexFor(i)]?.id ?? null;
    return {
      id: `ministry-${m.key}`,
      key: m.key,
      budgetPercent: m.budgetPercent,
      efficiency: 55,
      internalCorruption: Math.round(cfg.initialCorruption * 0.8),
      subDecisions: m.subDecisions,
      ministerOfficialId: ministerId,
      producedResources: {},
      consumedResources: {},
      healthBudgetSplit: { primary: 40, secondary: 35, tertiary: 25 },
    };
  });

  // Directores del Ministerio de Salud (indices 15-17) → ministryId
  const healthMinistryId = ministries.find((m) => m.key === "HEALTH")!.id;
  for (let d = 15; d <= 17; d++) {
    if (officials[d]) officials[d].ministryId = healthMinistryId;
  }

  const regionData = generateRegions(preset);
  const regions = regionData.map((r, i) => ({ id: `region-${i}`, ...r }));

  const socialClasses = generateSocialClasses(cfg).map((c, i) => ({ id: `sc-${i}`, ...c }));
  const media = generateMedia().map((m, i) => ({
    id: `media-${i}`,
    name: m.name,
    type: m.type,
    ideologicalAffinity: m.ideologicalAffinity,
    reach: m.reach,
    credibility: m.credibility,
    governmentAffinity: m.governmentAffinity,
    status: "ACTIVE",
  }));

  const diseases = DISEASE_CATALOG.map((d, i) => ({ id: `disease-${i}`, ...d, prevalence: 0 }));
  const diseasePrevalences = diseases.map((d) => ({
    id: `dp-${d.id}`,
    diseaseId: d.id,
    currentPrevalence: 0,
  }));

  const { goods, flows } = generateTradeGoodsAndFlows(cfg.population);
  const tradeGoods = goods.map((g, i) => ({ id: `tg-${i}`, gameId: "sim", ...g, description: g.description ?? null })) as unknown as GameState["tradeGoods"];
  const goodIdByKey = new Map(tradeGoods.map((g) => [g.key, g.id]));
  const tradeFlows = flows.map((f, i) => ({
    id: `tf-${i}`,
    gameId: "sim",
    tradeGoodId: goodIdByKey.get(f.goodKey)!,
    direction: f.direction,
    monthlyVolume: f.monthlyVolume,
    targetVolume: f.targetVolume,
    unitCost: f.unitCost,
    sanctionsMultiplier: 1.0,
    monthlyCost: f.monthlyCost,
    isActive: true,
  }));

  const state: GameState = {
    countryName: "Simulacion",
    currentYear: 1,
    currentMonth: 0,
    treasury: cfg.treasury,
    population: cfg.population,
    seed,
    gdp: cfg.gdpBase,
    povertyRate: cfg.povertyRate,
    unemploymentRate: cfg.unemploymentRate,
    sickRate: 5,
    crimeRate: 30,
    foodSecurity: 60,
    educationLevel: 50,
    inflation: cfg.inflation,
    lifeExpectancy: 68,
    ministries,
    officials,
    parties,
    senators: [],
    activeLaws: [],
    judicialCases: [],
    organisms: [
      {
        id: "organism-comptroller",
        type: "COMPTROLLER",
        name: "Contraloria General de prueba",
        monthlyBudget: 150_000_000,
        staff: 30,
        effectiveness: 40,
        autonomyLevel: cfg.regimeMetrics.transparency > 50 ? 70 : 40,
        headOfficialId: contralorId,
      },
    ],
    socialClasses,
    regimeMetrics: { ...cfg.regimeMetrics },
    media,
    events: [],
    longRunningDecisions: [],
    programs: [],
    resourceStocks: [],
    regions,
    diseases: diseases as unknown as GameState["diseases"],
    diseasePrevalences: diseasePrevalences as unknown as GameState["diseasePrevalences"],
    diseaseMortality: 0,
    consecutiveLowApprovalMonths: 0,
    healthEfficiencyStreak: 0,
    consecutiveSaturationMonths: {},
    sanctionsMultiplier: 1,
    tradeGoods,
    tradeFlows,
    tradeBalance: 0,
    totalImports: 0,
    totalExports: 0,
    pendingDecisions: [],
    educationLevels: generateEducationLevels(cfg).map((e, i) => ({ id: `edu-${i}`, ...e })),
    economicSectors: generateEconomicSectors(cfg).map((e, i) => ({ id: `eco-${i}`, ...e })),
    securityCategories: generateSecurityCategories(cfg).map((s, i) => ({ id: `sec-${i}`, ...s })),
    defenseBranches: generateDefenseBranches(cfg).map((d, i) => ({ id: `def-${i}`, ...d })),
    justiceCaseloads: generateJusticeCaseloads(cfg).map((j, i) => ({ id: `jus-${i}`, ...j })),
    agricultureSectors: generateAgricultureSectors(cfg).map((a, i) => ({ id: `agr-${i}`, ...a })),
    socialProgramCoverages: generateSocialProgramCoverages(cfg).map((s, i) => ({ id: `soc-${i}`, ...s })),
    infrastructures: generateInfrastructures(cfg).map((inf, i) => ({
      id: `infra-${i}`,
      type: inf.type,
      coveragePercent: inf.coveragePercent,
      condition: inf.condition,
    })),
    countries: generateCountries().map((c, i) => ({ id: `country-${i}`, ...c })),
    populationSegments: generatePopulationSegments(cfg).map((p, i) => ({ id: `pop-${i}`, ...p })),
    // Tratados: sin sembrado inicial (contenido nuevo, sept 2026) — una
    // partida nueva siempre arranca sin alianzas, se proponen via
    // TurnInput.proposeTreaties.
    treaties: [],
    laborSegments: generateLaborSegments(cfg).map((s, i) => ({ id: `labor-${i}`, ...s })),
    scienceFields: generateScienceFields().map((f, i) => ({ id: `science-${i}`, ...f })),
  };

  return state;
}

// ── Chequeo de anomalías ─────────────────────────────────────────────────────

interface Anomaly {
  month: string;
  field: string;
  detail: string;
}

function isBadNumber(n: unknown): boolean {
  return typeof n === "number" && (Number.isNaN(n) || !Number.isFinite(n));
}

function checkAnomalies(state: GameState, label: string): Anomaly[] {
  const anomalies: Anomaly[] = [];
  const push = (field: string, detail: string) => anomalies.push({ month: label, field, detail });

  const scalarFields: (keyof GameState)[] = [
    "treasury", "population", "gdp", "povertyRate", "unemploymentRate", "sickRate",
    "crimeRate", "foodSecurity", "educationLevel", "inflation", "lifeExpectancy",
    "sanctionsMultiplier", "tradeBalance", "totalImports", "totalExports",
  ];
  for (const f of scalarFields) {
    const v = state[f];
    if (isBadNumber(v)) push(f, `valor no finito: ${v}`);
  }
  if (state.population <= 0) push("population", `<=0: ${state.population}`);
  if (state.treasury < -1e12) push("treasury", `deficit extremo: ${state.treasury}`);
  for (const pct of ["povertyRate", "unemploymentRate", "crimeRate", "foodSecurity", "educationLevel"] as const) {
    const v = state[pct];
    if (v < -0.01 || v > 100.01) push(pct, `fuera de [0,100]: ${v}`);
  }

  // Catálogos que deben sumar ~100% de participación.
  const catalogSum100: [string, { populationPercent: number }[]][] = [
    ["populationSegments", state.populationSegments],
    ["socialClasses", state.socialClasses],
  ];
  for (const [name, arr] of catalogSum100) {
    const sum = arr.reduce((acc, x) => acc + x.populationPercent, 0);
    if (Math.abs(sum - 100) > 1) push(name, `suma de populationPercent = ${sum.toFixed(2)} (deberia ser ~100)`);
  }

  const laborShareSum = (state.laborSegments ?? []).reduce((acc, s) => acc + s.share, 0);
  if (state.laborSegments?.length && Math.abs(laborShareSum - 100) > 1) {
    push("laborSegments", `suma de share = ${laborShareSum.toFixed(2)} (deberia ser 100)`);
  }
  for (const seg of state.laborSegments ?? []) {
    if (isBadNumber(seg.share) || isBadNumber(seg.protectionCoverage) || isBadNumber(seg.productivity)) {
      push(`laborSegments.${seg.segment}`, `valor no finito (share=${seg.share}, protectionCoverage=${seg.protectionCoverage}, productivity=${seg.productivity})`);
    }
  }

  for (const field of state.scienceFields ?? []) {
    if (isBadNumber(field.outputIndex) || isBadNumber(field.commercializationRate)) {
      push(`scienceFields.${field.field}`, `valor no finito (outputIndex=${field.outputIndex}, commercializationRate=${field.commercializationRate})`);
    }
    if (field.outputIndex < -0.01 || field.outputIndex > 100.01) {
      push(`scienceFields.${field.field}`, `outputIndex fuera de [0,100]: ${field.outputIndex}`);
    }
  }

  for (const m of state.ministries) {
    if (isBadNumber(m.efficiency) || isBadNumber(m.internalCorruption) || isBadNumber(m.budgetPercent)) {
      push(`ministry.${m.key}`, `valor no finito (efficiency=${m.efficiency}, corruption=${m.internalCorruption})`);
    }
  }
  for (const c of state.regimeMetrics ? [state.regimeMetrics] : []) {
    for (const [k, v] of Object.entries(c)) {
      if (isBadNumber(v) || v < -0.01 || v > 100.01) push(`regimeMetrics.${k}`, `fuera de rango: ${v}`);
    }
  }
  for (const seg of state.populationSegments) {
    if (seg.populationPercent < -0.01) push(`populationSegments.${seg.ageGroup}`, `negativo: ${seg.populationPercent}`);
  }

  return anomalies;
}

// ── Loop de simulación ───────────────────────────────────────────────────────

function runSimulation(preset: PresetKey, difficulty: Difficulty, months: number): void {
  const seed = generateSeed();
  let state = buildInitialState(preset, difficulty, seed);
  console.log(`\n═══ Simulando preset=${preset} dificultad=${difficulty} seed=${seed} (${months} meses) ═══`);

  const allAnomalies: Anomaly[] = [];
  const summaryEvery = 6;
  let monthsCompleted = 0;
  let gameOverAt: string | null = null;

  for (let i = 0; i < months; i++) {
    const label = `Y${state.currentYear}M${state.currentMonth}`;
    const rng = createRNG(`${state.seed}-${state.currentYear}-${state.currentMonth}`);
    const input: TurnInput = {};

    let output;
    try {
      output = processTurn(state, input, rng);
    } catch (err) {
      allAnomalies.push({ month: label, field: "processTurn", detail: `EXCEPCION: ${(err as Error).message}\n${(err as Error).stack}` });
      break;
    }

    state = output.newState;
    monthsCompleted++;
    allAnomalies.push(...checkAnomalies(state, label));

    if (monthsCompleted % summaryEvery === 0 || i === months - 1) {
      const seg = (g: string) => state.populationSegments.find((s) => s.ageGroup === g);
      console.log(
        `  ${label}: tesoro=${(state.treasury / 1e9).toFixed(2)}B  PIB=${(state.gdp / 1e9).toFixed(1)}B  ` +
        `pobreza=${state.povertyRate.toFixed(1)}%  desempleo=${state.unemploymentRate.toFixed(1)}%  ` +
        `crimen=${state.crimeRate.toFixed(1)}%  esperanzaVida=${state.lifeExpectancy.toFixed(1)}  ` +
        `inflacion=${state.inflation.toFixed(1)}%  ` +
        `[demog: CHILDREN=${seg("CHILDREN")?.populationPercent.toFixed(1)}%/dr${seg("CHILDREN")?.deathRate.toFixed(1)} ` +
        `WORKING=${seg("WORKING_AGE")?.populationPercent.toFixed(1)}%/dr${seg("WORKING_AGE")?.deathRate.toFixed(1)} ` +
        `ELDERLY=${seg("ELDERLY")?.populationPercent.toFixed(1)}%/dr${seg("ELDERLY")?.deathRate.toFixed(1)} ` +
        `birthRate=${seg("CHILDREN")?.birthRate.toFixed(1)}] saludEff=${state.ministries.find((m) => m.key === "HEALTH")?.efficiency.toFixed(1)}`
      );
    }

    if (output.gameOver) {
      gameOverAt = `${label}: ${output.gameOver.reason ?? JSON.stringify(output.gameOver)}`;
      console.log(`  ⚠️  GAME OVER en ${label}: ${JSON.stringify(output.gameOver)}`);
      break;
    }

    // processTurn (motor puro) NO avanza año/mes — eso lo hace el wrapper
    // app/actions/turn.ts después de llamarlo, y lo persiste aparte del
    // newState devuelto. Replicamos exactamente esa misma lógica aquí para
    // que cada mes use una clave de rng distinta, igual que en producción.
    const monthAdvanced = state.currentMonth + 1;
    state.currentYear = monthAdvanced > 12 ? state.currentYear + 1 : state.currentYear;
    state.currentMonth = monthAdvanced > 12 ? 1 : monthAdvanced;
  }

  console.log(`  Meses completados: ${monthsCompleted}/${months}`);
  if (gameOverAt) console.log(`  Fin de partida: ${gameOverAt}`);
  if (allAnomalies.length === 0) {
    console.log(`  ✅ Sin anomalias detectadas.`);
  } else {
    console.log(`  🐛 ${allAnomalies.length} anomalias detectadas:`);
    // Deduplicar por (field, detail) para no repetir el mismo hallazgo mes a mes
    const seen = new Set<string>();
    for (const a of allAnomalies) {
      const key = `${a.field}::${a.detail}`;
      if (seen.has(key)) continue;
      seen.add(key);
      console.log(`     [${a.month}] ${a.field}: ${a.detail}`);
    }
  }
}

const MONTHS = 36;
runSimulation("estable_democratico", "normal", MONTHS);
runSimulation("crisis_economica", "normal", MONTHS);
runSimulation("post_conflicto", "dificil", MONTHS);
