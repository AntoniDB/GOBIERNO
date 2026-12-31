-- AlterEnum
-- Trabajo: nucleo comun de profundizacion (F5.3 -> nucleo comun completo).
-- Con Postgres <12 cada valor de enum necesita su propia sentencia.
ALTER TYPE "EventType" ADD VALUE 'LABOR_STRIKE_WAVE';
ALTER TYPE "EventType" ADD VALUE 'INFORMALITY_SURGE';

ALTER TYPE "ProgramType" ADD VALUE 'FORMALIZATION_INCENTIVE_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'UNEMPLOYMENT_INSURANCE_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'VOCATIONAL_TRAINING_PROGRAM';

-- CreateTable
CREATE TABLE "LaborSegment" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "segment" TEXT NOT NULL,
    "share" DOUBLE PRECISION NOT NULL DEFAULT 60,
    "protectionCoverage" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "productivity" DOUBLE PRECISION NOT NULL DEFAULT 50,

    CONSTRAINT "LaborSegment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LaborSegment_gameId_idx" ON "LaborSegment"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "LaborSegment_gameId_segment_key" ON "LaborSegment"("gameId", "segment");

-- AddForeignKey
ALTER TABLE "LaborSegment" ADD CONSTRAINT "LaborSegment_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
