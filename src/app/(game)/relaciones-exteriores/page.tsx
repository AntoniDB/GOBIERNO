"use client";

import { useGameStore } from "@/lib/store/game-store";
import {
  calculateSanctionsMultiplier,
  calculateForeignInvestmentFactor,
  calculateTreatyGDPBonus,
  isEligibleForTreaty,
  ALLIANCE_TYPE,
  COMMERCIAL_TYPE,
  NON_AGGRESSION_TYPE,
} from "@/lib/engine/geopolitics";
import { BALANCE } from "@/lib/balance";

const FF  = "var(--font-barlow-condensed,'Barlow Condensed',sans-serif)";
const FFM = "var(--font-share-tech-mono,'Share Tech Mono',monospace)";

const RELATION_CFG: Record<string, { name: string; color: string }> = {
  ALLY:    { name: "ALIADO",  color: "#00C87E" },
  NEUTRAL: { name: "NEUTRAL", color: "#E08800" },
  HOSTILE: { name: "HOSTIL",  color: "#FF2090" },
};

// Los 3 tipos de tratado implementados (geopolitics.ts:TREATY_TYPE_PROFILES).
// Orden de despliegue: el mas exigente (ALLIANCE) primero.
const TREATY_TYPE_CFG: Record<string, { label: string; short: string; action: string; color: string }> = {
  [ALLIANCE_TYPE]:       { label: "Alianza",              short: "ALIANZA",     action: "PROPONER ALIANZA",        color: "#00C87E" },
  [COMMERCIAL_TYPE]:     { label: "Tratado Comercial",     short: "COMERCIAL",   action: "PROPONER TRATADO COMERCIAL", color: "#2468CC" },
  [NON_AGGRESSION_TYPE]: { label: "Pacto de No Agresión",  short: "NO AGRESIÓN", action: "PROPONER PACTO DE NO AGRESIÓN", color: "#E08800" },
};
const TREATY_TYPES = Object.keys(TREATY_TYPE_CFG);

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div style={{ height: 8, background: "#F5F0E8", border: "1.5px solid #0A0A0A" }}>
      <div style={{ height: "100%", width: `${Math.min(100, Math.max(0, value))}%`, background: color }} />
    </div>
  );
}

function StatCell({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{ background: "#F5F0E8", border: "2px solid #0A0A0A", padding: "8px 10px" }}>
      <div style={{ fontSize: 8, fontWeight: 700, color: "#888", letterSpacing: 1.5, fontFamily: FF, marginBottom: 2 }}>
        {label}
      </div>
      <div style={{ fontSize: 14, fontWeight: 800, color, fontFamily: FFM, lineHeight: 1.2 }}>
        {value}
      </div>
    </div>
  );
}

