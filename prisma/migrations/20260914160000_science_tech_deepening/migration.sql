-- AlterEnum
-- Ciencia y Tecnologia: nucleo comun de profundizacion (F5.3 -> nucleo comun completo).
-- Con Postgres <12 cada valor de enum necesita su propia sentencia.
ALTER TYPE "EventType" ADD VALUE 'RESEARCH_STAGNATION';
ALTER TYPE "EventType" ADD VALUE 'PATENT_FRAUD_SCANDAL';

ALTER TYPE "ProgramType" ADD VALUE 'RESEARCH_GRANTS_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'TECH_TRANSFER_OFFICE_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'INTERNATIONAL_COLLABORATION_PROGRAM';

-- CreateTable
CREATE TABLE "ScienceField" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "outputIndex" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "commercializationRate" DOUBLE PRECISION NOT NULL DEFAULT 15,

    CONSTRAINT "ScienceField_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScienceField_gameId_idx" ON "ScienceField"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "ScienceField_gameId_field_key" ON "ScienceField"("gameId", "field");

-- AddForeignKey
ALTER TABLE "ScienceField" ADD CONSTRAINT "ScienceField_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
