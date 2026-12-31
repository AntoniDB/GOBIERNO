// @ts-nocheck — Capa de persistencia: mapeo entre tipos planos del motor y Prisma 7.
// Los tipos estrictos de JSON/enums de Prisma 7 son incompatibles con objetos planos.
"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import {
  findDecisionOption,
  applyDecisionOptionEffects,
} from "@/lib/engine/crisis-decisions";
import type { RegimeMetricsState } from "@/lib/engine/types";

/**
 * Resuelve una decision bloqueante (F2.1): aplica los efectos de la opcion
 * elegida de inmediato (no avanza el mes — eso sigue siendo advanceMonth) y
 * marca la decision como resuelta para que advanceMonth vuelva a aceptar
 * avanzar. Server Action independiente: no pasa por processTurn.
 */
export async function resolvePendingDecision(
  gameId: string,
  decisionId: string,
  optionKey: string,
): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Sesion no encontrada");

  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { userId: true, treasury: true },
  });
  if (!game || game.userId !== session.user.id) {
    throw new Error("No tienes acceso a esta partida.");
  }

  const decision = await prisma.pendingDecision.findUnique({
    where: { id: decisionId },
  });
  if (!decision || decision.gameId !== gameId) {
    throw new Error("Decision no encontrada.");
  }
  if (decision.resolvedAt) {
    // Ya resuelta (doble click / reintento) — idempotente, no reaplicar efectos.
    return;
  }

  const option = findDecisionOption(decision.decisionKey, optionKey);
  if (!option) {
    throw new Error("Opcion invalida para esta decision.");
  }

  const latestMetrics = await prisma.regimeMetrics.findFirst({
    where: { gameId },
    orderBy: { updatedAt: "desc" },
  });
  if (!latestMetrics) {
    throw new Error("No se encontraron metricas de regimen para esta partida.");
  }

  const currentMetrics: RegimeMetricsState = {
    powerConcentration: latestMetrics.powerConcentration,
    pressFreedom: latestMetrics.pressFreedom,
    judicialIndependence: latestMetrics.judicialIndependence,
    politicalPluralism: latestMetrics.politicalPluralism,
    civilLiberties: latestMetrics.civilLiberties,
    transparency: latestMetrics.transparency,
    militarySubordination: latestMetrics.militarySubordination,
  };

  const { regimeMetrics: newMetrics, treasury: newTreasury } =
    applyDecisionOptionEffects(currentMetrics, game.treasury, option);

  await prisma.$transaction([
    prisma.game.update({
      where: { id: gameId },
      data: { treasury: newTreasury },
    }),
    prisma.regimeMetrics.update({
      where: { id: latestMetrics.id },
      data: newMetrics,
    }),
    prisma.pendingDecision.update({
      where: { id: decisionId },
      data: { resolvedAt: new Date(), chosenOptionKey: optionKey },
    }),
  ]);
}