export default function RelacionesExterioresPage() {
  const gameState = useGameStore((s) => s.gameState);
  const snapshots = useGameStore((s) => s.snapshots);
  const pendingInput = useGameStore((s) => s.pendingInput);
  const proposeTreaty = useGameStore((s) => s.proposeTreaty);

  if (!gameState) {
    return (
      <div style={{ maxWidth: 1100, fontFamily: FF }}>
        <div style={{ height: 28, background: "#E8E0D8", marginBottom: 18, width: 200 }} />
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ height: 140, background: "#E8E0D8", border: "2.5px solid #0A0A0A", marginBottom: 14 }} />
        ))}
      </div>
    );
  }

  const countries = gameState.countries ?? [];
  const treaties = gameState.treaties ?? [];
  // regimeType no se persiste en GameState (es derivado) — se lee del ultimo
  // snapshot, mismo patron que reportes/page.tsx. Mas confiable que
  // lastTurnResult (nulo hasta que se avance un mes en esta sesion).
  const regimeType = snapshots.length > 0 ? snapshots[snapshots.length - 1].regimeType : "Democracia plena";

  const sanctionsMultiplier = calculateSanctionsMultiplier(regimeType);
  const investmentFactor = calculateForeignInvestmentFactor(regimeType);
  const treatyGdpBonus = calculateTreatyGDPBonus(gameState);
  const pendingProposals = pendingInput.proposeTreaties ?? [];

  const allyCount = countries.filter((c) => c.relationStatus === "ALLY").length;
  const hostileCount = countries.filter((c) => c.relationStatus === "HOSTILE").length;

  return (
    <div style={{ maxWidth: 1100, fontFamily: FF }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ background: "#0A0A0A", color: "#FFFFFF", fontSize: 9, fontWeight: 700, letterSpacing: 2.5, padding: "4px 12px", display: "inline-block", marginBottom: 10 }}>
          MÓDULO DIPLOMÁTICO
        </div>
        <div style={{ fontSize: 30, fontWeight: 900, color: "#0A0A0A", letterSpacing: 4, marginBottom: 4 }}>
          RELACIONES EXTERIORES
        </div>
        <div style={{ fontSize: 13, color: "#555", fontWeight: 600 }}>
          RÉGIMEN ACTUAL: {regimeType.toUpperCase()} · {allyCount} ALIADOS · {hostileCount} HOSTILES
        </div>
      </div>

      {/* Resumen diplomatico */}
      <div
        style={{
          background: "#FFFFFF",
          border: "2.5px solid #0A0A0A",
          boxShadow: "4px 4px 0 #3F51B5",
          padding: 18,
          marginBottom: 18,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 12,
            paddingBottom: 10,
            borderBottom: "2px solid #0A0A0A",
          }}
        >
          <span
            style={{
              background: "#3F51B5",
              color: "#FFFFFF",
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: 2,
              padding: "3px 10px",
              fontFamily: FF,
            }}
          >
            REX · POSICIÓN GLOBAL
          </span>
        </div>

        <p style={{ fontSize: 10, color: "#777", fontWeight: 600, lineHeight: 1.5, marginBottom: 12 }}>
          El tipo de régimen determina cómo te trata el mundo: sanciones comerciales,
          apetito de inversión extranjera, y hacia dónde derivan tus relaciones con
          países vecinos. Los tratados de alianza y comerciales suman un bono
          directo al PIB; los pactos de no agresión reducen el riesgo de
          aislamiento diplomático sin afectar el PIB.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
          <StatCell
            label="MULT. SANCIONES"
            value={`x${sanctionsMultiplier.toFixed(2)}`}
            color={sanctionsMultiplier > 1 ? "#FF2090" : "#0A0A0A"}
          />
          <StatCell
            label="INVERSIÓN EXTRANJERA"
            value={`${investmentFactor >= 0 ? "+" : ""}${(investmentFactor * 100).toFixed(0)}%`}
            color={investmentFactor >= 0 ? "#00C87E" : "#FF2090"}
          />
          <StatCell
            label="BONO PIB (TRATADOS)"
            value={`+${(treatyGdpBonus * 100).toFixed(1)}%`}
            color={treatyGdpBonus > 0 ? "#00C87E" : "#888"}
          />
          <StatCell
            label="TRATADOS ACTIVOS"
            value={String(treaties.filter((t) => t.isActive).length)}
            color="#0A0A0A"
          />
        </div>
      </div>

      {/* Lista de paises */}
      {countries.length === 0 && (
        <div
          style={{
            padding: "14px 16px",
            background: "#F5F0E8",
            border: "2px dashed #AAA",
            marginBottom: 14,
          }}
        >
          <p style={{ fontSize: 10, color: "#888", fontWeight: 600 }}>
            No hay países registrados en esta partida.
          </p>
        </div>
      )}

      {countries.map((country) => {
        const cfg = RELATION_CFG[country.relationStatus] ?? { name: country.relationStatus, color: "#888" };
        const activeTreaties = treaties.filter((t) => t.countryId === country.id && t.isActive);

        return (
          <div
            key={country.id}
            style={{
              background: "#FFFFFF",
              border: "2.5px solid #0A0A0A",
              boxShadow: "4px 4px 0 #0A0A0A",
              padding: 20,
              marginBottom: 14,
              position: "relative",
              overflow: "hidden",
            }}
          >
            <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6, background: cfg.color }} />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 16, fontWeight: 900, color: "#0A0A0A", letterSpacing: 1 }}>
                  {country.name.toUpperCase()}
                </span>
                {country.isNeighbor && (
                  <span
                    style={{
                      fontSize: 8,
                      fontWeight: 800,
                      color: "#666",
                      letterSpacing: 1,
                      padding: "1px 6px",
                      border: "1.5px solid #AAA",
                      fontFamily: FF,
                    }}
                  >
                    VECINO
                  </span>
                )}
              </div>
              <span
                style={{
                  background: cfg.color,
                  color: "#FFFFFF",
                  fontSize: 9,
                  fontWeight: 800,
                  letterSpacing: 1.5,
                  padding: "3px 10px",
                  fontFamily: FF,
                }}
              >
                {cfg.name}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#888", letterSpacing: 1, fontFamily: FF, marginBottom: 4 }}>
                  PODER MILITAR
                </div>
                <Bar value={country.militaryPower} color="#FF2090" />
                <div style={{ fontSize: 9, color: "#666", fontFamily: FFM, marginTop: 2 }}>
                  {country.militaryPower.toFixed(0)} / 100
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#888", letterSpacing: 1, fontFamily: FF, marginBottom: 4 }}>
                  PODER ECONÓMICO
                </div>
                <Bar value={country.economicPower} color="#2468CC" />
                <div style={{ fontSize: 9, color: "#666", fontFamily: FFM, marginTop: 2 }}>
                  {country.economicPower.toFixed(0)} / 100
                </div>
              </div>
            </div>

            {/* Tratados activos */}
            {activeTreaties.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                {activeTreaties.map((t) => (
                  <span
                    key={t.id}
                    style={{
                      display: "inline-block",
                      fontSize: 9,
                      fontWeight: 800,
                      color: "#FFFFFF",
                      background: "#00C87E",
                      letterSpacing: 1,
                      padding: "3px 8px",
                      fontFamily: FF,
                      marginRight: 6,
                    }}
                  >
                    TRATADO: {TREATY_TYPE_CFG[t.type]?.short ?? t.type}
                  </span>
                ))}
              </div>
            )}

            {/* Acciones: proponer cada tipo de tratado elegible */}
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 }}>
              {TREATY_TYPES.map((type) => {
                const typeCfg = TREATY_TYPE_CFG[type];
                const isActive = activeTreaties.some((t) => t.type === type);
                const alreadyProposedThisTurn = pendingProposals.some((p) => p.countryId === country.id && p.type === type);
                const eligible = !isActive && !alreadyProposedThisTurn && isEligibleForTreaty(type, country.id, countries, treaties);

                if (isActive) {
                  return (
                    <span key={type} style={{ fontSize: 9, color: "#888", fontFamily: FFM, fontStyle: "italic" }}>
                      {typeCfg.label} vigente
                    </span>
                  );
                }
                if (alreadyProposedThisTurn) {
                  return (
                    <span
                      key={type}
                      style={{
                        fontSize: 9,
                        fontWeight: 800,
                        color: "#0A0A0A",
                        background: "#E08800",
                        letterSpacing: 1,
                        padding: "6px 10px",
                        fontFamily: FF,
                      }}
                    >
                      {typeCfg.short} PENDIENTE
                    </span>
                  );
                }
                // No mostrar el boton si el pais ni siquiera es elegible (relacion incorrecta) —
                // evita saturar la tarjeta con botones deshabilitados sin utilidad.
                if (!eligible) return null;
                return (
                  <button
                    key={type}
                    onClick={() => proposeTreaty(country.id, type)}
                    style={{
                      fontSize: 9,
                      fontWeight: 800,
                      color: "#FFFFFF",
                      background: typeCfg.color,
                      letterSpacing: 1,
                      padding: "8px 12px",
                      fontFamily: FF,
                      border: "2px solid #0A0A0A",
                      cursor: "pointer",
                    }}
                  >
                    {typeCfg.action}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Nota explicativa */}
      <div
        style={{
          padding: "14px 16px",
          background: "#F5F0E8",
          border: "2px dashed #AAA",
          marginTop: 6,
        }}
      >
        <p style={{ fontSize: 10, color: "#888", fontWeight: 600, lineHeight: 1.5 }}>
          <strong>Alianza:</strong> solo con países ALIADOS; se rompe si la relación
          deja de ser ALIADO. <strong>Tratado comercial:</strong> con ALIADOS o
          NEUTRALES; se rompe si la relación cae a HOSTIL. <strong>Pacto de no
          agresión:</strong> con NEUTRALES u HOSTILES; una vez firmado es
          permanente y no bonifica el PIB, pero un país HOSTIL bajo el pacto deja
          de contar para el riesgo de aislamiento diplomático. Ninguno tiene
          disolución manual. Las relaciones con países vecinos derivan un escalón
          por mes (probabilidad {(BALANCE.GEOPOLITICS_RELATION_SHIFT_PROB * 100).toFixed(0)}%)
          hacia el estado que implica tu régimen actual: cuanto más autoritario,
          más países se vuelven hostiles.
        </p>
      </div>
    </div>
  );
}
