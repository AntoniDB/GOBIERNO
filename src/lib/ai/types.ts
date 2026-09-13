// ─── Tipos del módulo de IA narrativa ───────────────────────────────────────
// Tipos planos para el generador de narrativa. Independientes del motor.

import type { GameState } from "@/lib/engine/types";

export type AiProvider = "openai" | "anthropic" | "ollama";

export interface AiConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
}

/**
 * Subconjunto de `GameState` que necesitan los prompt builders de IA
 * (`buildAdvisorPrompt`, `buildEventPrompt`) — el resto de `GameState`
 * (regiones, enfermedades, tratados, LRD, recursos, etc.) no se lee en
 * ningún prompt. Antes de esto, `app/actions/{advisor,ai}.ts` declaraban
 * devolver `Promise<GameState | null>` sin construir ~22 campos —
 * KNOWN_ISSUES.md #7, encontrado en la auditoría de documentación de sept
 * 2026. Reemplaza también a `EventContext`/`CoverageContext` (tipos muertos:
 * declarados pero nunca usados por ninguna función real — `buildEventPrompt`
 * siempre tomó `GameState` directo, no `EventContext`).
 */
export type AiGameContext = Pick<
  GameState,
  | "countryName"
  | "currentYear"
  | "currentMonth"
  | "treasury"
  | "population"
  | "gdp"
  | "povertyRate"
  | "unemploymentRate"
  | "sickRate"
  | "crimeRate"
  | "foodSecurity"
  | "educationLevel"
  | "inflation"
  | "ministries"
  | "officials"
  | "parties"
  | "activeLaws"
  | "judicialCases"
  | "organisms"
  | "socialClasses"
  | "regimeMetrics"
  | "media"
  | "events"
>;
