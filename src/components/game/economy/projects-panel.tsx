"use client";

import { useGameStore } from "@/lib/store/game-store";
import { BALANCE } from "@/lib/balance";
import { scaleCost } from "@/lib/engine/cost-scale";
import {
  ECONOMY_PROJECT_TYPES, completedCount, inProgressCount, projectLimitReason, type EconomyProjectType,
} from "@/lib/engine/economy-projects";

const FF = "var(--font-barlow-condensed,'Barlow Condensed',sans-serif)";
const FFM = "var(--font-share-tech-mono,'Share Tech Mono',monospace)";
const GOOD = "#00C87E";

/** Qué hace cada obra al completarse (los números salen de BALANCE.ECONOMY_PROJECTS). */
function effectText(type: EconomyProjectType): string {
  const e = BALANCE.ECONOMY_PROJECTS[type].effects;
  const parts: string[] = [];
  if (e.gdpPct) parts.push(`PIB +${e.gdpPct}%`);
  if (e.unemployment) parts.push(`desempleo −${e.unemployment} pts`);
  if (e.industrySupply) parts.push(`oferta industrial +${Math.round(e.industrySupply * 100)}%`);
  if (e.exportEffect) parts.push(`competitividad exportadora +${Math.round(e.exportEffect * 100)}%`);
  if (e.foodSecurity) parts.push(`seguridad alimentaria +${e.foodSecurity}`);
  if (e.evasionReduction) parts.push(`evasión fiscal −${(e.evasionReduction * 100).toFixed(1)} pts`);
  if (e.fundDamping) parts.push(`amortigua la recesión +${Math.round(e.fundDamping * 100)}%`);
  return parts.join(" · ");
}

const money = (n: number) => `M$ ${(n / 1_000_000).toFixed(1)}`;

export function ProjectsPanel() {
  const gameState = useGameStore((s) => s.gameState);
  const queued = useGameStore((s) => s.pendingInput.newLongRunningDecisions) ?? [];
  const start = useGameStore((s) => s.startLongRunningDecision);
  if (!gameState) return null;

  const queuedTypes = queued.map((q) => q.type as string);

  return (
    <div style={{ background: "#FFFFFF", border: "2.5px solid #0A0A0A", boxShadow: "4px 4px 0 #FFB800", padding: 18 }}>
      <div style={{ fontFamily: FF, fontSize: 15, fontWeight: 900, letterSpacing: 2, textTransform: "uppercase", borderBottom: "2px solid #0A0A0A", paddingBottom: 8, marginBottom: 6 }}>
        Proyectos de largo plazo
      </div>
      <div style={{ fontFamily: FF, fontSize: 12, color: "#666", marginBottom: 12 }}>
        Obras de varios meses: el costo se descuenta del tesoro cada mes y el efecto llega al completarse. Las repetibles rinden menos cada vez.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {ECONOMY_PROJECT_TYPES.map((type) => {
          const def = BALANCE.ECONOMY_PROJECTS[type];
          const done = completedCount(gameState, type);
          const running = (gameState.longRunningDecisions ?? []).find((d) => d.type === type && d.status === "IN_PROGRESS");
          const reason = projectLimitReason(gameState, type, queuedTypes);
          const isQueued = queuedTypes.includes(type);
          return (
            <div key={type} style={{ border: "1.5px solid #0A0A0A", padding: 12, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: FF, fontSize: 14, fontWeight: 800, letterSpacing: 1 }}>{def.name}</div>
                <div style={{ fontFamily: FF, fontSize: 12, color: "#444" }}>{effectText(type)}</div>
                <div style={{ fontFamily: FFM, fontSize: 11, color: "#666", marginTop: 4 }}>
                  {money(scaleCost(def.monthlyCost, gameState.population))}/mes × {def.months} meses · completadas {done}/{def.max}
                  {running && <span style={{ color: GOOD }}> · en curso ({running.monthsRemaining} meses restantes)</span>}
                  {isQueued && <span style={{ color: GOOD }}> · se inicia al avanzar el mes</span>}
                </div>
              </div>
              <button
                disabled={reason !== null}
                title={reason ?? "Iniciar el proyecto"}
                onClick={() => start(type)}
                style={{
                  fontFamily: FF, fontWeight: 800, fontSize: 12, letterSpacing: 1, padding: "6px 12px", whiteSpace: "nowrap",
                  border: "2px solid #0A0A0A", background: reason ? "#EEE" : "#FFB800", color: reason ? "#999" : "#0A0A0A",
                  cursor: reason ? "not-allowed" : "pointer",
                }}
              >
                {reason ? (done + inProgressCount(gameState, type) >= def.max && !running ? "COMPLETO" : "NO DISPONIBLE") : "INICIAR"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
