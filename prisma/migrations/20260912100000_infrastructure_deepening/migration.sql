-- AlterEnum
-- F5.1: primera sesion de Fase 5. Siembra el ministerio INFRASTRUCTURE
-- (ya existia en el enum MinistryKey desde el esquema original) y su
-- catalogo (modelo Infrastructure, ya existia sin usar).
ALTER TYPE "EventType" ADD VALUE 'INFRASTRUCTURE_COLLAPSE';
ALTER TYPE "EventType" ADD VALUE 'BLACKOUT_CRISIS';

ALTER TYPE "ProgramType" ADD VALUE 'RURAL_ELECTRIFICATION_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'BROADBAND_EXPANSION_PROGRAM';
ALTER TYPE "ProgramType" ADD VALUE 'INFRASTRUCTURE_MAINTENANCE_PROGRAM';

-- CreateIndex
-- La tabla Infrastructure ya existia sin restriccion de unicidad; se
-- agrega para soportar upsert por (gameId, type), mismo patron que el
-- resto de catalogos de ministerio.
CREATE UNIQUE INDEX "Infrastructure_gameId_type_key" ON "Infrastructure"("gameId", "type");
