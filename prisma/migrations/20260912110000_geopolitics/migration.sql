-- AlterEnum
-- F5.2: segunda sesion de Fase 5. Conecta sanctionsMultiplier (ya existia
-- como campo de GameState con un TODO explicito) al regimen politico real,
-- y siembra el catalogo Country (ya en el esquema desde el inicio del
-- proyecto, sin seed ni logica).
ALTER TYPE "EventType" ADD VALUE 'DIPLOMATIC_ISOLATION';

-- AlterTable
-- Alinea el default de relationStatus con la convencion en mayusculas del
-- resto de catalogos (ALLY/NEUTRAL/HOSTILE). Sin impacto en datos: ningun
-- Country existia sembrado antes de esta sesion.
ALTER TABLE "Country" ALTER COLUMN "relationStatus" SET DEFAULT 'NEUTRAL';
