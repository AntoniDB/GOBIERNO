-- AlterEnum
-- F3.1: nucleo comun de profundizacion del Ministerio de Educacion.
-- Con Postgres <12 cada valor de enum necesita su propia sentencia.
ALTER TYPE "EventType" ADD VALUE 'TEACHER_STRIKE';
ALTER TYPE "EventType" ADD VALUE 'BRAIN_DRAIN';

ALTER TYPE "ProgramType" ADD VALUE 'SCHOLARSHIP_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'LITERACY_CAMPAIGN';
ALTER TYPE "ProgramType" ADD VALUE 'TEACHER_TRAINING';

-- CreateTable
CREATE TABLE "EducationLevel" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "enrollmentRate" DOUBLE PRECISION NOT NULL DEFAULT 70,
    "dropoutRate" DOUBLE PRECISION NOT NULL DEFAULT 12,
    "completionRate" DOUBLE PRECISION NOT NULL DEFAULT 60,
    "qualityIndex" DOUBLE PRECISION NOT NULL DEFAULT 50,

    CONSTRAINT "EducationLevel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EducationLevel_gameId_idx" ON "EducationLevel"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "EducationLevel_gameId_level_key" ON "EducationLevel"("gameId", "level");

-- AddForeignKey
ALTER TABLE "EducationLevel" ADD CONSTRAINT "EducationLevel_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
