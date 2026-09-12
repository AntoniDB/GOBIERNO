-- AlterEnum
-- F3.6: nucleo comun de profundizacion del Ministerio de Agricultura.
ALTER TYPE "EventType" ADD VALUE 'DROUGHT';
ALTER TYPE "EventType" ADD VALUE 'CROP_BLIGHT';

ALTER TYPE "ProgramType" ADD VALUE 'SMALLHOLDER_SUPPORT_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'AGRIBUSINESS_MODERNIZATION';
ALTER TYPE "ProgramType" ADD VALUE 'RURAL_INFRASTRUCTURE_PROGRAM';

ALTER TYPE "TradeGoodCategory" ADD VALUE 'AGRICULTURAL_STAPLE';

-- CreateTable
CREATE TABLE "AgricultureSector" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "yield" DOUBLE PRECISION NOT NULL DEFAULT 30,
    "landShare" DOUBLE PRECISION NOT NULL DEFAULT 50,

    CONSTRAINT "AgricultureSector_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgricultureSector_gameId_idx" ON "AgricultureSector"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "AgricultureSector_gameId_sector_key" ON "AgricultureSector"("gameId", "sector");

-- AddForeignKey
ALTER TABLE "AgricultureSector" ADD CONSTRAINT "AgricultureSector_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
