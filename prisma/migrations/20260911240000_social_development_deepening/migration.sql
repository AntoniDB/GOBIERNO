-- AlterEnum
-- F3.7: nucleo comun de profundizacion del Ministerio de Desarrollo Social.
-- Septimo y ultimo ministerio de la Fase 3.
ALTER TYPE "EventType" ADD VALUE 'WELFARE_FRAUD_SCANDAL';
ALTER TYPE "EventType" ADD VALUE 'MARGINALIZED_GROUP_PROTEST';

ALTER TYPE "ProgramType" ADD VALUE 'CHILD_WELFARE_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'ELDERLY_PENSION_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'WOMEN_EMPOWERMENT_PROGRAM';

-- CreateTable
CREATE TABLE "SocialProgramCoverage" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "coverageRate" DOUBLE PRECISION NOT NULL DEFAULT 30,
    "effectivenessRate" DOUBLE PRECISION NOT NULL DEFAULT 35,

    CONSTRAINT "SocialProgramCoverage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SocialProgramCoverage_gameId_idx" ON "SocialProgramCoverage"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialProgramCoverage_gameId_group_key" ON "SocialProgramCoverage"("gameId", "group");

-- AddForeignKey
ALTER TABLE "SocialProgramCoverage" ADD CONSTRAINT "SocialProgramCoverage_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
