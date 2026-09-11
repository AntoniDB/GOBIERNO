// ─── Elecciones legislativas (F2.2, SPEC §4.2) ───────────────────────────────
// "Composición de cámaras fija hasta la próxima elección legislativa
// (configurable, default cada 4 años)" — nunca implementado. Las bancas se
// generaban una vez en game-factory.ts y no se recomponían en toda la
// partida, así que el Congreso era un obstáculo estático.
//
// Funciones puras. La orquestación (cada SENATE_ELECTION_CYCLE_YEARS) está
// en turn.ts, junto a la comprobación de elecciones presidenciales.

import type { PartyState, SenatorState } from "./types";
import { BALANCE } from "../balance";
import { nombreAleatorio } from "../game-factory";

export interface LegislativeElectionResult {
  parties: PartyState[];
  senators: SenatorState[];
  /** Partido que gana mas bancas totales tras la eleccion (id). */
  winningPartyId: string;
}

/**
 * Recompone el Congreso: nueva popularidad por partido (el oficialista se
 * mueve con la aprobación del gobierno, la oposición al revés, repartido
 * entre ellos, + swing aleatorio para todos), bancas reasignadas por método
 * de resto mayor preservando el total fijo de cada cámara, y una nueva
 * muestra de senadores individuales proporcional a esas bancas.
 *
 * Nota sobre la "muestra" de senadores: el motor no crea un Senator por
 * cada banca real (Party.seatsLower/seatsUpper puede ser 260, no hay 260
 * filas de Senator) — simulateSenateVote ya vota sobre una muestra
 * representativa más pequeña (ver congress.ts). La elección preserva el
 * TAMAÑO de esa muestra, no el total real de bancas.
 *
 * @param parties - Partidos actuales (con seatsLower/seatsUpper/popularity vigentes)
 * @param senators - Senadores actuales (solo se usa su cantidad por cámara, como tamaño de muestra)
 * @param generalApproval - Aprobación general del gobierno [0, 100]
 * @param rng - Generador determinista sembrado
 * @param yearMonthSeed - Sufijo para ids deterministas de los nuevos senadores (ej: "2028-1")
 */
export function runLegislativeElection(
  parties: PartyState[],
  senators: SenatorState[],
  generalApproval: number,
  rng: () => number,
  yearMonthSeed: string,
): LegislativeElectionResult {
  if (parties.length === 0) {
    return { parties, senators, winningPartyId: "" };
  }

  // 1. Partido oficialista: el de mas bancas totales hoy.
  let rulingIdx = 0;
  let maxSeats = -1;
  parties.forEach((p, i) => {
    const total = p.seatsLower + p.seatsUpper;
    if (total > maxSeats) {
      maxSeats = total;
      rulingIdx = i;
    }
  });

  // 2. Nueva popularidad: oficialista se mueve con la aprobacion (50 = neutral),
  //    oposicion al reves repartido entre los partidos opositores, + swing
  //    aleatorio independiente para todos.
  const approvalSwing = (generalApproval - 50) * BALANCE.ELECTION_APPROVAL_SWING_FACTOR;
  const oppositionCount = Math.max(1, parties.length - 1);

  const rawPopularity = parties.map((_p, i) => {
    const randomSwing = (rng() - 0.5) * 2 * BALANCE.ELECTION_RANDOM_SWING_MAGNITUDE;
    const approvalEffect = i === rulingIdx ? approvalSwing : -approvalSwing / oppositionCount;
    return Math.max(1, parties[i].popularity + approvalEffect + randomSwing);
  });

  const totalPopularity = rawPopularity.reduce((a, b) => a + b, 0);
  const normalizedPopularity = rawPopularity.map((p) => (p / totalPopularity) * 100);

  // 3. Reasignar bancas (metodo de resto mayor), preservando el total fijo
  //    actual de cada camara — el tamaño del Congreso no cambia, solo quien
  //    lo ocupa.
  const totalLower = parties.reduce((s, p) => s + p.seatsLower, 0);
  const totalUpper = parties.reduce((s, p) => s + p.seatsUpper, 0);
  const newSeatsLower = allocateByLargestRemainder(normalizedPopularity, totalLower);
  const newSeatsUpper = allocateByLargestRemainder(normalizedPopularity, totalUpper);

  const newParties: PartyState[] = parties.map((p, i) => ({
    ...p,
    popularity: Math.round(normalizedPopularity[i] * 10) / 10,
    seatsLower: newSeatsLower[i],
    seatsUpper: newSeatsUpper[i],
  }));

  let winningIdx = 0;
  let winningSeats = -1;
  newParties.forEach((p, i) => {
    const total = p.seatsLower + p.seatsUpper;
    if (total > winningSeats) {
      winningSeats = total;
      winningIdx = i;
    }
  });

  // 4. Regenerar la muestra de senadores individuales, proporcional a las
  //    nuevas bancas, preservando el TAMAÑO de la muestra anterior.
  const sampleLowerTotal = senators.filter((s) => s.chamber === "LOWER").length || 18;
  const sampleUpperTotal = senators.filter((s) => s.chamber === "UPPER").length || 5;
  const sampleLower = allocateByLargestRemainder(normalizedPopularity, sampleLowerTotal);
  const sampleUpper = allocateByLargestRemainder(normalizedPopularity, sampleUpperTotal);

  const newSenators: SenatorState[] = [];
  let idx = 0;
  newParties.forEach((p, i) => {
    for (let s = 0; s < sampleLower[i]; s++) {
      newSenators.push({
        id: `senator-${yearMonthSeed}-${idx}`,
        partyId: p.id,
        name: nombreAleatorio(300 + idx),
        personalIdeology: { ...p.ideology },
        chamber: "LOWER",
        loyalty: 50 + Math.floor(rng() * 40),
      });
      idx++;
    }
    for (let s = 0; s < sampleUpper[i]; s++) {
      newSenators.push({
        id: `senator-${yearMonthSeed}-${idx}`,
        partyId: p.id,
        name: nombreAleatorio(300 + idx),
        personalIdeology: { ...p.ideology },
        chamber: "UPPER",
        loyalty: 55 + Math.floor(rng() * 35),
      });
      idx++;
    }
  });

  return { parties: newParties, senators: newSenators, winningPartyId: newParties[winningIdx].id };
}

/**
 * Reparte `total` unidades enteras proporcionalmente a `weights` (no
 * necesitan sumar 100) usando el método de resto mayor: cada peso recibe
 * el piso de su cuota exacta, y las unidades sobrantes van a los partidos
 * con mayor resto decimal. Preserva la suma exacta de `total`.
 */
function allocateByLargestRemainder(weights: number[], total: number): number[] {
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  if (totalWeight <= 0 || total <= 0) return weights.map(() => 0);

  const exact = weights.map((w) => (w / totalWeight) * total);
  const floors = exact.map(Math.floor);
  const assigned = floors.reduce((a, b) => a + b, 0);
  const remaining = total - assigned;

  const remainders = exact
    .map((e, i) => ({ i, remainder: e - Math.floor(e) }))
    .sort((a, b) => b.remainder - a.remainder);

  const result = [...floors];
  for (let k = 0; k < remaining && k < remainders.length; k++) {
    result[remainders[k].i]++;
  }
  return result;
}
