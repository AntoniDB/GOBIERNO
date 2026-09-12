-- CreateTable
-- Demografia detallada (PHASE2.md §6) — unico item que requeria un modelo
-- nuevo. 3 tramos etarios (CHILDREN/WORKING_AGE/ELDERLY).
CREATE TABLE "PopulationSegment" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "ageGroup" TEXT NOT NULL,
    "populationPercent" DOUBLE PRECISION NOT NULL DEFAULT 25,
    "birthRate" DOUBLE PRECISION NOT NULL DEFAULT 15,
    "deathRate" DOUBLE PRECISION NOT NULL DEFAULT 8,

    CONSTRAINT "PopulationSegment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PopulationSegment_gameId_idx" ON "PopulationSegment"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "PopulationSegment_gameId_ageGroup_key" ON "PopulationSegment"("gameId", "ageGroup");

-- AddForeignKey
ALTER TABLE "PopulationSegment" ADD CONSTRAINT "PopulationSegment_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
