-- AlterEnum
-- F3.3: nucleo comun de profundizacion del Ministerio de Seguridad.
ALTER TYPE "EventType" ADD VALUE 'ORGANIZED_CRIME_ESCALATION';
ALTER TYPE "EventType" ADD VALUE 'PRISON_RIOT';

ALTER TYPE "ProgramType" ADD VALUE 'COMMUNITY_POLICING';
ALTER TYPE "ProgramType" ADD VALUE 'ANTI_TRAFFICKING_TASKFORCE';
ALTER TYPE "ProgramType" ADD VALUE 'PRISON_REFORM';

-- CreateTable
CREATE TABLE "SecurityCategory" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "incidenceRate" DOUBLE PRECISION NOT NULL DEFAULT 30,
    "clearanceRate" DOUBLE PRECISION NOT NULL DEFAULT 40,

    CONSTRAINT "SecurityCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SecurityCategory_gameId_idx" ON "SecurityCategory"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityCategory_gameId_category_key" ON "SecurityCategory"("gameId", "category");

-- AddForeignKey
ALTER TABLE "SecurityCategory" ADD CONSTRAINT "SecurityCategory_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
