// ─── Integridad de siembra para partidas existentes (KNOWN_ISSUES.md #2) ────
// Cada sesion que agrega entidades nuevas al modelo de datos deja las
// partidas existentes sin esos registros. El motor tiene fallbacks (ej: sin
// enfermedades → calculateHealth viejo), pero los valores mostrados no
// reflejan la nueva mecanica hasta sembrarlos.
//
// ensureSeedIntegrity() se llama en cada getGameState() (app/actions/game.ts)
// y siembra lo que falte de forma idempotente y barata: un COUNT por entidad
// antes de escribir nada, sin tocar partidas que ya estan completas.
//
// Reemplaza a scripts/backfill-diseases.ts y scripts/backfill-trade-data.ts
// (ambos borrados) — mismo catalogo, mismo criterio, pero automatico.

import { prisma } from "@/lib/prisma";
import type { Prisma, TradeGoodCategory as PrismaTradeGoodCategory } from "@/generated/prisma/client";
import {
  DISEASE_CATALOG,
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
  getPresetConfig,
} from "@/lib/game-factory";
import type { PresetKey, Difficulty } from "@/lib/game-factory";

/**
 * Siembra en `gameId` cualquier entidad de las capas Salud-3A/3B/F3.1/F3.2
 * que falte. Seguro de llamar en cada carga de partida: si ya existen
 * registros, no hace nada. No lanza si `gameId` no existe (los COUNT
 * devuelven 0 y el fetch de poblacion/preset usa el fallback).
 */
