"use client";

import { useGameStore } from "@/lib/store/game-store";
import type { InfrastructureType } from "@/lib/engine/types";
import {
  calculateWeightedInfrastructureQuality,
  calculateRegionalGDPBreakdown,
  calculateRegionalPovertyBreakdown,
  calculateRegionalDispersionPenalty,
  calculateRegionalAccessCrimePenalty,
  calculateRegionalEducationInfrastructureBonus,
  calculateRegionalDefenseCoupRiskModifier,
  calculateRegionalPovertyDispersionPenalty,
  calculateRegionalFoodSecurityBonus,
} from "@/lib/engine/infrastructure";
import { calculateRegionalJusticeAccessPressure } from "@/lib/engine/justice-caseload";
import { BALANCE } from "@/lib/balance";

const FF  = "var(--font-barlow-condensed,'Barlow Condensed',sans-serif)";
const FFM = "var(--font-share-tech-mono,'Share Tech Mono',monospace)";

const INFRA_TYPE_CFG: Record<InfrastructureType, { label: string; color: string }> = {
  ENERGY:   { label: "Energía",      color: "#E08800" },
  WATER:    { label: "Agua Potable", color: "#2468CC" },
  ROADS:    { label: "Carreteras",   color: "#888888" },
  RAIL:     { label: "Ferrocarril",  color: "#8844CC" },
  INTERNET: { label: "Internet",     color: "#00A8CC" },
  HOUSING:  { label: "Vivienda",     color: "#FF6600" },
};

const REGION_TYPE_CFG: Record<string, { name: string; color: string }> = {
  CAPITAL: { name: "CAPITAL", color: "#E08800" },
  URBAN:   { name: "URBANA",  color: "#2468CC" },
  COASTAL: { name: "COSTERA", color: "#00A8CC" },
  RURAL:   { name: "RURAL",   color: "#00C87E" },
};

