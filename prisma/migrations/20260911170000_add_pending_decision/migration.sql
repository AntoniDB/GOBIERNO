-- CreateTable
-- F2.1: decisiones bloqueantes ante crisis (SPEC §7.10).
CREATE TABLE "PendingDecision" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "decisionKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "context" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "chosenOptionKey" TEXT,

    CONSTRAINT "PendingDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PendingDecision_gameId_idx" ON "PendingDecision"("gameId");

-- CreateIndex
CREATE INDEX "PendingDecision_gameId_resolvedAt_idx" ON "PendingDecision"("gameId", "resolvedAt");

-- AddForeignKey
ALTER TABLE "PendingDecision" ADD CONSTRAINT "PendingDecision_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
