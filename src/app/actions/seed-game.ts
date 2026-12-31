// @ts-nocheck — Capa de persistencia: crea partida completa.
// Sin "use server" a propósito: `crearPartidaAction` recibe el `userId` por parámetro y no comprueba la
// sesión, así que no debe poder invocarse desde el navegador. La acción pública y autenticada es
// `createGame` (actions/game.ts), que la llama desde el servidor con el usuario de la sesión.

import type { PrismaClient } from "@/generated/prisma/client";
import type { PresetKey, Difficulty } from "@/lib/game-factory";
import { DISEASE_CATALOG, TRADE_GOOD_CATALOG } from "@/lib/seed-catalogs";
import { defaultTradeFlowParams } from "@/lib/engine/trade";
import { scaleLawCost } from "@/lib/engine/cost-scale";
import { initialDiseasePrevalence } from "@/lib/engine/diseases";
import { SEED_VERSION } from "@/lib/seed-integrity";
import { BALANCE } from "@/lib/balance";
import {
  generateSeed,
  getPresetConfig,
  generateParties,
  generateOfficials,
  generateMinistries,
  initialMinistryBudgetTotal,
  generateSocialClasses,
  generateMedia,
  generateRegions,
  nombreAleatorio,
  LAW_CATALOG,
  generateTradeGoodsAndFlows,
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
} from "@/lib/game-factory";

