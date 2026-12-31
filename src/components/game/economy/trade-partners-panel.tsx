"use client";

import { useGameStore } from "@/lib/store/game-store";
import { BALANCE } from "@/lib/balance";
import { scaleCost } from "@/lib/engine/cost-scale";
import { FREE_TRADE_AGREEMENT, ftaCoverage, negotiationBlock, partnerCondition, signedPartners } from "@/lib/engine/free-trade";

const FF = "var(--font-barlow-condensed,'Barlow Condensed',sans-serif)";
const FFM = "var(--font-share-tech-mono,'Share Tech Mono',monospace)";
const GOOD = "#00C87E";
const BAD = "#FF2090";

const money = (n: number) => `M$ ${(n / 1_000_000).toFixed(1)}`;

export function TradePartnersPanel() {
  const gameState = useGameStore((s) => s.gameState);
  const queued = useGameStore((s) => s.pendingInput.newLongRunningDecisions) ?? [];
  const start = useGameStore((s) => s.startLongRunningDecision);
  if (!gameState) return null;

  const queuedPartners = queued
    .filter((q) => q.type === FREE_TRADE_AGREEMENT)
    .map((q) => q.parameters?.partnerId)
    .filter((id): id is string => typeof id === "string");
  const signed = new Set(signedPartners(gameState).map((p) => p.id));
  const coverage = ftaCoverage(gameState);

  return (
    <div style={{ background: "#FFFFFF", border: "2.5px solid #0A0A0A", boxShadow: "4px 4px 0 #00C2B8", padding: 18 }}>
      <div style={{ fontFamily: FF, fontSize: 15, fontWeight: 900, letterSpacing: 2, textTransform: "uppercase", borderBottom: "2px solid #0A0A0A", paddingBottom: 8, marginBottom: 6 }}>
        Libre comercio con socios
      </div>
      <div style={{ fontFamily: FF, fontSize: 12, color: "#666", marginBottom: 6 }}>
        Cada acuerdo se negocia varios meses (el costo se descuenta cada mes). Al firmarlo suben tus exportaciones e importaciones con ese socio,
        no responde a tus aranceles y paga la mitad de arancel. Cada socio exige una condición para empezar a negociar.
      </div>
      <div style={{ fontFamily: FFM, fontSize: 12, marginBottom: 10 }}>
        Cobertura del comercio con acuerdos firmados: <b>{Math.round(coverage * 100)}%</b>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {BALANCE.FREE_TRADE_PARTNERS.map((partner) => {
          const cond = partnerCondition(gameState, partner);
          const running = (gameState.longRunningDecisions ?? []).find(
            (d) => d.type === FREE_TRADE_AGREEMENT && d.status === "IN_PROGRESS" && d.parameters?.partnerId === partner.id,
          );
          const isSigned = signed.has(partner.id);
          const block = negotiationBlock(gameState, partner.id, queuedPartners);
          const isQueued = queuedPartners.includes(partner.id);
          return (
            <div key={partner.id} style={{ border: "1.5px solid #0A0A0A", padding: 12, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: FF, fontSize: 14, fontWeight: 800, letterSpacing: 1 }}>
                  {partner.name} <span style={{ fontWeight: 600, color: "#666" }}>· {Math.round(partner.share * 100)}% del comercio</span>
                </div>
                <div style={{ fontFamily: FF, fontSize: 12, color: cond.met ? GOOD : BAD }}>
                  {cond.met ? "✓" : "✗"} Exige {cond.label} (ahora: {partner.condition.kind === "rating_min" && typeof gameState.creditScore !== "number" ? "sin calificar aún" : cond.current.toFixed(0)})
                </div>
                <div style={{ fontFamily: FFM, fontSize: 11, color: "#666", marginTop: 4 }}>
                  {money(scaleCost(partner.monthlyCost, gameState.population))}/mes × {partner.months} meses
                  {isSigned && <span style={{ color: GOOD }}> · acuerdo firmado</span>}
                  {running && <span style={{ color: GOOD }}> · negociando ({running.monthsRemaining} meses restantes)</span>}
                  {isQueued && <span style={{ color: GOOD }}> · se inicia al avanzar el mes</span>}
                </div>
              </div>
              <button
                disabled={block !== null}
                title={block ?? "Iniciar la negociación"}
                onClick={() => start(FREE_TRADE_AGREEMENT, { partnerId: partner.id })}
                style={{
                  fontFamily: FF, fontWeight: 800, fontSize: 12, letterSpacing: 1, padding: "6px 12px", whiteSpace: "nowrap",
                  border: "2px solid #0A0A0A", background: block ? "#EEE" : "#00C2B8", color: block ? "#999" : "#0A0A0A",
                  cursor: block ? "not-allowed" : "pointer",
                }}
              >
                {isSigned ? "FIRMADO" : running || isQueued ? "EN CURSO" : block ? "NO DISPONIBLE" : "NEGOCIAR"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
