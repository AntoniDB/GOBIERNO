// ─── Libre comercio con socios ficticios (Economía, Fase 4: entrega C) ───
// Seis socios fijos (BALANCE.FREE_TRADE_PARTNERS). Firmar un acuerdo es una negociación de varios meses (LRD
// `FREE_TRADE_AGREEMENT` con `parameters.partnerId`), que cuesta cada mes y exige una condición para empezar. Un acuerdo
// firmado = una LRD COMPLETADA: no hay estado nuevo y una partida sin acuerdos no cambia (cobertura 0).
// La cobertura (Σ share de los firmados, 0-1) abarata y aumenta el comercio con esos socios (ver foreign-trade.ts).

import { BALANCE } from "../balance";
import { calculateGlobalCorruption } from "./corruption";
import { economyDecision } from "./economy-decisions";
import type { GameState } from "./types";

export type FreeTradePartner = (typeof BALANCE.FREE_TRADE_PARTNERS)[number];
export const FREE_TRADE_AGREEMENT = "FREE_TRADE_AGREEMENT";

type WithLrd = Partial<Pick<GameState, "longRunningDecisions">>;

export function partnerById(id: unknown): FreeTradePartner | undefined {
  return BALANCE.FREE_TRADE_PARTNERS.find((p) => p.id === id);
}

const partnerOf = (d: { parameters: Record<string, unknown> }) => partnerById(d.parameters?.partnerId);

/** Socios con acuerdo firmado (negociación completada). */
export function signedPartners(state: WithLrd): FreeTradePartner[] {
  const ids = new Set<string>();
  for (const d of state.longRunningDecisions ?? []) {
    if (d.type === FREE_TRADE_AGREEMENT && d.status === "COMPLETED") {
      const p = partnerOf(d);
      if (p) ids.add(p.id);
    }
  }
  return BALANCE.FREE_TRADE_PARTNERS.filter((p) => ids.has(p.id));
}

/** Cobertura del libre comercio (0-1): parte del comercio con socios firmados. */
export function ftaCoverage(state: WithLrd): number {
  return Math.min(1, signedPartners(state).reduce((sum, p) => sum + p.share, 0));
}

/** ¿Hay una negociación en curso con este socio? */
export function isNegotiating(state: WithLrd, partnerId: string): boolean {
  return (state.longRunningDecisions ?? []).some((d) => d.type === FREE_TRADE_AGREEMENT && d.status === "IN_PROGRESS" && d.parameters?.partnerId === partnerId);
}

export interface PartnerCondition {
  met: boolean;
  /** Valor actual de lo que se exige (para mostrarlo) */
  current: number;
  required: number;
  label: string;
}

/** Evalúa la condición del socio con el estado actual. */
export function partnerCondition(
  state: Pick<GameState, "ministries" | "officials" | "creditScore">,
  partner: FreeTradePartner,
): PartnerCondition {
  const ministries = state.ministries ?? [];
  const { kind, value, label } = partner.condition;
  switch (kind) {
    case "openness_min": { const c = economyDecision(ministries, "politicaIndustrial"); return { met: c >= value, current: c, required: value, label }; }
    case "import_tariff_max": { const c = economyDecision(ministries, "aranceles"); return { met: c <= value, current: c, required: value, label }; }
    case "export_tariff_max": { const c = economyDecision(ministries, "arancelesExportacion"); return { met: c <= value, current: c, required: value, label }; }
    case "intervention_max": { const c = economyDecision(ministries, "intervencionCambiaria"); return { met: c <= value, current: c, required: value, label }; }
    case "rating_min": { const c = typeof state.creditScore === "number" && Number.isFinite(state.creditScore) ? state.creditScore : 0; return { met: c >= value, current: c, required: value, label }; }
    case "corruption_max": { const c = calculateGlobalCorruption(state.officials ?? []); return { met: c <= value, current: c, required: value, label }; }
  }
}

/** Motivo de rechazo al iniciar la negociación con un socio (null = se puede). `pending` = socios ya aceptados en el mismo lote. */
export function negotiationBlock(
  state: Pick<GameState, "ministries" | "officials" | "creditScore" | "longRunningDecisions">,
  partnerId: unknown,
  pending: readonly string[] = [],
): string | null {
  const partner = partnerById(partnerId);
  if (!partner) return "socio comercial inexistente";
  if (signedPartners(state).some((p) => p.id === partner.id)) return `ya hay un acuerdo firmado con ${partner.name}`;
  if (isNegotiating(state, partner.id) || pending.includes(partner.id)) return `ya se negocia un acuerdo con ${partner.name}`;
  const cond = partnerCondition(state, partner);
  if (!cond.met) return `${partner.name} exige ${cond.label}`;
  return null;
}
