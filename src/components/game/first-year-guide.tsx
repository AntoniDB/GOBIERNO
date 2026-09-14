"use client";

// ─── Guía del primer año (F6.1, SPEC §8 — Fase 6, sept 2026) ────────────────
// "Tutorial guiado del primer año", con el alcance mínimo sugerido en el
// plan de Fase 6: en vez de un sistema de tooltips/overlay nuevo (caro,
// requiere instrumentar cada pantalla), una guía autocontenida en el
// Dashboard — la primera pantalla que ve cualquier jugador — con punteros
// a las pantallas clave y al Asesor de IA (ya existente, ai-advisor-panel.tsx)
// para orientación proactiva. Se muestra mientras currentYear === 1 (todas
// las partidas arrancan en año 1, seed-game.ts) y hasta que el jugador la
// descarta — el descarte se guarda en localStorage por gameId (una
// conveniencia por-navegador, no estado de juego: si el jugador entra desde
// otro dispositivo la vuelve a ver, sin consecuencia real).

import { useCallback, useSyncExternalStore } from "react";
import Link from "next/link";

const FF = "var(--font-barlow-condensed,'Barlow Condensed',sans-serif)";

function dismissKey(gameId: string): string {
  return `gobierno-primer-anio-guia-vista-${gameId}`;
}

/** Sin evento nativo para cambios de localStorage en la misma pestaña — no hace falta re-render fuera de la accion propia del componente (que llama forceUpdate manualmente via el evento "storage" solo cubre otras pestañas, aceptable para esta conveniencia). */
function subscribe(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

/**
 * Lee el descarte de localStorage vía useSyncExternalStore — la forma
 * correcta de leer una fuente externa (no el estado de React) sin caer en
 * el antipatrón "efecto que solo llama setState" (react-hooks/set-state-in-effect).
 * getServerSnapshot devuelve `true` (oculto) para que el primer render en
 * el servidor nunca muestre la guía — se revela recien en el cliente si
 * corresponde, sin mismatch de hidratacion (useSyncExternalStore esta
 * diseñado para tolerar esa diferencia).
 */
function useIsDismissed(gameId: string): boolean {
  const getSnapshot = useCallback(() => {
    if (!gameId) return true;
    try {
      return localStorage.getItem(dismissKey(gameId)) === "1";
    } catch {
      return false;
    }
  }, [gameId]);
  const getServerSnapshot = useCallback(() => true, []);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

const STEPS: { href: string; label: string; description: string }[] = [
  {
    href: "/ministerios",
    label: "Ministerios",
    description: "Ajusta el presupuesto y las decisiones de cada ministerio — la palanca principal de tu gobierno.",
  },
  {
    href: "/congreso",
    label: "Congreso",
    description: "Revisa las leyes propuestas antes de avanzar el mes: necesitan votos para aprobarse.",
  },
  {
    href: "/relaciones-exteriores",
    label: "Relaciones Exteriores",
    description: "Propón alianzas y tratados comerciales con países vecinos según su relación contigo.",
  },
  {
    href: "/infraestructura",
    label: "Infraestructura",
    description: "Compará el desarrollo de cada región del país — la desigualdad territorial tiene efectos reales.",
  },
];

export function FirstYearGuide({
  gameId,
  currentYear,
  aiAvailable,
}: {
  gameId: string;
  currentYear: number;
  aiAvailable: boolean;
}) {
  const dismissed = useIsDismissed(gameId);

  if (dismissed || currentYear !== 1) return null;

  const handleDismiss = () => {
    try {
      localStorage.setItem(dismissKey(gameId), "1");
      // localStorage.setItem no dispara "storage" en la MISMA pestaña (solo
      // en otras) — se despacha a mano para que useSyncExternalStore vuelva
      // a leer el snapshot de inmediato.
      window.dispatchEvent(new Event("storage"));
    } catch {
      // sin persistencia disponible — se vuelve a mostrar la proxima carga, sin mayor consecuencia
    }
  };

  return (
    <div
      style={{
        background: "#FFFFFF",
        border: "2.5px solid #0A0A0A",
        boxShadow: "4px 4px 0 #00C2B8",
        padding: 20,
        marginBottom: 18,
        position: "relative",
      }}
    >
      <button
        onClick={handleDismiss}
        aria-label="Cerrar guía"
        style={{
          position: "absolute",
          top: 12,
          right: 12,
          width: 26,
          height: 26,
          background: "#0A0A0A",
          color: "#FFFFFF",
          border: "none",
          cursor: "pointer",
          fontFamily: FF,
          fontWeight: 800,
          fontSize: 13,
          lineHeight: 1,
        }}
      >
        ✕
      </button>

      <div
        style={{
          background: "#00C2B8",
          color: "#0A0A0A",
          fontSize: 9,
          fontWeight: 800,
          letterSpacing: 2.5,
          padding: "4px 12px",
          display: "inline-block",
          marginBottom: 10,
        }}
      >
        AÑO 1 · GUÍA DE INICIO
      </div>
      <div style={{ fontSize: 18, fontWeight: 900, color: "#0A0A0A", letterSpacing: 1, marginBottom: 6 }}>
        Bienvenido a tu primer año de gobierno
      </div>
      <p style={{ fontSize: 12, color: "#555", fontWeight: 600, lineHeight: 1.5, marginBottom: 16, maxWidth: 640 }}>
        Cada mes tomás decisiones y avanzás el turno. Estas 4 pantallas son un buen punto de partida
        {aiAvailable ? " — y tu Asesor de Gobierno (el ícono ✦ arriba) puede analizar tu situación en cualquier momento." : "."}
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        {STEPS.map((step) => (
          <Link
            key={step.href}
            href={step.href}
            style={{
              display: "block",
              padding: "10px 14px",
              background: "#F5F0E8",
              border: "2px solid #0A0A0A",
              textDecoration: "none",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, color: "#0A0A0A", letterSpacing: 1.5, marginBottom: 4, fontFamily: FF }}>
              {step.label.toUpperCase()}
            </div>
            <div style={{ fontSize: 10, color: "#777", fontWeight: 600, lineHeight: 1.4 }}>
              {step.description}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
