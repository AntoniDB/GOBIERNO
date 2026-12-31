"use client";

import { useGameStore } from "@/lib/store/game-store";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Sparkles } from "lucide-react";
import { NotificationsPanel } from "@/components/game/notifications-panel";
import { AiAdvisorPanel } from "@/components/game/ai-advisor-panel";
import { PendingDecisionModal } from "@/components/game/pending-decision-modal";
import { checkAiAvailability } from "@/app/actions/ai";
import type { AutoAdvanceSpeed } from "@/lib/store/game-store";

// F6.2 (SPEC §2, Fase 6, sept 2026) — milisegundos entre avances automáticos
// por velocidad. Vive junto al efecto que lo consume, no en el store (el
// store solo guarda la preferencia, no el detalle de intervalo — ver
// game-store.ts).
const AUTO_ADVANCE_DELAY_MS: Record<Exclude<AutoAdvanceSpeed, "off">, number> = {
  slow: 8000,
  normal: 4000,
  fast: 2000,
};

const AUTO_ADVANCE_OPTIONS: { key: AutoAdvanceSpeed; label: string }[] = [
  { key: "off", label: "OFF" },
  { key: "slow", label: "▶" },
  { key: "normal", label: "▶▶" },
  { key: "fast", label: "▶▶▶" },
];

const NAV_ITEMS = [
  { label: "DASHBOARD", icon: "▣", href: "/dashboard" },
  { label: "MINISTERIOS", icon: "⬡", href: "/ministerios" },
  { label: "CONGRESO", icon: "⬢", href: "/congreso" },
  { label: "JUSTICIA", icon: "⚖", href: "/justicia" },
  { label: "POBLACIÓN", icon: "◈", href: "/poblacion" },
  { label: "RELACIONES EXT.", icon: "⊕", href: "/relaciones-exteriores" },
  { label: "INFRAESTRUCTURA", icon: "▤", href: "/infraestructura" },
  { label: "MEDIOS", icon: "◉", href: "/medios" },
  { label: "RÉGIMEN", icon: "◆", href: "/regimen" },
  { label: "REPORTES", icon: "▦", href: "/reportes" },
];

function valueColor(v: number, inverse = false): string {
  if (inverse) {
    if (v < 25) return "#00C87E";
    if (v < 50) return "#E08800";
    return "#FF2090";
  }
  if (v > 60) return "#00C87E";
  if (v > 35) return "#E08800";
  return "#FF2090";
}

