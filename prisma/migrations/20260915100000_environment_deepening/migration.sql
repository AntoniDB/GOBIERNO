-- AlterEnum
-- Ambiente: nucleo comun de profundizacion (F5.3 -> nucleo comun completo).
-- Con Postgres <12 cada valor de enum necesita su propia sentencia.
ALTER TYPE "EventType" ADD VALUE 'WATER_CONTAMINATION_CRISIS';

ALTER TYPE "ProgramType" ADD VALUE 'AIR_QUALITY_MONITORING_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'WATER_TREATMENT_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'REFORESTATION_PROGRAM';

-- CreateTable
CREATE TABLE "PollutionSource" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "pollutionLevel" DOUBLE PRECISION NOT NULL DEFAULT 40,

    CONSTRAINT "PollutionSource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PollutionSource_gameId_idx" ON "PollutionSource"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "PollutionSource_gameId_source_key" ON "PollutionSource"("gameId", "source");

-- AddForeignKey
ALTER TABLE "PollutionSource" ADD CONSTRAINT "PollutionSource_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
