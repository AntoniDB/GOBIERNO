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
import {
  DISEASE_CATALOG,
  generateTradeGoodsAndFlows,
  generateEducationLevels,
  getPresetConfig,
} from "@/lib/game-factory";
import type { PresetKey, Difficulty } from "@/lib/game-factory";

/**
 * Siembra en `gameId` cualquier entidad de las capas Salud-3A/3B/F3.1 que
 * falte. Seguro de llamar en cada carga de partida: si ya existen
 * registros, no hace nada. No lanza si `gameId` no existe (los COUNT
 * devuelven 0 y el fetch de poblacion/preset usa el fallback).
 */
export async function ensureSeedIntegrity(gameId: string): Promise<void> {
  const [diseaseCount, tradeGoodCount, educationLevelCount] = await Promise.all([
    prisma.disease.count({ where: { gameId } }),
    prisma.tradeGood.count({ where: { gameId } }),
    prisma.educationLevel.count({ where: { gameId } }),
  ]);

  if (diseaseCount === 0) {
    await seedDiseases(gameId);
  }
  if (tradeGoodCount === 0) {
    const game = await prisma.game.findUnique({
      where: { id: gameId },
      select: { population: true },
    });
    await seedTradeGoods(gameId, game?.population ?? 10_000_000);
  }
  if (educationLevelCount === 0) {
    const game = await prisma.game.findUnique({
      where: { id: gameId },
      select: { preset: true, difficulty: true },
    });
    await seedEducationLevels(
      gameId,
      (game?.preset as PresetKey) ?? "estable_democratico",
      (game?.difficulty as Difficulty) ?? "normal",
    );
  }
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
        classAffinity: d.classAffinity as Record<string, unknown>,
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

async function seedTradeGoods(gameId: string, population: number): Promise<void> {
  const { goods, flows } = generateTradeGoodsAndFlows(population);
  const tradeGoodIdByKey = new Map<string, string>();

  for (const g of goods) {
    const created = await prisma.tradeGood.create({ data: { gameId, ...g } });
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
