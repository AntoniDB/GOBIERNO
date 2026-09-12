-- AlterEnum
-- F3.5: nucleo comun de profundizacion del Ministerio de Justicia.
ALTER TYPE "EventType" ADD VALUE 'JUDICIAL_BACKLOG_CRISIS';
ALTER TYPE "EventType" ADD VALUE 'IMPUNITY_SCANDAL';

ALTER TYPE "ProgramType" ADD VALUE 'ANTI_CORRUPTION_TASKFORCE';
ALTER TYPE "ProgramType" ADD VALUE 'FAST_TRACK_COURTS';
ALTER TYPE "ProgramType" ADD VALUE 'JUDICIAL_TRAINING_PROGRAM';

-- CreateTable
CREATE TABLE "JusticeCaseload" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "caseType" TEXT NOT NULL,
    "backlogRate" DOUBLE PRECISION NOT NULL DEFAULT 40,
    "convictionRate" DOUBLE PRECISION NOT NULL DEFAULT 35,

    CONSTRAINT "JusticeCaseload_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JusticeCaseload_gameId_idx" ON "JusticeCaseload"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "JusticeCaseload_gameId_caseType_key" ON "JusticeCaseload"("gameId", "caseType");

-- AddForeignKey
ALTER TABLE "JusticeCaseload" ADD CONSTRAINT "JusticeCaseload_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