export async function ensureSeedIntegrity(gameId: string): Promise<void> {
  const [diseaseCount, tradeGoodCount, educationLevelCount, economicSectorCount, securityCategoryCount, defenseBranchCount, justiceCaseloadCount, agricultureSectorCount, socialProgramCoverageCount, infrastructureCount, countryCount, populationSegmentCount, laborSegmentCount, scienceFieldCount] = await Promise.all([
    prisma.disease.count({ where: { gameId } }),
    prisma.tradeGood.count({ where: { gameId } }),
    prisma.educationLevel.count({ where: { gameId } }),
    prisma.economicSector.count({ where: { gameId } }),
    prisma.securityCategory.count({ where: { gameId } }),
    prisma.defenseBranch.count({ where: { gameId } }),
    prisma.justiceCaseload.count({ where: { gameId } }),
    prisma.agricultureSector.count({ where: { gameId } }),
    prisma.socialProgramCoverage.count({ where: { gameId } }),
    prisma.infrastructure.count({ where: { gameId } }),
    prisma.country.count({ where: { gameId } }),
    prisma.populationSegment.count({ where: { gameId } }),
    prisma.laborSegment.count({ where: { gameId } }),
    prisma.scienceField.count({ where: { gameId } }),
  ]);

  if (diseaseCount === 0) {
    await seedDiseases(gameId);
  }
  if (countryCount === 0) {
    await seedCountries(gameId);
  }
  if (populationSegmentCount === 0) {
    const game = await prisma.game.findUnique({
      where: { id: gameId },
      select: { preset: true, difficulty: true },
    });
    const preset = (game?.preset as PresetKey) ?? "estable_democratico";
    const difficulty = (game?.difficulty as Difficulty) ?? "normal";
    await seedPopulationSegments(gameId, preset, difficulty);
  }
  if (tradeGoodCount === 0) {
    // Nota (F4.3): seedTradeGoods usa generateTradeGoodsAndFlows, que ya
    // incluye el bien EXPORT de Economía (manufacturas_industriales) — pero
    // esto solo corre si la partida NO tiene ningun trade good (tradeGoodCount
    // === 0). Una partida con los 3 bienes de IMPORT previos a esta sesion
    // (tradeGoodCount === 3) no dispara este bloque y por lo tanto NO recibe
    // el 4to bien nuevo — mismo criterio ya documentado abajo para
    // granos_basicos (F3.6): agregar un bien a un array compartido no
    // implica backfillearlo a partidas que ya tenian ALGUNOS bienes.
    const game = await prisma.game.findUnique({
      where: { id: gameId },
      select: { population: true },
    });
    await seedTradeGoods(gameId, game?.population ?? 10_000_000);
  }
  if (educationLevelCount === 0 || economicSectorCount === 0 || securityCategoryCount === 0 || defenseBranchCount === 0 || justiceCaseloadCount === 0 || agricultureSectorCount === 0 || socialProgramCoverageCount === 0 || infrastructureCount === 0 || laborSegmentCount === 0 || scienceFieldCount === 0) {
    const game = await prisma.game.findUnique({
      where: { id: gameId },
      select: { preset: true, difficulty: true },
    });
    const preset = (game?.preset as PresetKey) ?? "estable_democratico";
    const difficulty = (game?.difficulty as Difficulty) ?? "normal";
    if (educationLevelCount === 0) await seedEducationLevels(gameId, preset, difficulty);
    if (economicSectorCount === 0) await seedEconomicSectors(gameId, preset, difficulty);
    if (securityCategoryCount === 0) await seedSecurityCategories(gameId, preset, difficulty);
    if (defenseBranchCount === 0) await seedDefenseBranches(gameId, preset, difficulty);
    if (justiceCaseloadCount === 0) await seedJusticeCaseloads(gameId, preset, difficulty);
    if (agricultureSectorCount === 0) await seedAgricultureSectors(gameId, preset, difficulty);
    if (socialProgramCoverageCount === 0) await seedSocialProgramCoverages(gameId, preset, difficulty);
    if (laborSegmentCount === 0) await seedLaborSegments(gameId, preset, difficulty);
    if (scienceFieldCount === 0) await seedScienceFields(gameId);
    // Nota: solo siembra el CATALOGO de infraestructura (6 filas). No crea
    // un Ministry row de INFRASTRUCTURE para partidas existentes — eso
    // requeriria tambien un Official nuevo y excede el alcance de este
    // backfill (mismo criterio que la limitacion ya documentada en F3.6
    // sobre granos_basicos). Sin ministerio, las formulas usan su fallback
    // normal (ministryImpact=25, sub-decisiones por defecto).
    if (infrastructureCount === 0) await seedInfrastructures(gameId, preset, difficulty);
  }
  // F4.2/F4.4/F4.6/F4.8/F4.10/F4.12/F4.14: los MINISTRY_DIRECTOR de
  // Economia (24-26), Seguridad (27-29), Educacion (30-32), Defensa
  // (33-35), Desarrollo Social (36-38), Justicia (39-41) y Agricultura
  // (42-43, solo 2, de generateOfficials) tampoco se backfillean aqui —
  // mismo criterio que
  // INFRASTRUCTURE arriba (crear Official nuevos para partidas existentes
  // excede el alcance de este backfill). Sin directores, calculateMinistryEfficiency
  // (ministries.ts) sigue funcionando con su fallback normal (solo el
  // ministro, sin promedio de directores) — mismo comportamiento que
  // cualquier ministerio que nunca tuvo directores.
}

async function seedDiseases(gameId: string): Promise<void> {
  for (const d of DISEASE_CATALOG) {
    const disease = await prisma.disease.create({
      data: {
        gameId,
        name: d.name,
        category: d.category,
        contagionRate: d.contagionRate,
        mortalityRate: d.mortalityRate,
        prevalence: 0,
        prevalenceBase: d.prevalenceBase,
        hasVaccine: d.hasVaccine,
        preventionSensitivity: d.preventionSensitivity,
        monthlyCostPerPatient: d.monthlyCostPerPatient,
        classAffinity: d.classAffinity as unknown as Prisma.InputJsonValue,
      },
    });
    await prisma.diseasePrevalence.create({
      data: { gameId, diseaseId: disease.id, currentPrevalence: 0 },
    });
  }
}

