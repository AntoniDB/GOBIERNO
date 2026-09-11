import { describe, it, expect } from "vitest";
import type { PartyState, SenatorState } from "@/lib/engine/types";
import { runLegislativeElection } from "@/lib/engine/legislative-elections";
import { createRNG } from "@/lib/rng";

function crearPartidos(): PartyState[] {
  return [
    { id: "p1", name: "Oficialista", ideology: { economic: 10, social: 10, authority: 10 }, leaderOfficialId: null, popularity: 40, seatsLower: 100, seatsUpper: 12 },
    { id: "p2", name: "Opositor A", ideology: { economic: -30, social: 20, authority: -20 }, leaderOfficialId: null, popularity: 30, seatsLower: 80, seatsUpper: 10 },
    { id: "p3", name: "Opositor B", ideology: { economic: 50, social: -40, authority: 30 }, leaderOfficialId: null, popularity: 30, seatsLower: 80, seatsUpper: 10 },
  ];
}

function crearSenadores(): SenatorState[] {
  const out: SenatorState[] = [];
  const dist = [{ id: "p1", lower: 8, upper: 2 }, { id: "p2", lower: 6, upper: 2 }, { id: "p3", lower: 6, upper: 1 }];
  let idx = 0;
  for (const d of dist) {
    for (let i = 0; i < d.lower; i++) {
      out.push({ id: `s-${idx++}`, partyId: d.id, name: "Test", personalIdeology: { economic: 0, social: 0, authority: 0 }, chamber: "LOWER", loyalty: 60 });
    }
    for (let i = 0; i < d.upper; i++) {
      out.push({ id: `s-${idx++}`, partyId: d.id, name: "Test", personalIdeology: { economic: 0, social: 0, authority: 0 }, chamber: "UPPER", loyalty: 60 });
    }
  }
  return out;
}

describe("runLegislativeElection", () => {
  it("preserva el total exacto de bancas por camara", () => {
    const parties = crearPartidos();
    const totalLowerBefore = parties.reduce((s, p) => s + p.seatsLower, 0);
    const totalUpperBefore = parties.reduce((s, p) => s + p.seatsUpper, 0);

    const rng = createRNG("test-seed-1");
    const result = runLegislativeElection(parties, crearSenadores(), 50, rng, "2028-1");

    const totalLowerAfter = result.parties.reduce((s, p) => s + p.seatsLower, 0);
    const totalUpperAfter = result.parties.reduce((s, p) => s + p.seatsUpper, 0);
    expect(totalLowerAfter).toBe(totalLowerBefore);
    expect(totalUpperAfter).toBe(totalUpperBefore);
  });

  it("preserva el tamaño de la muestra de senadores por camara", () => {
    const parties = crearPartidos();
    const senators = crearSenadores();
    const sampleLowerBefore = senators.filter((s) => s.chamber === "LOWER").length;
    const sampleUpperBefore = senators.filter((s) => s.chamber === "UPPER").length;

    const rng = createRNG("test-seed-2");
    const result = runLegislativeElection(parties, senators, 50, rng, "2028-1");

    expect(result.senators.filter((s) => s.chamber === "LOWER")).toHaveLength(sampleLowerBefore);
    expect(result.senators.filter((s) => s.chamber === "UPPER")).toHaveLength(sampleUpperBefore);
  });

  it("aprobacion alta favorece al oficialista (mas bancas que antes, en promedio)", () => {
    const parties = crearPartidos();
    const rng = createRNG("test-seed-alta");
    // Aprobacion muy alta (90): el oficialista deberia ganar popularidad
    const result = runLegislativeElection(parties, crearSenadores(), 90, rng, "2028-1");
    const oficialista = result.parties.find((p) => p.id === "p1")!;
    expect(oficialista.popularity).toBeGreaterThan(40);
  });

  it("aprobacion baja perjudica al oficialista (pierde popularidad relativa)", () => {
    const parties = crearPartidos();
    const rng = createRNG("test-seed-baja");
    // Aprobacion muy baja (10): el oficialista deberia perder popularidad
    const result = runLegislativeElection(parties, crearSenadores(), 10, rng, "2028-1");
    const oficialista = result.parties.find((p) => p.id === "p1")!;
    expect(oficialista.popularity).toBeLessThan(40);
  });

  it("la popularidad de todos los partidos suma ~100 tras la eleccion", () => {
    const parties = crearPartidos();
    const rng = createRNG("test-seed-3");
    const result = runLegislativeElection(parties, crearSenadores(), 55, rng, "2028-1");
    const total = result.parties.reduce((s, p) => s + p.popularity, 0);
    expect(total).toBeGreaterThan(99);
    expect(total).toBeLessThan(101);
  });

  it("es determinista: misma semilla produce el mismo resultado", () => {
    const parties = crearPartidos();
    const senators = crearSenadores();
    const r1 = runLegislativeElection(parties, senators, 50, createRNG("misma-semilla"), "2028-1");
    const r2 = runLegislativeElection(parties, senators, 50, createRNG("misma-semilla"), "2028-1");
    expect(r1.parties).toEqual(r2.parties);
    expect(r1.winningPartyId).toBe(r2.winningPartyId);
  });

  it("no muta los arrays de entrada", () => {
    const parties = crearPartidos();
    const originalPopularity = parties[0].popularity;
    runLegislativeElection(parties, crearSenadores(), 80, createRNG("test-seed-4"), "2028-1");
    expect(parties[0].popularity).toBe(originalPopularity);
  });

  it("devuelve array vacio si no hay partidos, sin lanzar", () => {
    const result = runLegislativeElection([], [], 50, createRNG("x"), "2028-1");
    expect(result.parties).toEqual([]);
    expect(result.senators).toEqual([]);
    expect(result.winningPartyId).toBe("");
  });
});
