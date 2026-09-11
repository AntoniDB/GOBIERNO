-- AlterEnum
-- F3.2: nucleo comun de profundizacion del Ministerio de Economia.
ALTER TYPE "EventType" ADD VALUE 'CAPITAL_FLIGHT';
ALTER TYPE "EventType" ADD VALUE 'BANK_RUN';

ALTER TYPE "ProgramType" ADD VALUE 'EMPLOYMENT_PLAN';
ALTER TYPE "ProgramType" ADD VALUE 'SME_CREDIT';
ALTER TYPE "ProgramType" ADD VALUE 'EXPORT_PROMOTION';

-- CreateTable
CREATE TABLE "EconomicSector" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "productivity" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "outputShare" DOUBLE PRECISION NOT NULL DEFAULT 33.33,

    CONSTRAINT "EconomicSector_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EconomicSector_gameId_idx" ON "EconomicSector"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "EconomicSector_gameId_sector_key" ON "EconomicSector"("gameId", "sector");

-- AddForeignKey
ALTER TABLE "EconomicSector" ADD CONSTRAINT "EconomicSector_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
