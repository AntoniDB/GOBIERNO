-- AlterEnum
-- F3.4: nucleo comun de profundizacion del Ministerio de Defensa.
ALTER TYPE "EventType" ADD VALUE 'GENERAL_DEFECTION';
ALTER TYPE "EventType" ADD VALUE 'EQUIPMENT_CRISIS';

ALTER TYPE "ProgramType" ADD VALUE 'MILITARY_MODERNIZATION';
ALTER TYPE "ProgramType" ADD VALUE 'OFFICER_LOYALTY_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'CIVIC_ACTION_PROGRAM';

-- CreateTable
CREATE TABLE "DefenseBranch" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "readiness" DOUBLE PRECISION NOT NULL DEFAULT 35,
    "loyalty" DOUBLE PRECISION NOT NULL DEFAULT 40,

    CONSTRAINT "DefenseBranch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DefenseBranch_gameId_idx" ON "DefenseBranch"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "DefenseBranch_gameId_branch_key" ON "DefenseBranch"("gameId", "branch");

-- AddForeignKey
ALTER TABLE "DefenseBranch" ADD CONSTRAINT "DefenseBranch_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
