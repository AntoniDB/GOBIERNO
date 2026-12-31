// ─── Fabrica de juegos: funciones puras para generar entidades iniciales ──
// Segun preset y dificultad. Usado por el wizard de nueva partida.
// Nombres en espaniol, ideologias realistas, sin dependencia de DB.

import { BALANCE } from "./balance";
import { scaleLawCost, costScaleFactor } from "./engine/cost-scale";
import { baseMonthlyIncome } from "./engine/economy";

export interface PresetConfig {
  treasury: number;
  population: number;
  regimeMetrics: {
    powerConcentration: number;
    pressFreedom: number;
    judicialIndependence: number;
    politicalPluralism: number;
    civilLiberties: number;
    transparency: number;
    militarySubordination: number;
  };
  socialClasses: {
    extremePovertyPct: number;
    povertyPct: number;
    middlePct: number;
    elitePct: number;
  };
  initialCorruption: number;
  baseApproval: number;
  gdpBase: number;
  povertyRate: number;
  unemploymentRate: number;
  inflation: number;
  gini: number;
  eventFrequencyMult: number;
}

export type PresetKey = "estable_democratico" | "pobre_con_potencial" | "crisis_economica" | "post_conflicto";
export const PRESET_KEYS: readonly PresetKey[] = ["estable_democratico", "pobre_con_potencial", "crisis_economica", "post_conflicto"];
export type Difficulty = "facil" | "normal" | "dificil";

const NOMBRES = [
  "Alejandro", "Beatriz", "Carlos", "Dolores", "Enrique", "Francisca", "Gabriel",
  "Helena", "Ignacio", "Jimena", "Lorenzo", "Marina", "Nicolas", "Ofelia", "Pedro",
  "Renata", "Santiago", "Teresa", "Ulises", "Valentina", "Xavier", "Yolanda",
  "Andres", "Camila", "Diego", "Elena", "Felipe", "Gloria", "Hugo", "Isabel",
];

const APELLIDOS = [
  "Garcia", "Martinez", "Lopez", "Hernandez", "Gonzalez", "Rodriguez", "Perez",
  "Sanchez", "Ramirez", "Cruz", "Flores", "Morales", "Ortiz", "Reyes", "Vargas",
  "Castro", "Mendoza", "Romero", "Torres", "Herrera", "Medina", "Aguilar",
  "Silva", "Rojas", "Moreno", "Vega", "Delgado", "Campos", "Paredes", "Fuentes",
];

export function nombreAleatorio(i: number): string {
  return `${NOMBRES[i % NOMBRES.length]} ${APELLIDOS[(i * 3) % APELLIDOS.length]} ${APELLIDOS[(i * 7 + 5) % APELLIDOS.length]}`;
}