export async function createInitialGame(
  prismaClient: PrismaClient,
  params: {
    countryName: string;
    preset: PresetKey;
    difficulty: Difficulty;
    userId: string;
  },
  crypto: typeof import("crypto")
) {
  const cfg = getPresetConfig(params.preset, params.difficulty);
  const seed = generateSeed();

  // ── Crear partida ──────────────────────────────────────────────────────
  const game = await prismaClient.game.create({
    data: {
      userId: params.userId,
      countryName: params.countryName,
      currentYear: 1,
      currentMonth: 0,
      status: "ACTIVE",
      seed,
      preset: params.preset,
      difficulty: params.difficulty,
      treasury: cfg.treasury,
      population: cfg.population,
      // Nace ya con las migraciones de datos de siembra aplicadas (lib/seed-integrity.ts)
      seedVersion: SEED_VERSION,
    },
  });

  const gameId = game.id;

  // ── Partidos ───────────────────────────────────────────────────────────
  const partyData = generateParties();
  const parties = [];
  for (const p of partyData) {
    const party = await prismaClient.party.create({
      data: { gameId, name: p.name, ideology: p.ideology, popularity: p.popularity, seatsLower: p.seatsLower, seatsUpper: p.seatsUpper },
    });
    parties.push(party);
  }

  // ── Funcionarios ──────────────────────────────────────────────────────
  const officialData = generateOfficials(cfg.initialCorruption);
  const officials = [];
  for (const o of officialData) {
    const off = await prismaClient.official.create({
      data: {
        gameId, name: o.name, role: o.role,
        ideology: o.ideology,
        loyalty: o.loyalty, ambition: o.ambition, wealth: o.wealth,
        corruption: o.corruption, skill: o.skill, reputation: o.reputation,
        partyId: o.partyId !== undefined ? parties[o.partyId]?.id : null,
        specialty: (o as Record<string, unknown>).specialty as string ?? null,
      },
    });
    officials.push(off);
  }

  // ── Lideres de partido ────────────────────────────────────────────────
  for (let i = 0; i < 5; i++) {
    const lider = await prismaClient.official.create({
      data: {
        gameId, name: nombreAleatorio(20 + i), role: "POLITICAL_LEADER", partyId: parties[i].id,
        ideology: partyData[i].ideology,
        loyalty: 75 + Math.floor(Math.random() * 20),
        ambition: 35 + Math.floor(Math.random() * 30),
        wealth: 120000 + Math.floor(Math.random() * 200000),
        corruption: Math.min(100, Math.max(1, Math.round(cfg.initialCorruption * 0.7))),
        skill: 60 + Math.floor(Math.random() * 20),
        reputation: 50 + Math.floor(Math.random() * 20),
      },
    });
    await prismaClient.party.update({
      where: { id: parties[i].id },
      data: { leaderOfficialId: lider.id },
    });
  }

  // ── Ministerios ───────────────────────────────────────────────────────
  // Presupuestos que suman 100% menos los gastos fijos de arranque (Contraloría y
  // sueldos: lideres de partido y contralor se crean abajo), para que el primer
  // mes cierre en equilibrio y no en deficit estructural.
  const activeOfficials = officials.length + 5 + 1;
  const ministryData = generateMinistries(initialMinistryBudgetTotal(cfg.population, activeOfficials));

  // ministryData[0..7] → officials[0..7]; ministryData[8..] → officials[18..]
  // F4.2 agrego 3 MINISTRY_DIRECTOR de Economia en officials[24..26], F4.4
  // agrego 3 mas de Seguridad en officials[27..29], F4.6 agrego 3 mas de
  // Educacion en officials[30..32], F4.8 agrego 3 mas de Defensa en
  // officials[33..35], F4.10 agrego 3 mas de Desarrollo Social en
  // officials[36..38], F4.12 agrego 3 mas de Justicia en officials[39..41],
  // F4.14 agrego SOLO 2 mas de Agricultura en officials[42..43] — ninguno
  // afecta este mapeo (no agregan MINISTER nuevos), se vinculan aparte mas
  // abajo, igual que los directores de Salud.
  const ministerOfficialIndexFor = (ministryIndex: number): number =>
    ministryIndex < 8 ? ministryIndex : 18 + (ministryIndex - 8);
  for (let i = 0; i < ministryData.length; i++) {
    const m = ministryData[i];
    const ministerOfficial = officials[ministerOfficialIndexFor(i)];
    await prismaClient.ministry.create({
      data: {
        gameId, key: m.key, budgetPercent: m.budgetPercent,
        ministerOfficialId: ministerOfficial.id,
        subDecisions: m.subDecisions,
        efficiency: 55, internalCorruption: Math.round(cfg.initialCorruption * 0.8),
      },
    });
  }

  // Vincular directores del Ministerio de Salud (MINISTRY_DIRECTOR, indices 15-17)
  const healthMinistry = await prismaClient.ministry.findFirst({
    where: { gameId, key: "HEALTH" },
  });
  if (healthMinistry) {
    for (let d = 15; d <= 17; d++) {
      if (officials[d]) {
        await prismaClient.official.update({
          where: { id: officials[d].id },
          data: { ministryId: healthMinistry.id },
        });
      }
    }
  }

  // Vincular directores del Ministerio de Economía (F4.1, MINISTRY_DIRECTOR,
  // indices 24-26 — mismo patron que Salud arriba).
  const economyMinistry = await prismaClient.ministry.findFirst({
    where: { gameId, key: "ECONOMY" },
  });
  if (economyMinistry) {
    for (let d = 24; d <= 26; d++) {
      if (officials[d]) {
        await prismaClient.official.update({
          where: { id: officials[d].id },
          data: { ministryId: economyMinistry.id },
        });
      }
    }
  }

  // Vincular directores del Ministerio de Seguridad (F4.4, MINISTRY_DIRECTOR,
  // indices 27-29 — mismo patron que Economia arriba).
  const securityMinistry = await prismaClient.ministry.findFirst({
    where: { gameId, key: "SECURITY" },
  });
  if (securityMinistry) {
    for (let d = 27; d <= 29; d++) {
      if (officials[d]) {
        await prismaClient.official.update({
          where: { id: officials[d].id },
          data: { ministryId: securityMinistry.id },
        });
      }
    }
  }

  // Vincular directores del Ministerio de Educación (F4.6, MINISTRY_DIRECTOR,
  // indices 30-32 — mismo patron que Economia/Seguridad arriba).
  const educationMinistry = await prismaClient.ministry.findFirst({
    where: { gameId, key: "EDUCATION" },
  });
  if (educationMinistry) {
    for (let d = 30; d <= 32; d++) {
      if (officials[d]) {
        await prismaClient.official.update({
          where: { id: officials[d].id },
          data: { ministryId: educationMinistry.id },
        });
      }
    }
  }

  // Vincular directores del Ministerio de Defensa (F4.8, MINISTRY_DIRECTOR,
  // indices 33-35 — mismo patron que Economia/Seguridad/Educacion arriba).
  const defenseMinistry = await prismaClient.ministry.findFirst({
    where: { gameId, key: "DEFENSE" },
  });
  if (defenseMinistry) {
    for (let d = 33; d <= 35; d++) {
      if (officials[d]) {
        await prismaClient.official.update({
          where: { id: officials[d].id },
          data: { ministryId: defenseMinistry.id },
        });
      }
    }
  }

  // Vincular directores del Ministerio de Desarrollo Social (F4.10,
  // MINISTRY_DIRECTOR, indices 36-38 — mismo patron que los 4 anteriores).
  const socialDevMinistry = await prismaClient.ministry.findFirst({
    where: { gameId, key: "SOCIAL_DEVELOPMENT" },
  });
  if (socialDevMinistry) {
    for (let d = 36; d <= 38; d++) {
      if (officials[d]) {
        await prismaClient.official.update({
          where: { id: officials[d].id },
          data: { ministryId: socialDevMinistry.id },
        });
      }
    }
  }

  // Vincular directores del Ministerio de Justicia (F4.12, MINISTRY_DIRECTOR,
  // indices 39-41 — mismo patron que los 5 anteriores).
  const justiceMinistry = await prismaClient.ministry.findFirst({
    where: { gameId, key: "JUSTICE" },
  });
  if (justiceMinistry) {
    for (let d = 39; d <= 41; d++) {
      if (officials[d]) {
        await prismaClient.official.update({
          where: { id: officials[d].id },
          data: { ministryId: justiceMinistry.id },
        });
      }
    }
  }

  // Vincular directores del Ministerio de Agricultura (F4.14,
  // MINISTRY_DIRECTOR, indices 42-43 — SOLO 2, ver comentario en
  // generateOfficials). Cierra los 7 ministerios de Fase 3 con directores.
  const agricultureMinistry = await prismaClient.ministry.findFirst({
    where: { gameId, key: "AGRICULTURE" },
  });
  if (agricultureMinistry) {
    for (let d = 42; d <= 43; d++) {
      if (officials[d]) {
        await prismaClient.official.update({
          where: { id: officials[d].id },
          data: { ministryId: agricultureMinistry.id },
        });
      }
    }
  }

  // ── Regiones ──────────────────────────────────────────────────────────
  const regionData = generateRegions(params.preset, cfg.population);
  for (const r of regionData) {
    await prismaClient.region.create({
      data: {
        gameId,
        name: r.name,
        type: r.type,
        populationPercent: r.populationPercent,
        povertyRate: r.povertyRate,
        infrastructureLevel: r.infrastructureLevel,
        accessModifier: r.accessModifier,
        povertyModifier: r.povertyModifier,
        healthCoverage: r.healthCoverage as Record<string, unknown>,
      },
    });
  }

  // ── Contraloria General ───────────────────────────────────────────────
  const contralor = await prismaClient.official.create({
    data: {
      gameId, name: nombreAleatorio(25), role: "COMPTROLLER",
      ideology: { economic: 0, social: 20, authority: 0 },
      loyalty: 60, ambition: 20, wealth: 60000,
      corruption: Math.min(100, Math.max(1, Math.round(cfg.initialCorruption * 0.3))),
      skill: 75, reputation: 70,
    },
  });
  await prismaClient.organism.create({
    data: {
      gameId, type: "COMPTROLLER",
      name: "Contraloria General de la Republica",
      monthlyBudget: scaleLawCost(BALANCE.INITIAL_COMPTROLLER_BUDGET, cfg.population), staff: 30, effectiveness: 40,
      autonomyLevel: cfg.regimeMetrics.transparency > 50 ? 70 : 40,
      headOfficialId: contralor.id,
    },
  });

  // ── Senadores ─────────────────────────────────────────────────────────
  const distEscaños = [5, 6, 3, 2, 2];
  const distAlta = [2, 2, 1, 0, 0];
  let senIdx = 0;
  for (let p = 0; p < 5; p++) {
    for (let s = 0; s < distEscaños[p]; s++) {
      await prismaClient.senator.create({
        data: {
          gameId, partyId: parties[p].id, name: nombreAleatorio(30 + senIdx),
          personalIdeology: partyData[p].ideology,
          chamber: "LOWER", loyalty: 50 + Math.floor(Math.random() * 40),
        },
      });
      senIdx++;
    }
    for (let s = 0; s < distAlta[p]; s++) {
      await prismaClient.senator.create({
        data: {
          gameId, partyId: parties[p].id, name: nombreAleatorio(50 + senIdx),
          personalIdeology: partyData[p].ideology,
          chamber: "UPPER", loyalty: 55 + Math.floor(Math.random() * 35),
        },
      });
      senIdx++;
    }
  }

  // ── Catalogo de enfermedades ──────────────────────────────────────────
  for (const d of DISEASE_CATALOG) {
    const disease = await prismaClient.disease.create({
      data: {
        gameId,
        name: d.name,
        category: d.category,
        contagionRate: d.contagionRate,
        mortalityRate: d.mortalityRate,
        prevalence: initialDiseasePrevalence(d),
        prevalenceBase: d.prevalenceBase,
        hasVaccine: d.hasVaccine,
        preventionSensitivity: d.preventionSensitivity,
        monthlyCostPerPatient: d.monthlyCostPerPatient,
        classAffinity: d.classAffinity as Record<string, unknown>,
      },
    });
    // Prevalencia inicial = equilibrio con la eficiencia inicial de Salud (no 0:
    // sembrar en 0 generaba una rampa artificial del sickRate durante años)
    await prismaClient.diseasePrevalence.create({
      data: {
        gameId,
        diseaseId: disease.id,
        currentPrevalence: initialDiseasePrevalence(d),
      },
    });
  }

  // ── Catalogo de leyes ─────────────────────────────────────────────────
  // Leyes son globales (sin gameId). La seed ya las crea; creamos solo si faltan.
  for (const ley of LAW_CATALOG) {
    try {
      await prismaClient.lawCatalog.create({ data: ley });
    } catch {
      // Ya existe (unique constraint), ignorar
    }
  }

  // ── Clases sociales ───────────────────────────────────────────────────
  const socialClassData = generateSocialClasses(cfg);
  for (const c of socialClassData) {
    await prismaClient.socialClass.create({ data: { gameId, ...c } });
  }

  // ── Medios ────────────────────────────────────────────────────────────
  const mediaData = generateMedia();
  for (const m of mediaData) {
    await prismaClient.media.create({ data: { gameId, ...m } });
  }

  // ── Niveles educativos (F3.1) ────────────────────────────────────────
  const educationLevelData = generateEducationLevels(cfg);
  for (const lvl of educationLevelData) {
    await prismaClient.educationLevel.create({ data: { gameId, ...lvl } });
  }

  // ── Sectores económicos (F3.2) ───────────────────────────────────────
  const economicSectorData = generateEconomicSectors(cfg);
  for (const sec of economicSectorData) {
    await prismaClient.economicSector.create({ data: { gameId, ...sec } });
  }

  // ── Categorías de crimen (F3.3) ──────────────────────────────────────
  const securityCategoryData = generateSecurityCategories(cfg);
  for (const cat of securityCategoryData) {
    await prismaClient.securityCategory.create({ data: { gameId, ...cat } });
  }

  // ── Ramas militares (F3.4) ───────────────────────────────────────────
  const defenseBranchData = generateDefenseBranches(cfg);
  for (const branch of defenseBranchData) {
    await prismaClient.defenseBranch.create({ data: { gameId, ...branch } });
  }

  // ── Tipos de caso judicial (F3.5) ─────────────────────────────────────
  const justiceCaseloadData = generateJusticeCaseloads(cfg);
  for (const caseload of justiceCaseloadData) {
    await prismaClient.justiceCaseload.create({ data: { gameId, ...caseload } });
  }

  // ── Sectores agrícolas (F3.6) ─────────────────────────────────────────
  const agricultureSectorData = generateAgricultureSectors(cfg);
  for (const sector of agricultureSectorData) {
    await prismaClient.agricultureSector.create({ data: { gameId, ...sector } });
  }

  // ── Cobertura de programas sociales (F3.7) ────────────────────────────
  const socialProgramCoverageData = generateSocialProgramCoverages(cfg);
  for (const coverage of socialProgramCoverageData) {
    await prismaClient.socialProgramCoverage.create({ data: { gameId, ...coverage } });
  }

  // ── Catálogo de infraestructura (F5.1) ────────────────────────────────
  const infrastructureData = generateInfrastructures(cfg);
  for (const infra of infrastructureData) {
    await prismaClient.infrastructure.create({ data: { gameId, ...infra } });
  }

  // ── Países vecinos (F5.2) ──────────────────────────────────────────────
  const countryData = generateCountries();
  for (const country of countryData) {
    await prismaClient.country.create({ data: { gameId, ...country } });
  }

  // ── Tramos etarios — demografía detallada (PHASE2.md §6) ───────────────
  const populationSegmentData = generatePopulationSegments(cfg);
  for (const segment of populationSegmentData) {
    await prismaClient.populationSegment.create({ data: { gameId, ...segment } });
  }

  // ── Segmentos del mercado laboral — núcleo común de Trabajo ───────────
  const laborSegmentData = generateLaborSegments(cfg);
  for (const segment of laborSegmentData) {
    await prismaClient.laborSegment.create({ data: { gameId, ...segment } });
  }

  // ── Campos de investigación — núcleo común de Ciencia y Tecnología ────
  const scienceFieldData = generateScienceFields();
  for (const field of scienceFieldData) {
    await prismaClient.scienceField.create({ data: { gameId, ...field } });
  }

  // ── Metricas de regimen iniciales ─────────────────────────────────────
  await prismaClient.regimeMetrics.create({
    data: { gameId, ...cfg.regimeMetrics },
  });

  // Snapshot inicial eliminado intencionalmente (año 1 mes 0 = currentMonth 0 rompía idempotencia).
  // El primer advanceMonth crea el snapshot del mes 0 como parte del flujo normal.

  // ── Bienes comerciables y flujos iniciales (Salud-3B-i) ──────────────
  for (const good of TRADE_GOOD_CATALOG) {
    const tradeGood = await prismaClient.tradeGood.create({
      data: {
        gameId,
        key: good.key,
        category: good.category,
        name: good.name,
        description: good.description,
        baseCostPerUnit: good.baseCostPerUnit,
        unitDescription: good.unitDescription,
        demandPerCapita: good.demandPerCapita,
      },
    });

    // Flujo por defecto del catálogo: importaciones (70 % genéricos / 30 % marca, granos al 60 %) y el flujo de exportación en 0
    const flow = defaultTradeFlowParams(cfg.population, good);
    await prismaClient.tradeFlow.create({
      data: {
        gameId,
        tradeGoodId: tradeGood.id,
        direction: good.direction ?? "IMPORT",
        monthlyVolume: flow.volume,
        targetVolume: flow.volume,
        unitCost: flow.unitCost,
        sanctionsMultiplier: 1.0,
        monthlyCost: flow.monthlyCost,
        isActive: true,
      },
    });
  }

  return gameId;
}

/**
 * Crea una partida completa usando la fabrica de juegos.
 * Server Action exportada para el wizard de nueva partida.
 */
export async function crearPartidaAction(
  params: {
    countryName: string;
    preset: PresetKey;
    difficulty: Difficulty;
  },
  userId: string
): Promise<string> {
  const { prisma } = await import("@/lib/prisma");
  const crypto = await import("crypto");
  return createInitialGame(prisma, { ...params, userId }, crypto);
}