export function GameShell({ children }: { children: React.ReactNode }) {
  const gameState = useGameStore((s) => s.gameState);
  const lastTurnResult = useGameStore((s) => s.lastTurnResult);
  const advanceMonth = useGameStore((s) => s.advanceMonth);
  const isLoading = useGameStore((s) => s.isLoading);
  const gameOver = useGameStore((s) => s.gameOver);
  const gameId = useGameStore((s) => s.gameId);
  const autoAdvanceSpeed = useGameStore((s) => s.autoAdvanceSpeed);
  const setAutoAdvanceSpeed = useGameStore((s) => s.setAutoAdvanceSpeed);
  const pathname = usePathname();
  const router = useRouter();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showAdvisor, setShowAdvisor] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [time, setTime] = useState("00:00");

  useEffect(() => {
    checkAiAvailability().then(setAiAvailable);
  }, []);

  useEffect(() => {
    const update = () => {
      const d = new Date();
      setTime(`${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`);
    };
    update();
    const t = setInterval(update, 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (gameOver) router.push("/fin");
  }, [gameOver, router]);

  const snapshot = lastTurnResult?.monthSnapshot;
  const approval = Math.round(snapshot?.approval ?? 50);
  const corruption = Math.round(snapshot?.corruption ?? 30);

  const stability = (() => {
    if (!gameState?.regimeMetrics) return 50;
    const m = gameState.regimeMetrics;
    return Math.round(
      (m.politicalPluralism + m.civilLiberties + m.transparency +
        m.judicialIndependence + m.pressFreedom) / 5
    );
  })();

  const unresolvedCount = (gameState?.events ?? []).filter((e) => !e.resolvedAt).length;

  // F2.1: mientras haya una decision de crisis sin resolver, no se puede
  // avanzar el mes. El modal (montado siempre) exige elegir una opcion.
  const hasPendingDecisions = (gameState?.pendingDecisions ?? []).some((d) => !d.resolvedAt);

  // F6.2 (SPEC §2, sept 2026) — avance automatico. Un unico setTimeout por
  // "tick elegible"; el cleanup lo cancela en cada cambio de dependencias, y
  // depender de `isLoading` es lo que impide un segundo avance mientras el
  // anterior todavia esta en vuelo (los 2 postmortems de ISSUES.md son sobre
  // exactamente esa carrera). El siguiente tick solo se re-agenda cuando
  // isLoading vuelve a false, nunca en paralelo.
  useEffect(() => {
    if (autoAdvanceSpeed === "off") return;
    if (!gameState || gameOver || hasPendingDecisions || isLoading) return;
    const delay = AUTO_ADVANCE_DELAY_MS[autoAdvanceSpeed];
    const timer = setTimeout(() => {
      advanceMonth()
        .then(() => setShowNotifications(true))
        .catch(() => {
          /* store handles errors */
        });
    }, delay);
    return () => clearTimeout(timer);
  }, [autoAdvanceSpeed, gameState, gameOver, isLoading, hasPendingDecisions, advanceMonth]);

  const president =
    gameState?.officials?.find((o) => o.role === "POLITICAL_LEADER")?.name ?? "Presidente";

  const gdpRaw = gameState?.gdp ?? 0;
  const gdpLabel =
    gdpRaw >= 1e12
      ? `${(gdpRaw / 1e12).toFixed(2)}T`
      : `${(gdpRaw / 1e9).toFixed(1)}B`;

  const countryInitial = (gameState?.countryName ?? "G")[0].toUpperCase();
  const countryName = (gameState?.countryName ?? "GOV.OS").toUpperCase();
  const turnLabel = gameState
    ? `${gameState.currentYear}/${String(gameState.currentMonth).padStart(2, "0")}`
    : "—";

  async function handleAdvance() {
    if (hasPendingDecisions) return; // el modal bloqueante ya esta visible
    try {
      await advanceMonth();
      setShowNotifications(true);
    } catch {
      /* store handles errors */
    }
  }

  const aColor = valueColor(approval);
  const sColor = valueColor(stability);

  /* ── font vars with fallbacks ── */
  const ff = "var(--font-barlow-condensed, 'Barlow Condensed', sans-serif)";
  const ffMono = "var(--font-share-tech-mono, 'Share Tech Mono', monospace)";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        background: "#F5F0E8",
        color: "#0A0A0A",
        fontFamily: ff,
        overflow: "hidden",
      }}
    >
      {/* ═══ TOP BAR ═══ */}
      <div
        style={{
          flexShrink: 0,
          height: 64,
          background: "#0A0A0A",
          display: "flex",
          alignItems: "center",
          padding: "0 20px",
          zIndex: 100,
        }}
      >
        {/* Logo */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            paddingRight: 20,
            borderRight: "2px solid rgba(255,255,255,0.12)",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              border: "3px solid #00C2B8",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: "rotate(45deg)",
            }}
          >
            <span
              style={{
                transform: "rotate(-45deg)",
                fontFamily: ff,
                fontWeight: 900,
                fontSize: 16,
                color: "#00C2B8",
              }}
            >
              {countryInitial}
            </span>
          </div>
          <div>
            <div
              style={{
                fontFamily: ff,
                fontWeight: 900,
                fontSize: 22,
                color: "#FFFFFF",
                letterSpacing: 5,
                lineHeight: 1,
              }}
            >
              {countryName}
            </div>
            <div
              style={{
                fontSize: 9,
                color: "rgba(255,255,255,0.35)",
                letterSpacing: 2,
                fontWeight: 600,
              }}
            >
              GOV.OS · {turnLabel}
            </div>
          </div>
        </div>

        {/* Stats */}
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            gap: 24,
            padding: "0 24px",
          }}
        >
          <TopStat label="APROBACIÓN" value={`${approval}%`} color={aColor} ffMono={ffMono} />
          <VSep />
          <TopStat label="ESTABILIDAD" value={`${stability}%`} color={sColor} ffMono={ffMono} />
          <VSep />
          <TopStat label="PIB" value={gdpLabel} color="#00C2B8" ffMono={ffMono} />
          <VSep />
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                fontSize: 9,
                color: "rgba(255,255,255,0.4)",
                letterSpacing: 2,
                fontWeight: 700,
              }}
            >
              ALERTAS
            </span>
            <div
              style={{
                background: "#FF2090",
                color: "#FFFFFF",
                fontFamily: ffMono,
                fontSize: 15,
                fontWeight: 700,
                padding: "2px 10px",
                border: "2px solid #FFFFFF",
              }}
            >
              {unresolvedCount}
            </div>
          </div>
        </div>

        {/* AVANZAR */}
        <div
          style={{
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            gap: 12,
            paddingRight: 20,
            borderRight: "2px solid rgba(255,255,255,0.12)",
          }}
        >
          <button
            onClick={handleAdvance}
            disabled={!gameState || isLoading || !!gameOver || hasPendingDecisions}
            title={hasPendingDecisions ? "Resuelve la decisión pendiente para poder avanzar" : undefined}
            style={{
              cursor:
                !gameState || isLoading || !!gameOver || hasPendingDecisions ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "0 24px",
              height: 42,
              background: hasPendingDecisions ? "#FF2090" : isLoading ? "#008E8A" : "#00C2B8",
              border: "2.5px solid #FFFFFF",
              boxShadow: "3px 3px 0 #FFFFFF",
              fontFamily: ff,
              fontSize: 15,
              fontWeight: 900,
              color: "#0A0A0A",
              letterSpacing: 3,
              opacity: !gameState || !!gameOver ? 0.5 : 1,
            }}
          >
            {hasPendingDecisions
              ? "⚠ DECISIÓN PENDIENTE"
              : isLoading
                ? "▶ PROCESANDO..."
                : "▶ AVANZAR"}
          </button>
          <div
            style={{
              fontSize: 9,
              color: "rgba(255,255,255,0.3)",
              letterSpacing: 2,
              textAlign: "center",
              marginTop: 3,
              fontWeight: 600,
            }}
          >
            TURNO {turnLabel}
          </div>
          <div style={{ display: "flex", gap: 2 }} title="Avance automático (F6.2)">
            {AUTO_ADVANCE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                onClick={() => setAutoAdvanceSpeed(opt.key)}
                disabled={!gameState || !!gameOver}
                title={
                  opt.key === "off"
                    ? "Avance automático desactivado"
                    : `Avance automático: ${opt.label}`
                }
                style={{
                  cursor: !gameState || !!gameOver ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minWidth: 28,
                  height: 28,
                  padding: "0 6px",
                  background: autoAdvanceSpeed === opt.key ? "#00C2B8" : "#1A1A2E",
                  border: `2px solid ${autoAdvanceSpeed === opt.key ? "#00C2B8" : "rgba(255,255,255,0.2)"}`,
                  fontFamily: ff,
                  fontSize: 10,
                  fontWeight: 900,
                  color: autoAdvanceSpeed === opt.key ? "#0A0A0A" : "rgba(255,255,255,0.5)",
                  opacity: !gameState || !!gameOver ? 0.5 : 1,
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {aiAvailable && (
            <button
              onClick={() => setShowAdvisor(true)}
              disabled={!gameState || !!gameOver}
              title="Consultar Asesor IA"
              style={{
                cursor: !gameState || !!gameOver ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 42,
                height: 42,
                background: "#1A1A2E",
                border: "2.5px solid #00C2B8",
                boxShadow: "3px 3px 0 #00C2B8",
                opacity: !gameState || !!gameOver ? 0.5 : 1,
              }}
            >
              <Sparkles style={{ width: 20, height: 20, color: "#00C2B8" }} />
            </button>
          )}
        </div>

        {/* Presidente + Reloj */}
        <div
          style={{
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            gap: 16,
            paddingLeft: 20,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 9,
                color: "rgba(255,255,255,0.35)",
                letterSpacing: 1.5,
                fontWeight: 700,
              }}
            >
              PRESIDENTE
            </div>
            <div
              style={{ fontSize: 14, color: "#FFFFFF", fontWeight: 700, letterSpacing: 0.5 }}
            >
              {president}
            </div>
          </div>
          <VSep />
          <div style={{ fontFamily: ffMono, fontSize: 20, color: "#00C2B8", letterSpacing: 2 }}>
            {time}
          </div>
        </div>
      </div>

      {/* ═══ BODY ═══ */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
        {/* SIDEBAR */}
        <div
          style={{
            flexShrink: 0,
            width: 216,
            background: "#FFFFFF",
            borderRight: "3px solid #0A0A0A",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ flex: 1, overflowY: "auto" }}>
            {NAV_ITEMS.map((item) => {
              const isActive =
                pathname === item.href || pathname?.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "12px 16px",
                    borderLeft: `4px solid ${isActive ? "#00C2B8" : "transparent"}`,
                    borderBottom: "1px solid rgba(0,0,0,0.07)",
                    background: isActive ? "#F5F0E8" : "#FFFFFF",
                    color: isActive ? "#0A0A0A" : "#666",
                    fontSize: 12,
                    fontWeight: isActive ? 800 : 600,
                    letterSpacing: 2,
                    textTransform: "uppercase" as const,
                    minHeight: 44,
                    textDecoration: "none",
                    fontFamily: ff,
                  }}
                >
                  <span
                    style={{ fontSize: 15, width: 18, textAlign: "center", flexShrink: 0 }}
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
          <div
            style={{
              padding: "12px 16px",
              borderTop: "3px solid #0A0A0A",
              fontSize: 9,
              color: "#888",
              lineHeight: 2.2,
              fontWeight: 700,
              letterSpacing: 1,
              background: "#FFFFFF",
              fontFamily: ff,
            }}
          >
            <div>● SYS: ONLINE</div>
            <div>● CIFRADO: AES-2048</div>
            <div>● SESIÓN: SEGURA</div>
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                fontSize: 9,
                color: "#888",
                fontWeight: 700,
                letterSpacing: 1,
                padding: 0,
                fontFamily: ff,
                marginTop: 2,
              }}
            >
              ● CERRAR SESIÓN
            </button>
          </div>
        </div>

        {/* CONTENT */}
        <main
          style={{
            flex: 1,
            overflowY: "auto",
            overflowX: "hidden",
            padding: 28,
          }}
        >
          {children}
        </main>
      </div>

      <NotificationsPanel open={showNotifications} onOpenChange={setShowNotifications} />
      <PendingDecisionModal />
      {aiAvailable && (
        <AiAdvisorPanel
          open={showAdvisor}
          onOpenChange={setShowAdvisor}
          gameId={gameId ?? ""}
          currentYear={gameState?.currentYear ?? 1}
          currentMonth={gameState?.currentMonth ?? 1}
        />
      )}
    </div>
  );
}

function TopStat({
  label,
  value,
  color,
  ffMono,
}: {
  label: string;
  value: string;
  color: string;
  ffMono: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span
        style={{
          fontSize: 9,
          color: "rgba(255,255,255,0.4)",
          letterSpacing: 2,
          fontWeight: 700,
        }}
      >
        {label}
      </span>
      <span style={{ fontFamily: ffMono, fontSize: 18, color }}>{value}</span>
    </div>
  );
}

function VSep() {
  return (
    <div style={{ width: 1, height: 20, background: "rgba(255,255,255,0.12)" }} />
  );
}