export function generateSeed(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let seed = "";
  for (let i = 0; i < 12; i++) {
    seed += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${seed}-${Date.now()}`;
}

export function getPresetConfig(preset: PresetKey, difficulty: Difficulty): PresetConfig {
  const diffMult = difficulty === "facil" ? 0.6 : difficulty === "dificil" ? 1.5 : 1;

  const presets: Record<PresetKey, PresetConfig> = {
    estable_democratico: {
      treasury: 8_000_000_000,
      population: 50_000_000,
      regimeMetrics: {
        powerConcentration: 20,
        pressFreedom: 80,
        judicialIndependence: 75,
        politicalPluralism: 80,
        civilLiberties: 78,
        transparency: 65,
        militarySubordination: 75,
      },
      socialClasses: { extremePovertyPct: 5, povertyPct: 18, middlePct: 65, elitePct: 12 },
      initialCorruption: 6,
      baseApproval: 62,
      gdpBase: 400_000_000_000,
      povertyRate: 8,
      unemploymentRate: 5,
      inflation: 2.5,
      gini: 35,
      eventFrequencyMult: 0.7,
    },
    pobre_con_potencial: {
      treasury: 2_000_000_000,
      population: 80_000_000,
      regimeMetrics: {
        powerConcentration: 45,
        pressFreedom: 50,
        judicialIndependence: 45,
        politicalPluralism: 55,
        civilLiberties: 50,
        transparency: 35,
        militarySubordination: 55,
      },
      socialClasses: { extremePovertyPct: 25, povertyPct: 35, middlePct: 35, elitePct: 5 },
      initialCorruption: 25,
      baseApproval: 48,
      gdpBase: 80_000_000_000,
      povertyRate: 40,
      unemploymentRate: 15,
      inflation: 6,
      gini: 52,
      eventFrequencyMult: 1.2,
    },
    crisis_economica: {
      treasury: 500_000_000,
      population: 35_000_000,
      regimeMetrics: {
        powerConcentration: 35,
        pressFreedom: 60,
        judicialIndependence: 55,
        politicalPluralism: 60,
        civilLiberties: 58,
        transparency: 45,
        militarySubordination: 60,
      },
      socialClasses: { extremePovertyPct: 15, povertyPct: 30, middlePct: 48, elitePct: 7 },
      initialCorruption: 20,
      baseApproval: 35,
      gdpBase: 60_000_000_000,
      povertyRate: 25,
      unemploymentRate: 18,
      inflation: 18,
      gini: 48,
      eventFrequencyMult: 1.5,
    },
    post_conflicto: {
      treasury: 1_500_000_000,
      population: 25_000_000,
      regimeMetrics: {
        powerConcentration: 60,
        pressFreedom: 35,
        judicialIndependence: 30,
        politicalPluralism: 40,
        civilLiberties: 35,
        transparency: 25,
        militarySubordination: 40,
      },
      socialClasses: { extremePovertyPct: 30, povertyPct: 35, middlePct: 30, elitePct: 5 },
      initialCorruption: 35,
      baseApproval: 40,
      gdpBase: 30_000_000_000,
      povertyRate: 55,
      unemploymentRate: 22,
      inflation: 10,
      gini: 58,
      eventFrequencyMult: 1.8,
    },
  };

  const cfg = presets[preset];
  return {
    ...cfg,
    initialCorruption: Math.min(100, cfg.initialCorruption * diffMult),
    eventFrequencyMult: cfg.eventFrequencyMult * diffMult,
    baseApproval: Math.max(15, cfg.baseApproval - (diffMult - 1) * 10),
  };
}

export interface PartyData {
  name: string;
  ideology: { economic: number; social: number; authority: number };
  popularity: number;
  seatsLower: number;
  seatsUpper: number;
}

export function generateParties(): PartyData[] {
  return [
    {
      name: "Partido Conservador Nacional",
      ideology: { economic: 70, social: -50, authority: 40 },
      popularity: 22, seatsLower: 60, seatsUpper: 8,
    },
    {
      name: "Alianza Progresista",
      ideology: { economic: -40, social: 60, authority: -30 },
      popularity: 28, seatsLower: 80, seatsUpper: 10,
    },
    {
      name: "Union Democratica Social",
      ideology: { economic: 10, social: 20, authority: -10 },
      popularity: 20, seatsLower: 50, seatsUpper: 6,
    },
    {
      name: "Movimiento Obrero Popular",
      ideology: { economic: -80, social: 40, authority: -50 },
      popularity: 15, seatsLower: 35, seatsUpper: 4,
    },
    {
      name: "Frente Liberal Republicano",
      ideology: { economic: 60, social: -10, authority: -60 },
      popularity: 15, seatsLower: 35, seatsUpper: 4,
    },
  ];
}

export interface OfficialData {
  name: string;
  role: string;
  ideology: { economic: number; social: number; authority: number };
  loyalty: number;
  ambition: number;
  wealth: number;
  corruption: number;
  skill: number;
  reputation: number;
  partyId?: number;
  /** Solo para role="MINISTRY_DIRECTOR" (Salud, Economía F4.1). */
  specialty?: string;
}

export function generateOfficials(baseCorruption: number): OfficialData[] {
  const mult = baseCorruption / 9; // factor relativo a la corrupcion base
  return [
    ...Array.from({ length: 8 }, (_, i) => ({
      name: nombreAleatorio(i),
      role: "MINISTER",
      ideology: { economic: (i - 4) * 15, social: (i - 3) * 10, authority: (i - 5) * 8 },
      loyalty: 45 + Math.floor(Math.random() * 35),
      ambition: 15 + Math.floor(Math.random() * 35),
      wealth: 70000 + Math.floor(Math.random() * 180000),
      corruption: Math.min(100, Math.max(1, Math.round((4 + Math.floor(Math.random() * 11)) * mult))),
      skill: 55 + Math.floor(Math.random() * 30),
      reputation: 40 + Math.floor(Math.random() * 35),
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      name: nombreAleatorio(10 + i),
      role: "JUDGE",
      ideology: { economic: (i - 1) * 10, social: (i - 1) * 15, authority: (i - 1) * 15 },
      loyalty: 35 + Math.floor(Math.random() * 30),
      ambition: 20 + Math.floor(Math.random() * 30),
      wealth: 65000 + Math.floor(Math.random() * 40000),
      corruption: Math.min(100, Math.max(1, Math.round((3 + Math.floor(Math.random() * 12)) * mult))),
      skill: 55 + Math.floor(Math.random() * 30),
      reputation: 40 + Math.floor(Math.random() * 35),
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      name: nombreAleatorio(13 + i),
      role: "PROSECUTOR",
      ideology: { economic: (i - 1) * 10, social: (i - 1) * 10, authority: (i - 1) * 10 },
      loyalty: 35 + Math.floor(Math.random() * 30),
      ambition: 30 + Math.floor(Math.random() * 30),
      wealth: 55000 + Math.floor(Math.random() * 35000),
      corruption: Math.min(100, Math.max(1, Math.round((4 + Math.floor(Math.random() * 15)) * mult))),
      skill: 50 + Math.floor(Math.random() * 32),
      reputation: 38 + Math.floor(Math.random() * 35),
    })),
    {
      name: nombreAleatorio(16),
      role: "GENERAL",
      ideology: { economic: 40, social: -40, authority: 60 },
      loyalty: 60 + Math.round(Math.random() * 25),
      ambition: 30 + Math.round(Math.random() * 30),
      wealth: 200000 + Math.floor(Math.random() * 150000),
      corruption: Math.min(100, Math.max(1, Math.round(15 * mult))),
      skill: 60 + Math.floor(Math.random() * 25),
      reputation: 40 + Math.floor(Math.random() * 25),
    },
    // Directores del Ministerio de Salud (3)
    {
      name: nombreAleatorio(17),
      role: "MINISTRY_DIRECTOR",
      specialty: "health_hospitals",
      ideology: { economic: -10, social: 20, authority: 10 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 50000 + Math.floor(Math.random() * 80000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(18),
      role: "MINISTRY_DIRECTOR",
      specialty: "health_public",
      ideology: { economic: -20, social: 40, authority: -20 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 45000 + Math.floor(Math.random() * 75000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 50 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(19),
      role: "MINISTRY_DIRECTOR",
      specialty: "health_epidemiology",
      ideology: { economic: 0, social: 30, authority: 5 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 25 + Math.round(Math.random() * 25),
      wealth: 55000 + Math.floor(Math.random() * 85000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 60 + Math.floor(Math.random() * 25),
      reputation: 50 + Math.floor(Math.random() * 30),
    },
    // F5.1 — noveno ministro (INFRASTRUCTURE), agregado AL FINAL (indice 18)
    // a proposito: los indices 0-17 de este array estan hardcodeados en
    // seed-game.ts (JUDGE 8-10, PROSECUTOR 11-13, GENERAL 14, MINISTRY_
    // DIRECTOR de Salud 15-17) — insertarlo entre los 8 MINISTER originales
    // los hubiera corrido a todos.
    {
      name: nombreAleatorio(26),
      role: "MINISTER",
      ideology: { economic: 10, social: 0, authority: -5 },
      loyalty: 45 + Math.floor(Math.random() * 35),
      ambition: 15 + Math.floor(Math.random() * 35),
      wealth: 70000 + Math.floor(Math.random() * 180000),
      corruption: Math.min(100, Math.max(1, Math.round((4 + Math.floor(Math.random() * 11)) * mult))),
      skill: 55 + Math.floor(Math.random() * 30),
      reputation: 40 + Math.floor(Math.random() * 35),
    },
    // F5.3 — 5 ministros mas (FOREIGN_AFFAIRS/ENVIRONMENT/LABOR/CULTURE/
    // SCIENCE_TECH), agregados AL FINAL (indices 19-23) por el mismo motivo
    // que el de INFRASTRUCTURE arriba: no correr los indices hardcodeados
    // de seed-game.ts. nombreAleatorio(60+i) para no colisionar con
    // lideres de partido (20-24), contralor (25), infraestructura (26) o
    // senadores (30+, 50+) en seed-game.ts.
    ...Array.from({ length: 5 }, (_, i) => ({
      name: nombreAleatorio(60 + i),
      role: "MINISTER",
      ideology: { economic: (i - 2) * 12, social: (i - 2) * 8, authority: (i - 2) * -6 },
      loyalty: 45 + Math.floor(Math.random() * 35),
      ambition: 15 + Math.floor(Math.random() * 35),
      wealth: 65000 + Math.floor(Math.random() * 170000),
      corruption: Math.min(100, Math.max(1, Math.round((4 + Math.floor(Math.random() * 11)) * mult))),
      skill: 55 + Math.floor(Math.random() * 30),
      reputation: 40 + Math.floor(Math.random() * 35),
    })),
    // F4.1 — Directores del Ministerio de Economía (Capa B, "directores
    // nominales", mismo patron que los 3 MINISTRY_DIRECTOR de Salud arriba).
    // Agregados AL FINAL (indices 24-26) por el mismo motivo de siempre: no
    // correr ningun indice hardcodeado de seed-game.ts. calculateMinistryEfficiency
    // (ministries.ts) ya es generico — filtra por role+ministryId, no por
    // ministerio especifico — asi que esto es SOLO sembrado, sin tocar el motor.
    {
      name: nombreAleatorio(70),
      role: "MINISTRY_DIRECTOR",
      specialty: "economia_fiscal",
      ideology: { economic: 30, social: -10, authority: 10 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 25 + Math.round(Math.random() * 25),
      wealth: 60000 + Math.floor(Math.random() * 90000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(71),
      role: "MINISTRY_DIRECTOR",
      specialty: "economia_comercio",
      ideology: { economic: 40, social: 0, authority: -10 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 25 + Math.round(Math.random() * 25),
      wealth: 65000 + Math.floor(Math.random() * 90000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(72),
      role: "MINISTRY_DIRECTOR",
      specialty: "economia_monetaria",
      ideology: { economic: 10, social: -5, authority: 20 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 60000 + Math.floor(Math.random() * 90000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 60 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    // F4.4 — Directores del Ministerio de Seguridad (Capa B, mismo patron
    // que Economia en F4.2). Especialidades calcadas de las 3 categorias de
    // SecurityCategoryState (F3.3) para coherencia tematica. Agregados AL
    // FINAL (indices 27-29) por el mismo motivo de siempre.
    {
      name: nombreAleatorio(73),
      role: "MINISTRY_DIRECTOR",
      specialty: "seguridad_violencia",
      ideology: { economic: 20, social: -30, authority: 40 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 25 + Math.round(Math.random() * 25),
      wealth: 55000 + Math.floor(Math.random() * 85000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(74),
      role: "MINISTRY_DIRECTOR",
      specialty: "seguridad_patrimonial",
      ideology: { economic: 30, social: -10, authority: 20 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 55000 + Math.floor(Math.random() * 85000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(75),
      role: "MINISTRY_DIRECTOR",
      specialty: "seguridad_narcotrafico",
      ideology: { economic: 10, social: -20, authority: 50 },
      loyalty: 45 + Math.round(Math.random() * 20),
      ambition: 25 + Math.round(Math.random() * 25),
      wealth: 55000 + Math.floor(Math.random() * 85000),
      corruption: Math.min(100, Math.max(1, Math.round(6 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 40 + Math.floor(Math.random() * 30),
    },
    // F4.6 — Directores del Ministerio de Educación (Capa B, mismo patron
    // que Economia F4.2 y Seguridad F4.4). Especialidades calcadas de las 3
    // categorias de EducationLevelState (F3.1). Agregados AL FINAL
    // (indices 30-32) por el mismo motivo de siempre.
    {
      name: nombreAleatorio(76),
      role: "MINISTRY_DIRECTOR",
      specialty: "educacion_primaria",
      ideology: { economic: -20, social: 30, authority: -10 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 50000 + Math.floor(Math.random() * 80000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(77),
      role: "MINISTRY_DIRECTOR",
      specialty: "educacion_secundaria",
      ideology: { economic: -10, social: 25, authority: -5 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 50000 + Math.floor(Math.random() * 80000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(78),
      role: "MINISTRY_DIRECTOR",
      specialty: "educacion_terciaria",
      ideology: { economic: 0, social: 20, authority: 0 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 25 + Math.round(Math.random() * 25),
      wealth: 55000 + Math.floor(Math.random() * 85000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 60 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    // F4.8 — Directores del Ministerio de Defensa (Capa B, mismo patron que
    // Economia F4.2, Seguridad F4.4 y Educacion F4.6). Especialidades
    // calcadas de las 3 ramas de DefenseBranchState (F3.4). Agregados AL
    // FINAL (indices 33-35) por el mismo motivo de siempre.
    {
      name: nombreAleatorio(79),
      role: "MINISTRY_DIRECTOR",
      specialty: "defensa_ejercito",
      ideology: { economic: 30, social: -35, authority: 45 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 25 + Math.round(Math.random() * 25),
      wealth: 60000 + Math.floor(Math.random() * 90000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(80),
      role: "MINISTRY_DIRECTOR",
      specialty: "defensa_naval",
      ideology: { economic: 30, social: -30, authority: 40 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 60000 + Math.floor(Math.random() * 90000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(81),
      role: "MINISTRY_DIRECTOR",
      specialty: "defensa_aerea",
      ideology: { economic: 30, social: -30, authority: 40 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 60000 + Math.floor(Math.random() * 90000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    // F4.10 — Directores del Ministerio de Desarrollo Social (Capa B, mismo
    // patron que Economia F4.2/Seguridad F4.4/Educacion F4.6/Defensa F4.8).
    // Especialidades calcadas de las 3 categorias de SocialProgramCoverageState
    // (F3.7). Agregados AL FINAL (indices 36-38) por el motivo de siempre.
    {
      name: nombreAleatorio(82),
      role: "MINISTRY_DIRECTOR",
      specialty: "desarrollo_ninez",
      ideology: { economic: -30, social: 40, authority: -10 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 45000 + Math.floor(Math.random() * 75000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 50 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(83),
      role: "MINISTRY_DIRECTOR",
      specialty: "desarrollo_adultosmayores",
      ideology: { economic: -25, social: 35, authority: -5 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 15 + Math.round(Math.random() * 25),
      wealth: 45000 + Math.floor(Math.random() * 75000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 50 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(84),
      role: "MINISTRY_DIRECTOR",
      specialty: "desarrollo_mujeres",
      ideology: { economic: -35, social: 45, authority: -15 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 45000 + Math.floor(Math.random() * 75000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 50 + Math.floor(Math.random() * 30),
    },
    // F4.12 — Directores del Ministerio de Justicia (Capa B, mismo patron
    // que los 5 anteriores). Especialidades calcadas de las 3 categorias de
    // JusticeCaseloadState (F3.5). Agregados AL FINAL (indices 39-41).
    {
      name: nombreAleatorio(85),
      role: "MINISTRY_DIRECTOR",
      specialty: "justicia_corrupcion",
      ideology: { economic: 0, social: 20, authority: 10 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 25 + Math.round(Math.random() * 25),
      wealth: 55000 + Math.floor(Math.random() * 80000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 50 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(86),
      role: "MINISTRY_DIRECTOR",
      specialty: "justicia_penal",
      ideology: { economic: 10, social: -10, authority: 20 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 50000 + Math.floor(Math.random() * 80000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(87),
      role: "MINISTRY_DIRECTOR",
      specialty: "justicia_civil",
      ideology: { economic: -5, social: 15, authority: -5 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 20 + Math.round(Math.random() * 25),
      wealth: 50000 + Math.floor(Math.random() * 80000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 50 + Math.floor(Math.random() * 30),
    },
    // F4.14 — Directores del Ministerio de Agricultura (Capa B). EXCEPCION
    // deliberada al patron de 3 directores: solo 2, especialidades calcadas
    // de las 2 categorias de AgricultureSectorState (F3.6, unico catalogo
    // de Fase 3 con 2 sectores, no 3). Agregados AL FINAL (indices 42-43).
    {
      name: nombreAleatorio(88),
      role: "MINISTRY_DIRECTOR",
      specialty: "agricultura_pequenoproductor",
      ideology: { economic: -20, social: 10, authority: -10 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 15 + Math.round(Math.random() * 25),
      wealth: 45000 + Math.floor(Math.random() * 70000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 50 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
    {
      name: nombreAleatorio(89),
      role: "MINISTRY_DIRECTOR",
      specialty: "agricultura_agroindustria",
      ideology: { economic: 25, social: -10, authority: 5 },
      loyalty: 50 + Math.round(Math.random() * 20),
      ambition: 25 + Math.round(Math.random() * 25),
      wealth: 55000 + Math.floor(Math.random() * 85000),
      corruption: Math.min(100, Math.max(1, Math.round(5 * mult))),
      skill: 55 + Math.floor(Math.random() * 25),
      reputation: 45 + Math.floor(Math.random() * 30),
    },
  ];
}

export interface MinistryData {
  key: string;
  budgetPercent: number;
  subDecisions: Record<string, number | boolean>;
}

/**
 * Reparte `totalPercent` entre los pesos base en décimas de punto, por el método
 * del mayor resto, de modo que la suma sea exactamente floor(total × 10) / 10.
 */
function distributePercent(weights: number[], totalPercent: number): number[] {
  const targetTenths = Math.floor(totalPercent * 10 + 1e-9);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (w / weightSum) * targetTenths);
  const tenths = raw.map(Math.floor);
  const byRemainder = raw.map((r, i) => ({ i, rest: r - Math.floor(r) })).sort((a, b) => b.rest - a.rest);
  const leftover = targetTenths - tenths.reduce((a, b) => a + b, 0);
  for (let k = 0; k < leftover; k++) tenths[byRemainder[k].i] += 1;
  return tenths.map((t) => t / 10);
}

/**
 * Los 14 ministerios iniciales (8 originales + Infraestructura + 5 de la segunda ola). Los pesos base suman 100; `totalPercent` es la
 * suma de los presupuestos iniciales (por defecto 100). Las partidas nuevas
 * usan initialMinistryBudgetTotal() para dejar lugar a los gastos fijos.
 */
/** Peso base del Ministerio de Infraestructura en el reparto inicial (de 100). */
const INFRASTRUCTURE_BUDGET_WEIGHT = 5;

export function generateMinistries(totalPercent = 100): MinistryData[] {
  // Los 8 ministerios originales conservan sus proporciones (14/16/18/10/12/8/10/12) pero ceden lugar a los 6 de la
  // segunda ola: Infraestructura (5) y los 5 de PHASE2_MINISTRY_BUDGET. Así el equilibrio fiscal y las calibraciones
  // de los 8 originales no se mueven más que por el tamaño del recorte.
  const phase2Weight = Object.values(BALANCE.PHASE2_MINISTRY_BUDGET).reduce((a, b) => a + b, 0);
  const originalShare = (100 - INFRASTRUCTURE_BUDGET_WEIGHT - phase2Weight) / 100;
  const base: Array<Omit<MinistryData, "budgetPercent"> & { weight: number }> = [
    { key: "HEALTH", weight: 14 * originalShare, subDecisions: { vacunacion: true, saludMental: false } },
    { key: "EDUCATION", weight: 16 * originalShare, subDecisions: { primaria: 40, secundaria: 35, superior: 25, enfoqueSTEM: 60, becas: true } },
    { key: "ECONOMY", weight: 18 * originalShare, subDecisions: { tasaInteres: 4.5, salarioMinimo: 350, politicaIndustrial: 50, iva: 16, impuestoRenta: 25, impuestoSociedades: 25, emisionMonetaria: 0, aranceles: 10, intervencionCambiaria: 0, arancelesExportacion: 0, incentivosInversion: 0 } },
    { key: "DEFENSE", weight: 10 * originalShare, subDecisions: { tropasActivas: 50000, gastoEquipamiento: 40, servicioMilitar: false } },
    { key: "SECURITY", weight: 12 * originalShare, subDecisions: { patrullajeUrbano: 60, politicaDrogas: 50, inversionCarceles: 30 } },
    { key: "JUSTICE", weight: 8 * originalShare, subDecisions: { juecesContratados: 200, prioridadCorrupcion: 60, durezaPenal: 50 } },
    { key: "AGRICULTURE", weight: 10 * originalShare, subDecisions: { subsidioPequenoProductor: 70, infraestructuraRural: 40 } },
    { key: "SOCIAL_DEVELOPMENT", weight: 12 * originalShare, subDecisions: { focalizacion: 60, prioridadNinos: 40, prioridadAdultosMayores: 35, prioridadMujeres: 25 } },
    // Ministerios de la Fase 2 (F5.1/F5.3): pesos bajos a propósito (expanden opciones, no reemplazan gasto)
    { key: "INFRASTRUCTURE", weight: INFRASTRUCTURE_BUDGET_WEIGHT, subDecisions: { inversionMantenimiento: 40, priorizacionUrbanoRural: 50 } },
    { key: "FOREIGN_AFFAIRS", weight: BALANCE.PHASE2_MINISTRY_BUDGET.FOREIGN_AFFAIRS, subDecisions: { prioridadDiplomatica: 50, presupuestoEmbajadas: 40 } },
    { key: "ENVIRONMENT", weight: BALANCE.PHASE2_MINISTRY_BUDGET.ENVIRONMENT, subDecisions: { regulacionAmbiental: 40, inversionEnergiasLimpias: 30 } },
    { key: "LABOR", weight: BALANCE.PHASE2_MINISTRY_BUDGET.LABOR, subDecisions: { regulacionLaboral: 50, inversionCapacitacion: 40 } },
    { key: "CULTURE", weight: BALANCE.PHASE2_MINISTRY_BUDGET.CULTURE, subDecisions: { inversionCultural: 30, preservacionPatrimonio: 40 } },
    { key: "SCIENCE_TECH", weight: BALANCE.PHASE2_MINISTRY_BUDGET.SCIENCE_TECH, subDecisions: { inversionInvestigacion: 40, vinculacionUniversidades: 40, enfoqueAplicado: 50 } },
  ];
  const percents = distributePercent(base.map((m) => m.weight), totalPercent);
  return base.map((m, i) => ({ key: m.key, budgetPercent: percents[i], subDecisions: m.subDecisions }));
}

/**
 * Suma (en %) de los presupuestos ministeriales iniciales para que el primer mes
 * cierre en equilibrio: 100 menos el peso de los gastos fijos de arranque
 * (Contraloría sembrada y sueldos de los funcionarios activos) sobre el ingreso.
 * Se redondea hacia abajo a décimas, así que el balance inicial es 0 o un
 * superávit de menos de 0,1% del ingreso.
 */
export function initialMinistryBudgetTotal(population: number, activeOfficials: number): number {
  const fixed =
    scaleLawCost(BALANCE.INITIAL_COMPTROLLER_BUDGET, population) +
    activeOfficials * BALANCE.BASE_SALARY_PER_MINISTER;
  return Math.floor((100 - (fixed / baseMonthlyIncome(population)) * 100) * 10 + 1e-9) / 10;
}

/**
 * Recursos producidos y consumidos por cada ministerio.
 * Por ahora todos vacios ({}). Se poblaran en las sesiones de profundizacion
 * de cada ministerio (ej: Salud-3 producira medical_professionals).
 */
export function generateMinistryResources(): Record<string, { produced: Record<string, number>; consumed: Record<string, number> }> {
  // Salud-3 (HEALTH/EDUCATION → medical_professionals), F3.1 (EDUCATION →
  // teachers/engineers) y F3.2 (ECONOMY → industrial_output) ya no
  // necesitan entrada aqui — declaran productionMode/consumptionMode
  // "computed" directo en MINISTRY_RESOURCE_PROFILES (resource-balance.ts),
  // F3.4 (DEFENSE → soldiers/infrastructure_capacity) tampoco: mismo
  // patron "computed" directo. sin pasar por el fallback de valores fijos
  // que lee esta funcion.
  return {};
}

export interface RegionData {
  name: string;
  type: string;
  populationPercent: number;
  povertyRate: number;
  infrastructureLevel: number;
  accessModifier: number;
  povertyModifier: number;
  healthCoverage: {
    primary: { facilities: number; beds: number; operationalCost: number };
    secondary: { facilities: number; beds: number; operationalCost: number };
    tertiary: { facilities: number; beds: number; operationalCost: number };
  };
}

/**
 * Genera 4-5 regiones segun el preset del pais.
 * La capital siempre esta presente. Las demas varian por preset.
 */
export function generateRegions(
  preset: PresetKey,
  population: number = BALANCE.HEALTH_NETWORK_REFERENCE_POPULATION,
): RegionData[] {
  return scaleHealthNetwork(regionTemplates(preset), population);
}

/**
 * Las camas y establecimientos de las plantillas están escritos para
 * HEALTH_NETWORK_REFERENCE_POPULATION (10M). Se escalan a la población del país
 * para que la capacidad hospitalaria crezca con la demanda; con 10M no cambian.
 */
export function scaleHealthNetwork(regions: RegionData[], population: number): RegionData[] {
  const factor = costScaleFactor(population, BALANCE.HEALTH_NETWORK_REFERENCE_POPULATION);
  return regions.map((r) => ({ ...r, healthCoverage: scaleHealthCoverage(r.healthCoverage, factor) }));
}

/** Multiplica camas, establecimientos (mín. 1 si había) y costo operativo de cada nivel por `factor`. */
export function scaleHealthCoverage(
  healthCoverage: RegionData["healthCoverage"],
  factor: number,
): RegionData["healthCoverage"] {
  const levels = ["primary", "secondary", "tertiary"] as const;
  return Object.fromEntries(
    levels.map((level) => {
      const hc = healthCoverage[level];
      return [level, {
        facilities: hc.facilities > 0 ? Math.max(1, Math.round(hc.facilities * factor)) : 0,
        beds: Math.round(hc.beds * factor),
        operationalCost: Math.round(hc.operationalCost * factor),
      }];
    }),
  ) as RegionData["healthCoverage"];
}

function regionTemplates(preset: PresetKey): RegionData[] {
  const presets: Record<PresetKey, RegionData[]> = {
    estable_democratico: [
      {
        name: "Capital Federal", type: "CAPITAL", populationPercent: 25,
        povertyRate: 5, infrastructureLevel: 85, accessModifier: 0.1, povertyModifier: 0.5,
        healthCoverage: {
          primary: { facilities: 15, beds: 800, operationalCost: 2_000_000 },
          secondary: { facilities: 8, beds: 500, operationalCost: 1_500_000 },
          tertiary: { facilities: 4, beds: 300, operationalCost: 3_000_000 },
        },
      },
      {
        name: "Zona Metropolitana Norte", type: "URBAN", populationPercent: 30,
        povertyRate: 8, infrastructureLevel: 75, accessModifier: 0.2, povertyModifier: 0.7,
        healthCoverage: {
          primary: { facilities: 12, beds: 600, operationalCost: 1_500_000 },
          secondary: { facilities: 5, beds: 300, operationalCost: 1_000_000 },
          tertiary: { facilities: 2, beds: 150, operationalCost: 2_000_000 },
        },
      },
      {
        name: "Region Costera Sur", type: "COASTAL", populationPercent: 20,
        povertyRate: 7, infrastructureLevel: 70, accessModifier: 0.3, povertyModifier: 0.6,
        healthCoverage: {
          primary: { facilities: 8, beds: 400, operationalCost: 1_200_000 },
          secondary: { facilities: 4, beds: 200, operationalCost: 800_000 },
          tertiary: { facilities: 1, beds: 80, operationalCost: 1_500_000 },
        },
      },
      {
        name: "Interior Rural", type: "RURAL", populationPercent: 15,
        povertyRate: 12, infrastructureLevel: 55, accessModifier: 0.5, povertyModifier: 0.9,
        healthCoverage: {
          primary: { facilities: 5, beds: 200, operationalCost: 500_000 },
          secondary: { facilities: 2, beds: 100, operationalCost: 300_000 },
          tertiary: { facilities: 0, beds: 0, operationalCost: 0 },
        },
      },
      {
        name: "Altiplano Minero", type: "RURAL", populationPercent: 10,
        povertyRate: 10, infrastructureLevel: 50, accessModifier: 0.6, povertyModifier: 0.8,
        healthCoverage: {
          primary: { facilities: 3, beds: 120, operationalCost: 300_000 },
          secondary: { facilities: 1, beds: 50, operationalCost: 150_000 },
          tertiary: { facilities: 0, beds: 0, operationalCost: 0 },
        },
      },
    ],
    pobre_con_potencial: [
      {
        name: "Capital Nacional", type: "CAPITAL", populationPercent: 20,
        povertyRate: 20, infrastructureLevel: 60, accessModifier: 0.2, povertyModifier: 1.0,
        healthCoverage: {
          primary: { facilities: 10, beds: 500, operationalCost: 1_000_000 },
          secondary: { facilities: 5, beds: 250, operationalCost: 800_000 },
          tertiary: { facilities: 3, beds: 200, operationalCost: 2_000_000 },
        },
      },
      {
        name: "Zona Urbana Industrial", type: "URBAN", populationPercent: 25,
        povertyRate: 30, infrastructureLevel: 50, accessModifier: 0.3, povertyModifier: 1.1,
        healthCoverage: {
          primary: { facilities: 8, beds: 350, operationalCost: 800_000 },
          secondary: { facilities: 3, beds: 150, operationalCost: 500_000 },
          tertiary: { facilities: 1, beds: 60, operationalCost: 1_200_000 },
        },
      },
      {
        name: "Llanura Agricola", type: "RURAL", populationPercent: 30,
        povertyRate: 45, infrastructureLevel: 30, accessModifier: 0.7, povertyModifier: 1.3,
        healthCoverage: {
          primary: { facilities: 4, beds: 150, operationalCost: 300_000 },
          secondary: { facilities: 1, beds: 40, operationalCost: 100_000 },
          tertiary: { facilities: 0, beds: 0, operationalCost: 0 },
        },
      },
      {
        name: "Costa Pacifica", type: "COASTAL", populationPercent: 25,
        povertyRate: 35, infrastructureLevel: 40, accessModifier: 0.5, povertyModifier: 1.2,
        healthCoverage: {
          primary: { facilities: 5, beds: 200, operationalCost: 500_000 },
          secondary: { facilities: 2, beds: 80, operationalCost: 250_000 },
          tertiary: { facilities: 0, beds: 0, operationalCost: 0 },
        },
      },
    ],
    crisis_economica: [
      {
        name: "Distrito Capital", type: "CAPITAL", populationPercent: 30,
        povertyRate: 15, infrastructureLevel: 65, accessModifier: 0.2, povertyModifier: 0.8,
        healthCoverage: {
          primary: { facilities: 12, beds: 600, operationalCost: 1_200_000 },
          secondary: { facilities: 6, beds: 300, operationalCost: 900_000 },
          tertiary: { facilities: 3, beds: 200, operationalCost: 2_500_000 },
        },
      },
      {
        name: "Cordones Suburbanos", type: "URBAN", populationPercent: 28,
        povertyRate: 25, infrastructureLevel: 45, accessModifier: 0.4, povertyModifier: 1.0,
        healthCoverage: {
          primary: { facilities: 6, beds: 250, operationalCost: 600_000 },
          secondary: { facilities: 3, beds: 120, operationalCost: 400_000 },
          tertiary: { facilities: 1, beds: 50, operationalCost: 1_000_000 },
        },
      },
      {
        name: "Region Agricola Central", type: "RURAL", populationPercent: 22,
        povertyRate: 40, infrastructureLevel: 35, accessModifier: 0.6, povertyModifier: 1.2,
        healthCoverage: {
          primary: { facilities: 4, beds: 150, operationalCost: 350_000 },
          secondary: { facilities: 1, beds: 50, operationalCost: 150_000 },
          tertiary: { facilities: 0, beds: 0, operationalCost: 0 },
        },
      },
      {
        name: "Zona Portuaria", type: "COASTAL", populationPercent: 20,
        povertyRate: 30, infrastructureLevel: 40, accessModifier: 0.5, povertyModifier: 1.1,
        healthCoverage: {
          primary: { facilities: 5, beds: 200, operationalCost: 450_000 },
          secondary: { facilities: 2, beds: 80, operationalCost: 250_000 },
          tertiary: { facilities: 0, beds: 0, operationalCost: 0 },
        },
      },
    ],
    post_conflicto: [
      {
        name: "Capital (Zona Segura)", type: "CAPITAL", populationPercent: 22,
        povertyRate: 30, infrastructureLevel: 40, accessModifier: 0.3, povertyModifier: 1.0,
        healthCoverage: {
          primary: { facilities: 8, beds: 400, operationalCost: 800_000 },
          secondary: { facilities: 4, beds: 200, operationalCost: 600_000 },
          tertiary: { facilities: 2, beds: 100, operationalCost: 1_500_000 },
        },
      },
      {
        name: "Campos de Desplazados Norte", type: "RURAL", populationPercent: 28,
        povertyRate: 60, infrastructureLevel: 15, accessModifier: 0.8, povertyModifier: 1.6,
        healthCoverage: {
          primary: { facilities: 3, beds: 80, operationalCost: 150_000 },
          secondary: { facilities: 0, beds: 0, operationalCost: 0 },
          tertiary: { facilities: 0, beds: 0, operationalCost: 0 },
        },
      },
      {
        name: "Region Fronteriza Este", type: "RURAL", populationPercent: 25,
        povertyRate: 55, infrastructureLevel: 20, accessModifier: 0.9, povertyModifier: 1.5,
        healthCoverage: {
          primary: { facilities: 2, beds: 50, operationalCost: 100_000 },
          secondary: { facilities: 0, beds: 0, operationalCost: 0 },
          tertiary: { facilities: 0, beds: 0, operationalCost: 0 },
        },
      },
      {
        name: "Zona Costera Reconstruida", type: "COASTAL", populationPercent: 25,
        povertyRate: 45, infrastructureLevel: 30, accessModifier: 0.6, povertyModifier: 1.3,
        healthCoverage: {
          primary: { facilities: 4, beds: 150, operationalCost: 300_000 },
          secondary: { facilities: 1, beds: 40, operationalCost: 100_000 },
          tertiary: { facilities: 0, beds: 0, operationalCost: 0 },
        },
      },
    ],
  };

  return presets[preset] ?? presets.estable_democratico;
}

export interface SocialClassData {
  key: string;
  populationPercent: number;
  averageIncome: number;
  approval: number;
  demands: string[];
  educationLevel: number;
  healthAccess: number;
}

export function generateSocialClasses(cfg: PresetConfig): SocialClassData[] {
  return [
    {
      key: "EXTREME_POVERTY",
      populationPercent: cfg.socialClasses.extremePovertyPct,
      averageIncome: 150,
      approval: cfg.baseApproval - 15,
      demands: ["alimentacion", "empleo", "vivienda"],
      educationLevel: 15,
      healthAccess: 25,
    },
    {
      key: "POVERTY",
      populationPercent: cfg.socialClasses.povertyPct,
      averageIncome: 400,
      approval: cfg.baseApproval - 10,
      demands: ["empleo", "seguridad", "salud"],
      educationLevel: 30,
      healthAccess: 45,
    },
    {
      key: "MIDDLE",
      populationPercent: cfg.socialClasses.middlePct,
      averageIncome: 2000,
      approval: cfg.baseApproval,
      demands: ["estabilidad", "educacion", "libertad economica"],
      educationLevel: 65,
      healthAccess: 70,
    },
    {
      key: "ELITE",
      populationPercent: cfg.socialClasses.elitePct,
      averageIncome: 15000,
      approval: cfg.baseApproval - 5,
      demands: ["libertad economica", "baja tributacion", "seguridad juridica"],
      educationLevel: 90,
      healthAccess: 95,
    },
  ];
}

// ─── Catálogo de niveles educativos (F3.1) ─────────────────────────────────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateEducationLevels (education.ts) segun las sub-decisiones reales del
// ministerio, asi que estos valores solo importan como punto de partida
// antes de que se juegue el primer mes.

export interface EducationLevelSeed {
  level: "PRIMARY" | "SECONDARY" | "TERTIARY";
  enrollmentRate: number;
  dropoutRate: number;
  completionRate: number;
  qualityIndex: number;
}

export function generateEducationLevels(cfg: PresetConfig): EducationLevelSeed[] {
  // Paises con mas pobreza arrancan con peor educacion en los 3 niveles,
  // y la brecha entre primaria y superior es mayor cuanto peor el preset
  // (superior es lo primero que se resiente cuando el estado esta debil).
  const povertyPenalty = cfg.povertyRate * 0.4;

  const seed = (base: number, gap: number): EducationLevelSeed => {
    const quality = Math.max(15, base - povertyPenalty - gap);
    const enrollment = Math.max(20, 85 - povertyPenalty - gap * 1.5);
    const dropout = Math.min(50, 8 + povertyPenalty * 0.5 + gap * 0.8);
    return {
      level: "PRIMARY", // sobreescrito por el caller
      enrollmentRate: Math.round(enrollment),
      dropoutRate: Math.round(dropout),
      completionRate: Math.round(enrollment * (1 - dropout / 100)),
      qualityIndex: Math.round(quality),
    };
  };

  return [
    { ...seed(60, 0), level: "PRIMARY" },
    { ...seed(55, 5), level: "SECONDARY" },
    { ...seed(50, 12), level: "TERTIARY" },
  ];
}

// ─── Catálogo del mercado laboral (núcleo común de Trabajo, sept 2026) ──────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateLaborSegments (labor.ts) segun las sub-decisiones reales del
// ministerio, asi que estos valores solo importan como punto de partida
// antes de que se juegue el primer mes.

export interface LaborSegmentSeed {
  segment: "FORMAL" | "INFORMAL";
  share: number;
  protectionCoverage: number;
  productivity: number;
}

export function generateLaborSegments(cfg: PresetConfig): LaborSegmentSeed[] {
  // Paises con mas pobreza arrancan con mas informalidad (menos share
  // FORMAL) y menor proteccion/productividad en ambos segmentos.
  const povertyPenalty = cfg.povertyRate * 0.3;
  const formalShare = Math.max(20, Math.round(65 - povertyPenalty));

  return [
    {
      segment: "FORMAL",
      share: formalShare,
      protectionCoverage: Math.max(15, Math.round(60 - povertyPenalty * 0.6)),
      productivity: Math.max(20, Math.round(55 - povertyPenalty * 0.4)),
    },
    {
      segment: "INFORMAL",
      share: 100 - formalShare,
      protectionCoverage: Math.max(5, Math.round(15 - povertyPenalty * 0.2)),
      productivity: Math.max(15, Math.round(35 - povertyPenalty * 0.3)),
    },
  ];
}

// ─── Catálogo de investigación (núcleo común de Ciencia y Tecnología, sept 2026) ─
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateScienceFields (science-tech.ts) segun las sub-decisiones reales del
// ministerio, asi que estos valores solo importan como punto de partida
// antes de que se juegue el primer mes.

export interface ScienceFieldSeed {
  field: "BASIC" | "APPLIED";
  outputIndex: number;
  commercializationRate: number;
}

export function generateScienceFields(): ScienceFieldSeed[] {
  return [
    { field: "BASIC", outputIndex: 40, commercializationRate: 8 },
    { field: "APPLIED", outputIndex: 40, commercializationRate: 20 },
  ];
}

// ─── Catálogo de sectores económicos (F3.2) ────────────────────────────────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateEconomicSectors (economic-sectors.ts) segun politicaIndustrial y la
// eficiencia real del ministerio.

export interface EconomicSectorSeed {
  sector: "PRIMARY" | "INDUSTRIAL" | "SERVICES";
  productivity: number;
  outputShare: number;
}

export function generateEconomicSectors(cfg: PresetConfig): EconomicSectorSeed[] {
  // Paises con mas desempleo/pobreza arrancan con menor productividad,
  // mas marcada en INDUSTRIAL/SERVICES (sectores de economia desarrollada)
  // que en PRIMARY (subsistencia, mas resistente a la crisis).
  const developmentPenalty = cfg.unemploymentRate * 0.8 + cfg.povertyRate * 0.3;

  return [
    { sector: "PRIMARY", productivity: Math.max(20, Math.round(55 - developmentPenalty * 0.3)), outputShare: 40 },
    { sector: "INDUSTRIAL", productivity: Math.max(15, Math.round(50 - developmentPenalty * 0.6)), outputShare: 35 },
    { sector: "SERVICES", productivity: Math.max(15, Math.round(45 - developmentPenalty * 0.7)), outputShare: 25 },
  ];
}

// ─── Catálogo de categorías de crimen (F3.3) ───────────────────────────────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateSecurityCategories (security.ts) segun patrullajeUrbano/politicaDrogas
// y la eficiencia real del ministerio.

export interface SecurityCategorySeed {
  category: "VIOLENT" | "PROPERTY" | "DRUG_TRAFFICKING";
  incidenceRate: number;
  clearanceRate: number;
}

export function generateSecurityCategories(cfg: PresetConfig): SecurityCategorySeed[] {
  // Paises con mas pobreza/desempleo arrancan con mas incidencia, mas
  // marcada en PROPERTY (crimen ligado a necesidad economica) que en
  // VIOLENT o DRUG_TRAFFICKING.
  const socialPenalty = cfg.povertyRate * 0.3 + cfg.unemploymentRate * 0.3;

  return [
    { category: "VIOLENT", incidenceRate: Math.min(80, Math.round(28 + socialPenalty * 0.4)), clearanceRate: 40 },
    { category: "PROPERTY", incidenceRate: Math.min(80, Math.round(30 + socialPenalty * 0.7)), clearanceRate: 35 },
    { category: "DRUG_TRAFFICKING", incidenceRate: Math.min(80, Math.round(24 + socialPenalty * 0.3)), clearanceRate: 30 },
  ];
}

// ─── Catálogo de ramas militares (F3.4) ─────────────────────────────────────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateDefenseBranches (defense.ts) segun gastoEquipamiento/tropasActivas y
// la subordinacion militar/corrupcion real del ministerio.

export interface DefenseBranchSeed {
  branch: "ARMY" | "NAVY" | "AIR_FORCE";
  readiness: number;
  loyalty: number;
}

export function generateDefenseBranches(cfg: PresetConfig): DefenseBranchSeed[] {
  // Regimenes con baja subordinacion militar arrancan con lealtad mas baja
  // (mas cerca del umbral de riesgo de golpe), especialmente en ARMY (la
  // rama históricamente mas golpista en la literatura comparada).
  const loyaltyPenalty = Math.max(0, 60 - cfg.regimeMetrics.militarySubordination) * 0.3;

  return [
    { branch: "ARMY", readiness: 45, loyalty: Math.max(15, Math.round(55 - loyaltyPenalty * 1.2)) },
    { branch: "NAVY", readiness: 40, loyalty: Math.max(20, Math.round(55 - loyaltyPenalty * 0.8)) },
    { branch: "AIR_FORCE", readiness: 40, loyalty: Math.max(20, Math.round(55 - loyaltyPenalty * 0.8)) },
  ];
}

// ─── Catálogo de tipos de caso judicial (F3.5) ──────────────────────────────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateJusticeCaseloads (justice-caseload.ts), que ademas lee el caseload
// real de state.judicialCases (0 al arrancar la partida).

export interface JusticeCaseloadSeed {
  caseType: "CORRUPTION" | "CRIMINAL" | "CIVIL";
  backlogRate: number;
  convictionRate: number;
}

export function generateJusticeCaseloads(cfg: PresetConfig): JusticeCaseloadSeed[] {
  // Regimenes con corrupcion inicial alta arrancan con mas mora y menos
  // condenas en CORRUPTION especificamente (captura judicial incipiente).
  const corruptionPenalty = cfg.initialCorruption * 0.3;

  return [
    { caseType: "CORRUPTION", backlogRate: Math.min(80, Math.round(35 + corruptionPenalty * 0.5)), convictionRate: Math.max(15, Math.round(40 - corruptionPenalty * 0.4)) },
    { caseType: "CRIMINAL", backlogRate: 40, convictionRate: 40 },
    { caseType: "CIVIL", backlogRate: 35, convictionRate: 45 },
  ];
}

// ─── Catálogo de sectores agrícolas (F3.6) ──────────────────────────────────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateAgricultureSectors (agriculture.ts) segun subsidioPequenoProductor/
// infraestructuraRural y la eficiencia real del ministerio.

export interface AgricultureSectorSeed {
  sector: "SMALLHOLDER" | "AGROINDUSTRY";
  yield: number;
  landShare: number;
}

export function generateAgricultureSectors(cfg: PresetConfig): AgricultureSectorSeed[] {
  // Paises con mas pobreza rural (proxy: povertyRate general) arrancan con
  // menor rendimiento en ambos sectores, algo mas marcado en AGROINDUSTRY
  // (mas sensible a la falta de credito/insumos industriales).
  const developmentPenalty = cfg.povertyRate * 0.25;

  return [
    { sector: "SMALLHOLDER", yield: Math.max(15, Math.round(40 - developmentPenalty * 0.4)), landShare: 50 },
    { sector: "AGROINDUSTRY", yield: Math.max(15, Math.round(40 - developmentPenalty * 0.6)), landShare: 50 },
  ];
}

// ─── Catálogo de cobertura de programas sociales (F3.7) ─────────────────────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateSocialProgramCoverages (social-development.ts) segun focalizacion/
// prioridad demografica y la eficiencia real del ministerio.

export interface SocialProgramCoverageSeed {
  group: "CHILDREN" | "ELDERLY" | "WOMEN";
  coverageRate: number;
  effectivenessRate: number;
}

export function generateSocialProgramCoverages(cfg: PresetConfig): SocialProgramCoverageSeed[] {
  // Paises con mas pobreza arrancan con menor cobertura en los 3 grupos —
  // el estado tiene menos capacidad de llegar a quienes mas lo necesitan.
  const povertyPenalty = cfg.povertyRate * 0.25;

  return [
    { group: "CHILDREN", coverageRate: Math.max(10, Math.round(30 - povertyPenalty * 0.4)), effectivenessRate: 35 },
    { group: "ELDERLY", coverageRate: Math.max(10, Math.round(30 - povertyPenalty * 0.4)), effectivenessRate: 35 },
    { group: "WOMEN", coverageRate: Math.max(10, Math.round(30 - povertyPenalty * 0.4)), effectivenessRate: 35 },
  ];
}

// ─── Catálogo de tipos de infraestructura (F5.1) ────────────────────────────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updateInfrastructures (infrastructure.ts) segun inversionMantenimiento/
// priorizacionUrbanoRural y la eficiencia real del ministerio.

export interface InfrastructureSeed {
  type: "ENERGY" | "WATER" | "ROADS" | "RAIL" | "INTERNET" | "HOUSING";
  coveragePercent: number;
  maintenanceCost: number;
  condition: number;
}

export function generateInfrastructures(cfg: PresetConfig): InfrastructureSeed[] {
  // Paises con mas pobreza arrancan con menor cobertura en los 6 tipos,
  // algo mas marcado en los tipos de mayor costo de despliegue (RAIL, INTERNET).
  const developmentPenalty = cfg.povertyRate * 0.3;

  const base = (typePenaltyFactor: number): number => Math.max(15, Math.round(45 - developmentPenalty * typePenaltyFactor));

  return [
    { type: "ENERGY", coveragePercent: base(0.5), maintenanceCost: 2_000_000, condition: 40 },
    { type: "WATER", coveragePercent: base(0.6), maintenanceCost: 1_500_000, condition: 40 },
    { type: "ROADS", coveragePercent: base(0.4), maintenanceCost: 1_800_000, condition: 40 },
    { type: "RAIL", coveragePercent: base(0.9), maintenanceCost: 2_500_000, condition: 35 },
    { type: "INTERNET", coveragePercent: base(0.8), maintenanceCost: 1_000_000, condition: 45 },
    { type: "HOUSING", coveragePercent: base(0.7), maintenanceCost: 1_200_000, condition: 40 },
  ];
}

// ─── Catálogo de países vecinos (F5.2) ──────────────────────────────────────
// Semilla inicial simple: el motor recalcula relationStatus desde el primer
// turno via updateCountries (geopolitics.ts) según el régimen político.

export interface CountrySeed {
  name: string;
  relationStatus: "ALLY" | "NEUTRAL" | "HOSTILE";
  militaryPower: number;
  economicPower: number;
  isNeighbor: boolean;
}

const NEIGHBOR_COUNTRY_NAMES = ["Valdoria", "Nortelia", "Kastran", "Aurelia del Sur", "Federación de Bresk"];

export function generateCountries(): CountrySeed[] {
  return NEIGHBOR_COUNTRY_NAMES.map((name, i) => ({
    name,
    relationStatus: "NEUTRAL",
    militaryPower: 40 + i * 8,
    economicPower: 45 + i * 7,
    isNeighbor: true,
  }));
}

// ─── Catálogo de tramos etarios — demografía detallada (PHASE2.md §6) ───────
// Semilla inicial simple: el motor recalcula todo desde el primer turno via
// updatePopulationSegments (demographics.ts). Paises mas pobres arrancan con
// piramide mas joven (mas CHILDREN, menos ELDERLY) — patron demografico real.

export interface PopulationSegmentSeed {
  ageGroup: "CHILDREN" | "WORKING_AGE" | "ELDERLY";
  populationPercent: number;
  birthRate: number;
  deathRate: number;
}

export function generatePopulationSegments(cfg: PresetConfig): PopulationSegmentSeed[] {
  const youthBias = Math.min(10, cfg.povertyRate * 0.15);

  return [
    { ageGroup: "CHILDREN", populationPercent: Math.round(25 + youthBias), birthRate: 15, deathRate: 8 },
    { ageGroup: "WORKING_AGE", populationPercent: Math.round(60 - youthBias * 0.6), birthRate: 15, deathRate: 4 },
    { ageGroup: "ELDERLY", populationPercent: Math.round(15 - youthBias * 0.4), birthRate: 15, deathRate: 45 },
  ];
}

export interface MediaData {
  name: string;
  type: string;
  ideologicalAffinity: { economic: number; social: number; authority: number };
  reach: number;
  credibility: number;
  governmentAffinity: number;
}

export function generateMedia(): MediaData[] {
  return [
    {
      name: "Canal Nacional",
      type: "TV",
      ideologicalAffinity: { economic: 20, social: -10, authority: 30 },
      reach: 70, credibility: 40, governmentAffinity: 60,
    },
    {
      name: "La Gaceta Oficial",
      type: "NEWSPAPER",
      ideologicalAffinity: { economic: 10, social: -20, authority: 40 },
      reach: 35, credibility: 25, governmentAffinity: 80,
    },
    {
      name: "El Independiente",
      type: "NEWSPAPER",
      ideologicalAffinity: { economic: 0, social: 30, authority: -20 },
      reach: 50, credibility: 75, governmentAffinity: 0,
    },
    {
      name: "El Correo de la Tarde",
      type: "NEWSPAPER",
      ideologicalAffinity: { economic: 40, social: -10, authority: 10 },
      reach: 40, credibility: 60, governmentAffinity: -25,
    },
    {
      name: "Voz Ciudadana Digital",
      type: "DIGITAL",
      ideologicalAffinity: { economic: -30, social: 50, authority: -50 },
      reach: 45, credibility: 55, governmentAffinity: -40,
    },
  ];
}

// ─── Catálogo de enfermedades (Salud-3A Capa C) ────────────────────────────
// Fuente única usada tanto al crear una partida nueva (seed-game.ts) como al
// hacer backfill de partidas existentes (lib/seed-integrity.ts). Antes vivía
// duplicada verbatim en 3 archivos — ver KNOWN_ISSUES.md #2.

export interface DiseaseSeed {
  name: string;
  category: string;
  contagionRate: number;
  mortalityRate: number;
  prevalenceBase: number;
  hasVaccine: boolean;
  preventionSensitivity: number;
  monthlyCostPerPatient: number;
  classAffinity: Record<string, number>;
}

export const DISEASE_CATALOG: DiseaseSeed[] = [
  { name: "Gripe estacional", category: "TRANSMISSIBLE", contagionRate: 0.15, mortalityRate: 0.001, prevalenceBase: 10, hasVaccine: true, preventionSensitivity: 0.8, monthlyCostPerPatient: 200, classAffinity: { EXTREME_POVERTY: 1.0, POVERTY: 1.0, MIDDLE: 1.0, ELITE: 1.0 } },
  { name: "Dengue", category: "TRANSMISSIBLE", contagionRate: 0.08, mortalityRate: 0.005, prevalenceBase: 5, hasVaccine: false, preventionSensitivity: 0.6, monthlyCostPerPatient: 500, classAffinity: { EXTREME_POVERTY: 1.5, POVERTY: 1.3, MIDDLE: 0.7, ELITE: 0.5 } },
  { name: "Tuberculosis", category: "TRANSMISSIBLE", contagionRate: 0.03, mortalityRate: 0.02, prevalenceBase: 3, hasVaccine: true, preventionSensitivity: 0.5, monthlyCostPerPatient: 1200, classAffinity: { EXTREME_POVERTY: 2.0, POVERTY: 1.5, MIDDLE: 0.5, ELITE: 0.2 } },
  { name: "VIH", category: "TRANSMISSIBLE", contagionRate: 0.01, mortalityRate: 0.05, prevalenceBase: 2, hasVaccine: false, preventionSensitivity: 0.7, monthlyCostPerPatient: 3000, classAffinity: { EXTREME_POVERTY: 1.0, POVERTY: 1.0, MIDDLE: 1.0, ELITE: 1.0 } },
  { name: "COVID-X", category: "TRANSMISSIBLE", contagionRate: 0.20, mortalityRate: 0.015, prevalenceBase: 1, hasVaccine: true, preventionSensitivity: 0.9, monthlyCostPerPatient: 1500, classAffinity: { EXTREME_POVERTY: 1.0, POVERTY: 1.0, MIDDLE: 1.0, ELITE: 1.2 } },
  { name: "Parasitos", category: "TRANSMISSIBLE", contagionRate: 0.06, mortalityRate: 0.002, prevalenceBase: 8, hasVaccine: false, preventionSensitivity: 0.4, monthlyCostPerPatient: 300, classAffinity: { EXTREME_POVERTY: 2.5, POVERTY: 1.8, MIDDLE: 0.5, ELITE: 0.1 } },
  { name: "Neumonia", category: "TRANSMISSIBLE", contagionRate: 0.04, mortalityRate: 0.03, prevalenceBase: 4, hasVaccine: true, preventionSensitivity: 0.6, monthlyCostPerPatient: 2000, classAffinity: { EXTREME_POVERTY: 1.3, POVERTY: 1.2, MIDDLE: 0.8, ELITE: 0.7 } },
  { name: "Diabetes", category: "CHRONIC", contagionRate: 0, mortalityRate: 0.01, prevalenceBase: 8, hasVaccine: false, preventionSensitivity: 0.5, monthlyCostPerPatient: 800, classAffinity: { EXTREME_POVERTY: 0.7, POVERTY: 0.8, MIDDLE: 1.3, ELITE: 1.2 } },
  { name: "Hipertension", category: "CHRONIC", contagionRate: 0, mortalityRate: 0.008, prevalenceBase: 14, hasVaccine: false, preventionSensitivity: 0.5, monthlyCostPerPatient: 600, classAffinity: { EXTREME_POVERTY: 0.6, POVERTY: 0.8, MIDDLE: 1.2, ELITE: 1.3 } },
  { name: "Cancer", category: "CHRONIC", contagionRate: 0, mortalityRate: 0.04, prevalenceBase: 2.5, hasVaccine: false, preventionSensitivity: 0.3, monthlyCostPerPatient: 5000, classAffinity: { EXTREME_POVERTY: 0.8, POVERTY: 0.9, MIDDLE: 1.0, ELITE: 1.1 } },
  { name: "EPOC", category: "CHRONIC", contagionRate: 0, mortalityRate: 0.02, prevalenceBase: 4, hasVaccine: false, preventionSensitivity: 0.3, monthlyCostPerPatient: 1000, classAffinity: { EXTREME_POVERTY: 1.0, POVERTY: 1.0, MIDDLE: 1.0, ELITE: 1.0 } },
  { name: "Depresion", category: "MENTAL_HEALTH", contagionRate: 0, mortalityRate: 0.001, prevalenceBase: 12, hasVaccine: false, preventionSensitivity: 0.5, monthlyCostPerPatient: 400, classAffinity: { EXTREME_POVERTY: 0.8, POVERTY: 0.9, MIDDLE: 1.3, ELITE: 1.0 } },
  { name: "Ansiedad", category: "MENTAL_HEALTH", contagionRate: 0, mortalityRate: 0.001, prevalenceBase: 10, hasVaccine: false, preventionSensitivity: 0.5, monthlyCostPerPatient: 350, classAffinity: { EXTREME_POVERTY: 0.8, POVERTY: 0.9, MIDDLE: 1.3, ELITE: 1.0 } },
  { name: "Adicciones", category: "MENTAL_HEALTH", contagionRate: 0, mortalityRate: 0.005, prevalenceBase: 5, hasVaccine: false, preventionSensitivity: 0.4, monthlyCostPerPatient: 900, classAffinity: { EXTREME_POVERTY: 1.4, POVERTY: 1.3, MIDDLE: 0.8, ELITE: 0.7 } },
];

// ─── Comercio exterior inicial (Salud-3B-i) ────────────────────────────────
// Fuente única usada tanto al crear una partida nueva como al hacer backfill
// de partidas existentes. Antes vivía duplicada verbatim en 3 archivos.

export interface TradeGoodSeed {
  key: string;
  category: string;
  name: string;
  description: string;
  baseCostPerUnit: number;
  unitDescription: string;
  demandPerCapita: number;
}

export interface TradeFlowSeed {
  goodKey: string;
  direction: "IMPORT" | "EXPORT";
  monthlyVolume: number;
  targetVolume: number;
  unitCost: number;
  monthlyCost: number;
}

/** Demanda base por habitante usada para dimensionar los flujos iniciales. */
export const TRADE_DEMAND_PER_CAPITA = 0.00001;

/**
 * Genera el catálogo de bienes comerciables y sus flujos de importación
 * iniciales (mix 70% genéricos / 30% marca), dimensionados por población.
 * Función pura — usada tanto por seed-game.ts (partida nueva) como por
 * lib/seed-integrity.ts (backfill de partidas existentes).
 */
/** Demanda per capita de granos basicos: 1 unidad = racion mensual para 500 personas (F3.6). */
export const FOOD_STAPLE_DEMAND_PER_CAPITA = 0.002;

export function generateTradeGoodsAndFlows(population: number): {
  goods: TradeGoodSeed[];
  flows: TradeFlowSeed[];
} {
  const demandBase = Math.ceil(population * TRADE_DEMAND_PER_CAPITA);
  const genericVolume = Math.ceil(demandBase * 0.7);
  const brandVolume = Math.ceil(demandBase * 0.3);
  // F3.6: cobertura inicial 60% via importacion — el resto lo cubre la
  // produccion domestica de AgricultureSector (ver calculateFoodImportCoverage).
  const foodStapleDemand = Math.ceil(population * FOOD_STAPLE_DEMAND_PER_CAPITA);
  const foodStapleVolume = Math.ceil(foodStapleDemand * 0.6);

  const goods: TradeGoodSeed[] = [
    {
      key: "medicamentos_genericos",
      category: "MEDICAMENTS_GENERIC",
      name: "Medicamentos genéricos",
      description: "Medicamentos esenciales de bajo costo para cobertura basica",
      baseCostPerUnit: 50,
      unitDescription: "Tratamiento mensual para 100 personas",
      demandPerCapita: TRADE_DEMAND_PER_CAPITA,
    },
    {
      key: "medicamentos_marca",
      category: "MEDICAMENTS_BRAND",
      name: "Medicamentos de marca",
      description: "Farmacos de patente con mayor efectividad y menor mortalidad",
      baseCostPerUnit: 200,
      unitDescription: "Tratamiento mensual para 100 personas",
      demandPerCapita: TRADE_DEMAND_PER_CAPITA,
    },
    {
      key: "granos_basicos",
      category: "AGRICULTURAL_STAPLE",
      name: "Granos básicos",
      description: "Cereales y granos esenciales para complementar la producción agrícola nacional",
      baseCostPerUnit: 30,
      unitDescription: "Ración mensual para 500 personas",
      demandPerCapita: FOOD_STAPLE_DEMAND_PER_CAPITA,
    },
    // F4.3 (Fase 4, Economía — comercio exterior): primer bien de EXPORT del
    // juego. demandPerCapita no aplica (no hay "demanda" de exportar, el
    // volumen sale del excedente de industrial_output — ver
    // calculateExportableIndustrialSurplus en economic-sectors.ts) — se deja
    // en 0 para no confundir con los bienes de IMPORT.
    {
      key: "manufacturas_industriales",
      category: "INDUSTRIAL_MANUFACTURED",
      name: "Manufacturas industriales",
      description: "Excedente de producción industrial vendido a mercados externos",
      baseCostPerUnit: BALANCE.ECONOMY_EXPORT_UNIT_PRICE,
      unitDescription: "Lote de manufacturas industriales",
      demandPerCapita: 0,
    },
  ];

  const flows: TradeFlowSeed[] = [
    {
      goodKey: "medicamentos_genericos",
      direction: "IMPORT",
      monthlyVolume: genericVolume,
      targetVolume: genericVolume,
      unitCost: 50,
      monthlyCost: genericVolume * 50,
    },
    {
      goodKey: "medicamentos_marca",
      direction: "IMPORT",
      monthlyVolume: brandVolume,
      targetVolume: brandVolume,
      unitCost: 200,
      monthlyCost: brandVolume * 200,
    },
    {
      goodKey: "granos_basicos",
      direction: "IMPORT",
      monthlyVolume: foodStapleVolume,
      targetVolume: foodStapleVolume,
      unitCost: 30,
      monthlyCost: foodStapleVolume * 30,
    },
    // F4.3: flujo de EXPORT — volumen/costo en 0 al sembrar, processTradeFlows
    // los recalcula cada turno desde el excedente real de industrial_output
    // (que arranca en 0 hasta que Economía acumule stock). targetVolume no se
    // usa para EXPORT (es automático, sin sub-decisión de jugador).
    {
      goodKey: "manufacturas_industriales",
      direction: "EXPORT",
      monthlyVolume: 0,
      targetVolume: 0,
      unitCost: BALANCE.ECONOMY_EXPORT_UNIT_PRICE,
      monthlyCost: 0,
    },
  ];

  return { goods, flows };
}

export const LAW_CATALOG = [
  { key: "subsidio-alimentario", name: "Subsidio Alimentario", description: "Programa de subsidio directo para alimentos basicos a familias de bajos recursos.", effectsJson: { povertyRate: -5, approval: { EXTREME_POVERTY: 8, POVERTY: 4, MIDDLE: -1, ELITE: -2 } }, idealIdeology: { economic: -60, social: 40, authority: -10 }, cost: 500000000 },
  { key: "impuesto-progresivo", name: "Impuesto Progresivo a la Renta", description: "Sistema impositivo donde los que mas ganan pagan mayor porcentaje.", effectsJson: { taxRevenue: 15, approval: { EXTREME_POVERTY: 5, POVERTY: 3, MIDDLE: 0, ELITE: -8 }, gini: -3 }, idealIdeology: { economic: -70, social: 30, authority: 0 }, cost: 0 },
  { key: "ley-anticorrupcion", name: "Ley Anticorrupcion Integral", description: "Endurece penas por corrupcion y crea mecanismos de control.", effectsJson: { corruption: -10, transparency: 15, approval: { EXTREME_POVERTY: 3, POVERTY: 3, MIDDLE: 5, ELITE: -2 } }, idealIdeology: { economic: 0, social: 30, authority: 0 }, cost: 200000000 },
  { key: "servicio-militar-obligatorio", name: "Servicio Militar Obligatorio", description: "Establece el servicio militar obligatorio para jovenes de 18 anios.", effectsJson: { defenseEfficiency: 10, approval: { EXTREME_POVERTY: -2, POVERTY: -5, MIDDLE: -3, ELITE: 2 }, civilLiberties: -5 }, idealIdeology: { economic: 20, social: -30, authority: 50 }, cost: 300000000 },
  { key: "educacion-publica-gratuita", name: "Educacion Publica Gratuita Universal", description: "Garantiza acceso gratuito a todos los niveles educativos.", effectsJson: { educationLevel: 15, approval: { EXTREME_POVERTY: 8, POVERTY: 7, MIDDLE: 5, ELITE: -1 } }, idealIdeology: { economic: -30, social: 60, authority: 0 }, cost: 800000000 },
  { key: "salud-universal", name: "Sistema de Salud Universal", description: "Cobertura medica garantizada para todos los ciudadanos.", effectsJson: { sickRate: -8, approval: { EXTREME_POVERTY: 10, POVERTY: 8, MIDDLE: 6, ELITE: -1 } }, idealIdeology: { economic: -40, social: 50, authority: 0 }, cost: 1000000000 },
  { key: "liberalizacion-economica", name: "Liberalizacion Economica", description: "Reduce regulaciones, aranceles y barreras comerciales.", effectsJson: { gdp: 10, taxRevenue: -5, approval: { EXTREME_POVERTY: -5, POVERTY: -3, MIDDLE: 2, ELITE: 8 }, gini: 5 }, idealIdeology: { economic: 80, social: -20, authority: -30 }, cost: 0 },
  { key: "estado-emergencia", name: "Estado de Emergencia Nacional", description: "Otorga poderes especiales al ejecutivo para manejar crisis.", effectsJson: { civilLiberties: -15, powerConcentration: 10, approval: { EXTREME_POVERTY: 0, POVERTY: -2, MIDDLE: -5, ELITE: 5 } }, idealIdeology: { economic: 30, social: -40, authority: 80 }, cost: 100000000 },
  { key: "reforma-judicial", name: "Reforma del Poder Judicial", description: "Reestructura el sistema judicial para mayor independencia.", effectsJson: { judicialIndependence: 20, corruption: -5, approval: { EXTREME_POVERTY: 2, POVERTY: 3, MIDDLE: 5, ELITE: 0 } }, idealIdeology: { economic: 0, social: 40, authority: -20 }, cost: 400000000 },
  { key: "ley-transparencia", name: "Ley de Transparencia y Acceso a la Informacion", description: "Obliga al gobierno a publicar todos sus actos y gastos.", effectsJson: { transparency: 20, corruption: -8, approval: { EXTREME_POVERTY: 2, POVERTY: 3, MIDDLE: 6, ELITE: 2 } }, idealIdeology: { economic: -10, social: 50, authority: -30 }, cost: 100000000 },
  { key: "libertad-prensa", name: "Libertad de Prensa Garantizada", description: "Prohibe la censura estatal y protege a periodistas.", effectsJson: { pressFreedom: 25, approval: { EXTREME_POVERTY: 1, POVERTY: 3, MIDDLE: 7, ELITE: 4 } }, idealIdeology: { economic: -20, social: 70, authority: -50 }, cost: 50000000 },
  { key: "censura-medios", name: "Ley de Regulacion de Contenidos Mediaticos", description: "Permite al gobierno controlar contenidos 'perjudiciales' en medios.", effectsJson: { pressFreedom: -20, powerConcentration: 10, approval: { EXTREME_POVERTY: -1, POVERTY: -3, MIDDLE: -8, ELITE: 2 } }, idealIdeology: { economic: 30, social: -60, authority: 70 }, cost: 50000000 },
  { key: "reforma-constitucional", name: "Reforma Constitucional", description: "Modifica articulos clave de la constitucion para cambiar el equilibrio de poderes.", effectsJson: { powerConcentration: 15, judicialIndependence: -10, politicalPluralism: -5, approval: { EXTREME_POVERTY: -2, POVERTY: -3, MIDDLE: -6, ELITE: 5 } }, idealIdeology: { economic: 10, social: -20, authority: 60 }, cost: 100000000 },
  { key: "despenalizacion-aborto", name: "Despenalizacion del Aborto", description: "Elimina las sanciones penales por interrupcion del embarazo.", effectsJson: { approval: { EXTREME_POVERTY: -1, POVERTY: 0, MIDDLE: 5, ELITE: 3 }, civilLiberties: 10 }, idealIdeology: { economic: -10, social: 80, authority: -30 }, cost: 0 },
  { key: "ley-antimonopolios", name: "Ley Anti-Monopolios y Competencia", description: "Impide la concentracion excesiva de mercado y promueve competencia.", effectsJson: { gdp: 5, gini: -4, approval: { EXTREME_POVERTY: 3, POVERTY: 4, MIDDLE: 3, ELITE: -6 } }, idealIdeology: { economic: -30, social: 20, authority: 0 }, cost: 150000000 },

  // ── Nuevas leyes (fase 2) ──────────────────────────────────────────────
  { key: "reforma-policial", name: "Reforma Policial", description: "Reestructura las fuerzas de seguridad con mejor entrenamiento y control interno.", effectsJson: { crimeRate: -8, civilLiberties: -3, powerConcentration: 3, monthlyCost: 400000000, approval: { EXTREME_POVERTY: -1, POVERTY: -2, MIDDLE: 4, ELITE: 5 } }, idealIdeology: { economic: 10, social: -10, authority: 30 }, cost: 400000000 },
  { key: "reforma-agraria", name: "Reforma Agraria", description: "Redistribuye tierras improductivas a pequenos agricultores y campesinos.", effectsJson: { foodSecurity: 10, povertyRate: -3, monthlyCost: 300000000, approval: { EXTREME_POVERTY: 10, POVERTY: 8, MIDDLE: 2, ELITE: -8 } }, idealIdeology: { economic: -60, social: 30, authority: -10 }, cost: 300000000 },
  { key: "privatizacion-empresas", name: "Privatizacion de Empresas Publicas", description: "Vende empresas estatales al sector privado para reducir el gasto publico.", effectsJson: { gdp: 8, gini: 3, unemploymentRate: 2, taxRevenue: 8, approval: { EXTREME_POVERTY: -3, POVERTY: -5, MIDDLE: 2, ELITE: 10 } }, idealIdeology: { economic: 80, social: -10, authority: -20 }, cost: -2000000000 },
  { key: "control-precios", name: "Control de Precios", description: "Establece precios maximos para productos de primera necesidad.", effectsJson: { inflation: -5, gdp: -3, foodSecurity: 3, monthlyCost: 100000000, approval: { EXTREME_POVERTY: 8, POVERTY: 6, MIDDLE: 2, ELITE: -5 } }, idealIdeology: { economic: -50, social: 20, authority: 30 }, cost: 100000000 },
  { key: "amnistia-fiscal", name: "Amnistia Fiscal", description: "Permite regularizar capitales no declarados con una tasa reducida por 24 meses.", effectsJson: { taxRevenue: 15, transparency: -5, approval: { EXTREME_POVERTY: -1, POVERTY: -1, MIDDLE: 2, ELITE: 8 } }, idealIdeology: { economic: 60, social: -20, authority: 0 }, cost: 50000000 },
  { key: "ley-proteccion-ambiental", name: "Ley de Proteccion Ambiental", description: "Impone limites de emisiones y crea areas naturales protegidas.", effectsJson: { sickRate: -3, foodSecurity: 5, gdp: -2, monthlyCost: 350000000, approval: { EXTREME_POVERTY: 2, POVERTY: 3, MIDDLE: 6, ELITE: -3 } }, idealIdeology: { economic: -20, social: 60, authority: -10 }, cost: 350000000 },
  { key: "reforma-previsional", name: "Reforma Previsional", description: "Crea un sistema de pensiones solidario con cobertura universal.", effectsJson: { povertyRate: -4, monthlyCost: 800000000, approval: { EXTREME_POVERTY: 10, POVERTY: 8, MIDDLE: 6, ELITE: -8 } }, idealIdeology: { economic: -40, social: 50, authority: -10 }, cost: 800000000 },
  { key: "inversion-extranjera", name: "Ley de Inversion Extranjera", description: "Ofrece garantias y beneficios fiscales a inversores internacionales.", effectsJson: { gdp: 10, gini: 2, unemploymentRate: -5, monthlyCost: 200000000, approval: { EXTREME_POVERTY: -2, POVERTY: 0, MIDDLE: 3, ELITE: 8 } }, idealIdeology: { economic: 70, social: -10, authority: -30 }, cost: 200000000 },
  { key: "plan-vivienda", name: "Plan Nacional de Vivienda", description: "Construye viviendas sociales y otorga creditos blandos para primera vivienda.", effectsJson: { povertyRate: -3, unemploymentRate: -2, monthlyCost: 600000000, approval: { EXTREME_POVERTY: 10, POVERTY: 8, MIDDLE: 5, ELITE: -2 } }, idealIdeology: { economic: -30, social: 50, authority: 0 }, cost: 600000000 },
  { key: "reeleccion-indefinida", name: "Reeleccion Indefinida", description: "Elimina el limite constitucional de mandatos para el ejecutivo.", effectsJson: { powerConcentration: 10, politicalPluralism: -10, approval: { EXTREME_POVERTY: -2, POVERTY: -2, MIDDLE: -5, ELITE: 3 } }, idealIdeology: { economic: 20, social: -30, authority: 80 }, cost: 50000000 },

  // ── Leyes inspiradas en eventos reales ──────────────────────────────────
  { key: "plan-control-territorial", name: "Plan Control Territorial", description: "Regimen de excepcion con despliegue militar masivo para combatir el crimen organizado. Inspirado en El Salvador.", effectsJson: { crimeRate: -12, civilLiberties: -8, powerConcentration: 5, monthlyCost: 500000000, approval: { EXTREME_POVERTY: 5, POVERTY: 6, MIDDLE: 4, ELITE: 3 } }, idealIdeology: { economic: 20, social: -30, authority: 60 }, cost: 500000000 },
  { key: "ley-patriota", name: "Ley Patriota", description: "Amplia los poderes de vigilancia estatal y agencias de inteligencia para prevenir amenazas. Inspirada en EEUU.", effectsJson: { crimeRate: -5, civilLiberties: -10, powerConcentration: 5, monthlyCost: 300000000, approval: { EXTREME_POVERTY: -1, POVERTY: -2, MIDDLE: -3, ELITE: 5 } }, idealIdeology: { economic: 30, social: -50, authority: 70 }, cost: 300000000 },
  { key: "policia-comunitaria", name: "Policia Comunitaria", description: "Modelo de policia de proximidad con agentes integrados en los barrios. Inspirado en el sistema Koban japones.", effectsJson: { crimeRate: -4, civilLiberties: 3, monthlyCost: 200000000, approval: { EXTREME_POVERTY: 6, POVERTY: 5, MIDDLE: 4, ELITE: 2 } }, idealIdeology: { economic: 0, social: 30, authority: -20 }, cost: 200000000 },

  { key: "operacion-lava-jato", name: "Operacion Lava Jato", description: "Investigacion masiva anticorrupcion con fiscales y jueces independientes. Inspirada en Brasil.", effectsJson: { corruption: -15, judicialIndependence: 10, monthlyCost: 100000000, approval: { EXTREME_POVERTY: 5, POVERTY: 6, MIDDLE: 3, ELITE: -8 } }, idealIdeology: { economic: 0, social: 40, authority: -10 }, cost: 100000000 },
  { key: "extincion-dominio", name: "Ley de Extincion de Dominio", description: "Confisca bienes adquiridos ilicitamente sin necesidad de sentencia penal firme. Inspirada en Peru y Colombia.", effectsJson: { corruption: -8, transparency: 5, approval: { EXTREME_POVERTY: 4, POVERTY: 5, MIDDLE: 4, ELITE: -5 } }, idealIdeology: { economic: -10, social: 20, authority: 20 }, cost: -500000000 },
  { key: "contraloria-ciudadana", name: "Contraloria Ciudadana", description: "Auditoria social con participacion de la ciudadania en la fiscalizacion del gasto publico.", effectsJson: { transparency: 10, corruption: -5, monthlyCost: 150000000, approval: { EXTREME_POVERTY: 3, POVERTY: 4, MIDDLE: 5, ELITE: -2 } }, idealIdeology: { economic: -10, social: 50, authority: -20 }, cost: 150000000 },

  { key: "autogolpe-constitucional", name: "Autogolpe Constitucional", description: "Disuelve el Congreso por decreto ejecutivo y concentra el poder. Inspirado en el autogolpe de Fujimori en Peru.", effectsJson: { powerConcentration: 20, judicialIndependence: -15, politicalPluralism: -20, civilLiberties: -10, approval: { EXTREME_POVERTY: -2, POVERTY: -2, MIDDLE: -8, ELITE: 5 } }, idealIdeology: { economic: 20, social: -50, authority: 90 }, cost: 50000000 },
  { key: "reforma-penal-acusatoria", name: "Reforma Penal Acusatoria", description: "Transforma el sistema de justicia de inquisitivo a acusatorio con juicios orales y transparentes. Inspirada en Chile.", effectsJson: { judicialIndependence: 15, crimeRate: -3, transparency: 5, monthlyCost: 450000000, approval: { EXTREME_POVERTY: 2, POVERTY: 3, MIDDLE: 5, ELITE: 2 } }, idealIdeology: { economic: 0, social: 40, authority: -20 }, cost: 450000000 },
  { key: "tribunal-constitucional", name: "Tribunal Constitucional Autonomo", description: "Crea un tribunal supremo independiente para revisar la constitucionalidad de las leyes. Inspirado en Corea del Sur.", effectsJson: { judicialIndependence: 15, politicalPluralism: 5, monthlyCost: 200000000, approval: { EXTREME_POVERTY: 1, POVERTY: 2, MIDDLE: 6, ELITE: 3 } }, idealIdeology: { economic: 0, social: 30, authority: -30 }, cost: 200000000 },

  { key: "abenomics", name: "Abenomics", description: "Programa de estimulo economico agresivo con politica monetaria expansiva y gasto fiscal. Inspirado en Japon.", effectsJson: { gdp: 10, inflation: 3, unemploymentRate: -5, treasury: -1000000000, approval: { EXTREME_POVERTY: 3, POVERTY: 4, MIDDLE: 5, ELITE: 3 } }, idealIdeology: { economic: -20, social: 10, authority: 10 }, cost: 1000000000 },
  { key: "economia-planificada", name: "Economia Planificada", description: "Control estatal de los medios de produccion y planificacion central. Inspirada en el modelo cubano.", effectsJson: { povertyRate: -8, foodSecurity: 5, gdp: -8, gini: -4, monthlyCost: 500000000, approval: { EXTREME_POVERTY: 10, POVERTY: 7, MIDDLE: -3, ELITE: -10 } }, idealIdeology: { economic: -80, social: 10, authority: 60 }, cost: 500000000 },
  { key: "zonas-economicas-especiales", name: "Zonas Economicas Especiales", description: "Crea enclaves economicos con regulacion flexible para atraer inversion extranjera. Inspirado en las reformas de Deng Xiaoping en China.", effectsJson: { gdp: 15, gini: 4, unemploymentRate: -5, monthlyCost: 400000000, approval: { EXTREME_POVERTY: -2, POVERTY: 0, MIDDLE: 3, ELITE: 10 } }, idealIdeology: { economic: 70, social: -10, authority: -40 }, cost: 400000000 },
  { key: "reforma-afp", name: "Reforma del Sistema de Pensiones (AFP)", description: "Privatiza el sistema de pensiones con cuentas de capitalizacion individual. Inspirada en el modelo chileno.", effectsJson: { gdp: 5, gini: 3, povertyRate: 2, approval: { EXTREME_POVERTY: -3, POVERTY: -2, MIDDLE: 0, ELITE: 8 } }, idealIdeology: { economic: 70, social: -20, authority: -10 }, cost: -3000000000 },

  { key: "mision-salud-comunitaria", name: "Mision Salud Comunitaria", description: "Despliega medicos en zonas vulnerables con atencion gratuita casa por casa. Inspirada en las misiones cubanas y venezolanas.", effectsJson: { sickRate: -8, monthlyCost: 700000000, approval: { EXTREME_POVERTY: 10, POVERTY: 8, MIDDLE: 5, ELITE: -2 } }, idealIdeology: { economic: -30, social: 40, authority: -10 }, cost: 700000000 },
  { key: "becas-merito", name: "Becas Universales por Merito", description: "Inversion masiva en educacion superior con becas completas para los mejores estudiantes. Inspirado en Corea del Sur.", effectsJson: { educationLevel: 12, gdp: 3, monthlyCost: 900000000, approval: { EXTREME_POVERTY: 8, POVERTY: 7, MIDDLE: 6, ELITE: 1 } }, idealIdeology: { economic: -10, social: 50, authority: 0 }, cost: 900000000 },

  { key: "politica-hijo-unico", name: "Politica de Hijo Unico", description: "Restringe la natalidad por decreto estatal para controlar el crecimiento poblacional. Inspirada en China.", effectsJson: { population: -2, gdp: 3, civilLiberties: -8, approval: { EXTREME_POVERTY: -5, POVERTY: -5, MIDDLE: -3, ELITE: 2 } }, idealIdeology: { economic: 10, social: -40, authority: 80 }, cost: 50000000 },
  { key: "estimulo-natalidad", name: "Estimulo a la Natalidad", description: "Subsidios por hijo, licencia parental extendida y guarderias publicas para fomentar la natalidad. Inspirado en Japon y Corea del Sur.", effectsJson: { unemploymentRate: -2, monthlyCost: 600000000, approval: { EXTREME_POVERTY: 8, POVERTY: 8, MIDDLE: 7, ELITE: 2 } }, idealIdeology: { economic: -30, social: 60, authority: -10 }, cost: 600000000 },
  { key: "reforma-urbana", name: "Reforma Urbana Integral", description: "Renovacion de centros urbanos, iluminacion, espacios publicos y vivienda social. Inspirada en las reformas de Bukele.", effectsJson: { crimeRate: -4, povertyRate: -2, foodSecurity: 2, monthlyCost: 500000000, approval: { EXTREME_POVERTY: 7, POVERTY: 7, MIDDLE: 5, ELITE: -1 } }, idealIdeology: { economic: -20, social: 30, authority: 20 }, cost: 500000000 },
];
