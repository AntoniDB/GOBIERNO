"use client";

import { useState } from "react";
import { useGameStore } from "@/lib/store/game-store";
import { CRISIS_DECISIONS } from "@/lib/balance";

const FF = "var(--font-barlow-condensed,'Barlow Condensed',sans-serif)";
const FFM = "var(--font-share-tech-mono,'Share Tech Mono',monospace)";

/**
 * Modal bloqueante ante crisis (F2.1, SPEC §7.10). A diferencia de los demas
 * modales del juego, NO tiene boton de cerrar ni se cierra al hacer click
 * afuera — el jugador debe elegir una opcion. Mientras haya una decision sin
 * resolver, este componente se mantiene montado y advance-button/game-shell
 * deshabilitan "Avanzar mes".
 *
 * Muestra una decision a la vez (la mas antigua sin resolver) aunque hayan
 * varias pendientes — evita que el jugador tenga que procesar un aluvion de
 * modales simultaneos.
 */
export function PendingDecisionModal() {
  const gameState = useGameStore((s) => s.gameState);
  const resolveDecision = useGameStore((s) => s.resolveDecision);
  const isLoading = useGameStore((s) => s.isLoading);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);

  const pending = (gameState?.pendingDecisions ?? []).filter((d) => !d.resolvedAt);
  const current = pending[0];

  if (!current) return null;

  const spec = CRISIS_DECISIONS[current.eventType];
  if (!spec) return null; // catalogo incompleto — no bloquear con un modal vacio

  const description = (current.context?.eventDescription as string | undefined) ?? spec.title;

  async function choose(optionKey: string) {
    setResolvingKey(optionKey);
    try {
      await resolveDecision(current.id, optionKey);
    } finally {
      setResolvingKey(null);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.65)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 200,
      }}
    >
      <div
        style={{
          background: "#FFFFFF",
          border: "3px solid #0A0A0A",
          boxShadow: "8px 8px 0 #FF2090",
          width: 640,
          maxWidth: "92vw",
          maxHeight: "88vh",
          overflow: "auto",
          padding: 28,
          fontFamily: FF,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 12,
            paddingBottom: 14,
            borderBottom: "2px solid #0A0A0A",
          }}
        >
          <span style={{ fontSize: 20 }}>⚠</span>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 2, color: "#FF2090" }}>
              DECISIÓN REQUERIDA
            </div>
            <div style={{ fontSize: 18, fontWeight: 900, letterSpacing: 1 }}>
              {spec.title}
            </div>
          </div>
        </div>

        <p style={{ fontSize: 13, fontWeight: 600, color: "#333", lineHeight: 1.6, marginBottom: 20 }}>
          {description}
        </p>

        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1, color: "#888", marginBottom: 10 }}>
          EL GOBIERNO DEBE ELEGIR UNA RESPUESTA:
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {spec.options.map((opt) => (
            <button
              key={opt.key}
              onClick={() => choose(opt.key)}
              disabled={isLoading}
              style={{
                textAlign: "left",
                cursor: isLoading ? "not-allowed" : "pointer",
                background: resolvingKey === opt.key ? "#F5F0E8" : "#FAFAFA",
                border: "2px solid #0A0A0A",
                padding: "12px 14px",
                opacity: isLoading && resolvingKey !== opt.key ? 0.5 : 1,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>
                {opt.label}
              </div>
              <div style={{ fontSize: 11, fontWeight: 500, color: "#555", lineHeight: 1.4 }}>
                {opt.description}
              </div>
              {(opt.effects.treasuryDelta || opt.effects.regimeMetrics) && (
                <div style={{ marginTop: 6, display: "flex", gap: 12, fontFamily: FFM, fontSize: 10 }}>
                  {typeof opt.effects.treasuryDelta === "number" && opt.effects.treasuryDelta !== 0 && (
                    <span style={{ color: opt.effects.treasuryDelta < 0 ? "#FF2090" : "#00C87E" }}>
                      TESORO {opt.effects.treasuryDelta > 0 ? "+" : ""}
                      M$ {(opt.effects.treasuryDelta / 1_000_000).toFixed(0)}
                    </span>
                  )}
                  {opt.effects.regimeMetrics &&
                    Object.entries(opt.effects.regimeMetrics).map(([key, delta]) => (
                      <span key={key} style={{ color: (delta ?? 0) < 0 ? "#FF2090" : "#00C87E" }}>
                        {REGIME_METRIC_LABEL[key] ?? key} {(delta ?? 0) > 0 ? "+" : ""}
                        {delta}
                      </span>
                    ))}
                </div>
              )}
            </button>
          ))}
        </div>

        {pending.length > 1 && (
          <div style={{ marginTop: 16, fontSize: 10, color: "#888", fontWeight: 600 }}>
            +{pending.length - 1} decisión(es) más esperando después de esta.
          </div>
        )}
      </div>
    </div>
  );
}

const REGIME_METRIC_LABEL: Record<string, string> = {
  powerConcentration: "Concentración de poder",
  pressFreedom: "Libertad de prensa",
  judicialIndependence: "Independencia judicial",
  politicalPluralism: "Pluralismo político",
  civilLiberties: "Libertades civiles",
  transparency: "Transparencia",
  militarySubordination: "Subordinación militar",
};
