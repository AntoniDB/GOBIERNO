-- AlterTable
-- F1.1: los programas dejan de ser implicitamente de Salud. Default HEALTH
-- para que las filas existentes (todas de Salud hasta hoy) queden correctas
-- sin backfill manual.
ALTER TABLE "MinistryProgram" ADD COLUMN     "ministryKey" TEXT NOT NULL DEFAULT 'HEALTH';

-- CreateIndex
CREATE INDEX "MinistryProgram_gameId_ministryKey_idx" ON "MinistryProgram"("gameId", "ministryKey");
