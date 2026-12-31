-- AlterEnum: negociación de acuerdos de libre comercio (Fase 4, entrega C)
ALTER TYPE "LRDecisionType" ADD VALUE IF NOT EXISTS 'FREE_TRADE_AGREEMENT';

-- AlterTable: inversión extranjera acumulada (índice, 100 = inicial)
ALTER TABLE "Game" ADD COLUMN     "foreignInvestment" DOUBLE PRECISION NOT NULL DEFAULT 100;