async function seedEducationLevels(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const levels = generateEducationLevels(cfg);
  for (const lvl of levels) {
    await prisma.educationLevel.create({ data: { gameId, ...lvl } });
  }
}

async function seedLaborSegments(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const segments = generateLaborSegments(cfg);
  for (const seg of segments) {
    await prisma.laborSegment.create({ data: { gameId, ...seg } });
  }
}

async function seedScienceFields(gameId: string): Promise<void> {
  const fields = generateScienceFields();
  for (const field of fields) {
    await prisma.scienceField.create({ data: { gameId, ...field } });
  }
}

async function seedEconomicSectors(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const sectors = generateEconomicSectors(cfg);
  for (const sec of sectors) {
    await prisma.economicSector.create({ data: { gameId, ...sec } });
  }
}

async function seedSecurityCategories(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const categories = generateSecurityCategories(cfg);
  for (const cat of categories) {
    await prisma.securityCategory.create({ data: { gameId, ...cat } });
  }
}

async function seedDefenseBranches(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const branches = generateDefenseBranches(cfg);
  for (const branch of branches) {
    await prisma.defenseBranch.create({ data: { gameId, ...branch } });
  }
}

async function seedJusticeCaseloads(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const caseloads = generateJusticeCaseloads(cfg);
  for (const caseload of caseloads) {
    await prisma.justiceCaseload.create({ data: { gameId, ...caseload } });
  }
}

async function seedAgricultureSectors(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const sectors = generateAgricultureSectors(cfg);
  for (const sector of sectors) {
    await prisma.agricultureSector.create({ data: { gameId, ...sector } });
  }
}

async function seedSocialProgramCoverages(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const coverages = generateSocialProgramCoverages(cfg);
  for (const coverage of coverages) {
    await prisma.socialProgramCoverage.create({ data: { gameId, ...coverage } });
  }
}

async function seedCountries(gameId: string): Promise<void> {
  const countries = generateCountries();
  for (const country of countries) {
    await prisma.country.create({ data: { gameId, ...country } });
  }
}

async function seedPopulationSegments(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const segments = generatePopulationSegments(cfg);
  for (const segment of segments) {
    await prisma.populationSegment.create({ data: { gameId, ...segment } });
  }
}

async function seedInfrastructures(
  gameId: string,
  preset: PresetKey,
  difficulty: Difficulty,
): Promise<void> {
  const cfg = getPresetConfig(preset, difficulty);
  const infrastructures = generateInfrastructures(cfg);
  for (const infra of infrastructures) {
    await prisma.infrastructure.create({ data: { gameId, ...infra } });
  }
}

async function seedTradeGoods(gameId: string, population: number): Promise<void> {
  const { goods, flows } = generateTradeGoodsAndFlows(population);
  const tradeGoodIdByKey = new Map<string, string>();

  for (const g of goods) {
    // g.category es `string` en TradeGoodSeed (game-factory.ts), pero la
    // columna de Prisma es el enum TradeGoodCategory — mismo cast que ya usa
    // game.ts/turn.ts al leer en la direccion inversa.
    const created = await prisma.tradeGood.create({
      data: { gameId, ...g, category: g.category as PrismaTradeGoodCategory },
    });
    tradeGoodIdByKey.set(g.key, created.id);
  }

  for (const f of flows) {
    const tradeGoodId = tradeGoodIdByKey.get(f.goodKey);
    if (!tradeGoodId) continue;
    await prisma.tradeFlow.create({
      data: {
        gameId,
        tradeGoodId,
        direction: f.direction,
        monthlyVolume: f.monthlyVolume,
        targetVolume: f.targetVolume,
        unitCost: f.unitCost,
        sanctionsMultiplier: 1.0,
        monthlyCost: f.monthlyCost,
        isActive: true,
      },
    });
  }
}