function Bar({ value, color, max = 100 }: { value: number; color: string; max?: number }) {
  return (
    <div style={{ height: 8, background: "#F5F0E8", border: "1.5px solid #0A0A0A" }}>
      <div style={{ height: "100%", width: `${Math.min(100, Math.max(0, (value / max) * 100))}%`, background: color }} />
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

function fmtSigned(n: number, digits = 1) {
  const pct = n * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(digits)}%`;
}

function fmtSignedPts(n: number, digits = 1) {
  return `${n >= 0 ? "+" : ""}${n.toFixed(digits)} pts`;
}

export default function InfraestructuraPage() {
  const gameState = useGameStore((s) => s.gameState);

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

  const infrastructures = gameState.infrastructures ?? [];
  const regions = gameState.regions ?? [];
  const weightedQuality = calculateWeightedInfrastructureQuality(infrastructures);
  const gdpBreakdown = calculateRegionalGDPBreakdown(gameState);
  const povertyBreakdown = calculateRegionalPovertyBreakdown(gameState);

  // Los 7 efectos Capa A (Fase 4) que leen los campos regionales genericos
  // (infrastructureLevel/accessModifier/povertyModifier) — la razon de ser
  // de esta vista: hacerlos visibles, hoy solo se ven reflejados de forma
  // agregada e invisible dentro del PIB/crimen/educacion/pobreza/etc.
  const impacts = [
    { key: "ECONOMY", label: "Economía (PIB)", color: "#00C2B8", value: calculateRegionalDispersionPenalty(gameState), unit: "pct" as const },
    { key: "SECURITY", label: "Seguridad (crimen)", color: "#FF2090", value: calculateRegionalAccessCrimePenalty(gameState), unit: "pct" as const },
    { key: "EDUCATION", label: "Educación", color: "#E08800", value: calculateRegionalEducationInfrastructureBonus(gameState), unit: "pct" as const },
    { key: "DEFENSE", label: "Defensa (riesgo de golpe)", color: "#2468CC", value: calculateRegionalDefenseCoupRiskModifier(gameState), unit: "pts" as const },
    { key: "SOCIAL_DEVELOPMENT", label: "Desarrollo Social (pobreza)", color: "#FF6600", value: calculateRegionalPovertyDispersionPenalty(gameState), unit: "pts" as const },
    { key: "AGRICULTURE", label: "Agricultura (seguridad alimentaria)", color: "#8844CC", value: calculateRegionalFoodSecurityBonus(gameState), unit: "pct" as const },
    { key: "JUSTICE", label: "Justicia (independencia judicial)", color: "#CC2244", value: calculateRegionalJusticeAccessPressure(gameState), unit: "pts" as const },
  ];

  return (
    <div style={{ maxWidth: 1100, fontFamily: FF }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ background: "#0A0A0A", color: "#FFFFFF", fontSize: 9, fontWeight: 700, letterSpacing: 2.5, padding: "4px 12px", display: "inline-block", marginBottom: 10 }}>
          MÓDULO DE INFRAESTRUCTURA
        </div>
        <div style={{ fontSize: 30, fontWeight: 900, color: "#0A0A0A", letterSpacing: 4, marginBottom: 4 }}>
          INFRAESTRUCTURA Y REGIONES
        </div>
        <div style={{ fontSize: 13, color: "#555", fontWeight: 600 }}>
          CALIDAD PONDERADA: {(weightedQuality * 100).toFixed(0)}% · {regions.length} REGIONES
        </div>
      </div>

      {/* Catalogo nacional de infraestructura */}
      <div
        style={{
          background: "#FFFFFF",
          border: "2.5px solid #0A0A0A",
          boxShadow: "4px 4px 0 #00A8CC",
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
              background: "#00A8CC",
              color: "#FFFFFF",
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: 2,
              padding: "3px 10px",
              fontFamily: FF,
            }}
          >
            INF · RED NACIONAL
          </span>
        </div>

        <p style={{ fontSize: 10, color: "#777", fontWeight: 600, lineHeight: 1.5, marginBottom: 12 }}>
          Cobertura y estado de conservación de los 6 tipos de infraestructura.
          La calidad ponderada de todos alimenta un bono directo al PIB
          nacional (+{(BALANCE.INFRASTRUCTURE_GDP_BONUS_FACTOR * 100).toFixed(0)}%
          por punto de calidad).
        </p>

        {infrastructures.length === 0 ? (
          <div style={{ padding: "14px 16px", background: "#F5F0E8", border: "2px dashed #AAA" }}>
            <p style={{ fontSize: 10, color: "#888", fontWeight: 600 }}>
              Sin datos de infraestructura en esta partida todavía.
            </p>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
            {infrastructures.map((infra) => {
              const cfg = INFRA_TYPE_CFG[infra.type] ?? { label: infra.type, color: "#888" };
              return (
                <div key={infra.id}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "#0A0A0A", letterSpacing: 1, fontFamily: FF, marginBottom: 6 }}>
                    {cfg.label.toUpperCase()}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: "#888", fontFamily: FFM, marginBottom: 2 }}>
                    <span>COBERTURA</span>
                    <span>{infra.coveragePercent.toFixed(0)}%</span>
                  </div>
                  <Bar value={infra.coveragePercent} color={cfg.color} />
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: "#888", fontFamily: FFM, margin: "6px 0 2px" }}>
                    <span>CONSERVACIÓN</span>
                    <span>{infra.condition.toFixed(0)}%</span>
                  </div>
                  <Bar value={infra.condition} color="#0A0A0A" />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Impacto regional en los 7 ministerios de Fase 4 */}
      <div
        style={{
          background: "#FFFFFF",
          border: "2.5px solid #0A0A0A",
          boxShadow: "4px 4px 0 #0A0A0A",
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
              background: "#0A0A0A",
              color: "#FFFFFF",
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: 2,
              padding: "3px 10px",
              fontFamily: FF,
            }}
          >
            DIVISIÓN REGIONAL · EFECTO POR MINISTERIO
          </span>
        </div>

        <p style={{ fontSize: 10, color: "#777", fontWeight: 600, lineHeight: 1.5, marginBottom: 12 }}>
          Cada región tiene su propio nivel de infraestructura, dificultad de
          acceso estatal y modificador de pobreza. Estos 3 campos alimentan un
          efecto real (no solo informativo) en 7 ministerios distintos —
          normalmente invisible dentro del indicador nacional agregado.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
          {impacts.map((imp) => (
            <StatCell
              key={imp.key}
              label={imp.label.toUpperCase()}
              value={imp.unit === "pct" ? fmtSigned(imp.value) : fmtSignedPts(imp.value)}
              color={imp.value === 0 ? "#888" : imp.value > 0 ? "#00C87E" : "#FF2090"}
            />
          ))}
        </div>
      </div>

      {/* Tarjetas por region */}
      {regions.length === 0 && (
        <div
          style={{
            padding: "14px 16px",
            background: "#F5F0E8",
            border: "2px dashed #AAA",
            marginBottom: 14,
          }}
        >
          <p style={{ fontSize: 10, color: "#888", fontWeight: 600 }}>
            No hay regiones registradas en esta partida.
          </p>
        </div>
      )}

      {regions.map((region) => {
        const cfg = REGION_TYPE_CFG[region.type] ?? { name: region.type, color: "#888" };
        const gdpShare = gdpBreakdown[region.id] ?? region.populationPercent;
        const povertyLocal = povertyBreakdown[region.id] ?? region.povertyRate;

        return (
          <div
            key={region.id}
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
                  {region.name.toUpperCase()}
                </span>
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
                  {region.populationPercent.toFixed(0)}% DE LA POBLACIÓN
                </span>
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

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#888", letterSpacing: 1, fontFamily: FF, marginBottom: 4 }}>
                  INFRAESTRUCTURA
                </div>
                <Bar value={region.infrastructureLevel} color="#00A8CC" />
                <div style={{ fontSize: 9, color: "#666", fontFamily: FFM, marginTop: 2 }}>
                  {region.infrastructureLevel.toFixed(0)} / 100
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#888", letterSpacing: 1, fontFamily: FF, marginBottom: 4 }}>
                  DIFICULTAD DE ACCESO
                </div>
                <Bar value={region.accessModifier * 100} color="#FF2090" />
                <div style={{ fontSize: 9, color: "#666", fontFamily: FFM, marginTop: 2 }}>
                  {(region.accessModifier * 100).toFixed(0)}% (0% = acceso total)
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#888", letterSpacing: 1, fontFamily: FF, marginBottom: 4 }}>
                  MODIFICADOR DE POBREZA
                </div>
                <Bar value={region.povertyModifier * 50} color="#FF6600" />
                <div style={{ fontSize: 9, color: "#666", fontFamily: FFM, marginTop: 2 }}>
                  x{region.povertyModifier.toFixed(2)} (1.0 = neutro)
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <StatCell label="POBREZA LOCAL ESTIMADA" value={`${povertyLocal.toFixed(1)}%`} color="#FF6600" />
              <StatCell label="PARTICIPACIÓN EN EL PIB" value={`${gdpShare.toFixed(1)}%`} color="#00C2B8" />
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
          <strong>Infraestructura</strong> y <strong>acceso</strong> se ajustan con
          las Decisiones de Larga Duración de cada ministerio (universidades,
          juzgados, zonas francas, academias, etc.) — construir una en una
          región concreta sube su infraestructura o reduce su dificultad de
          acceso de forma permanente. La pobreza local estimada y la
          participación en el PIB son de solo lectura: se derivan de los 3
          campos regionales y de los indicadores nacionales, no se editan
          directamente.
        </p>
      </div>
    </div>
  );
}
