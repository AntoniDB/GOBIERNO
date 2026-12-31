"use client";

import { useMemo } from "react";
import { useGameStore } from "@/lib/store/game-store";
import { BALANCE } from "@/lib/balance";
import { projectEconomyMonth, type EconomyProjection } from "@/lib/engine/economy-projection";
import { calculateTaxRevenue } from "@/lib/engine/economy";
import { debtAnnualRate, debtToGdp, monthlyDebtInterest } from "@/lib/engine/fiscal";
import { interestBurden, ratingFromScore, ratingSpread } from "@/lib/engine/rating";
import { isDebtCrisisOpen } from "@/lib/engine/debt-crisis";
import { exchangeRateOf, tariffRate } from "@/lib/engine/foreign-trade";
import { monetaryCredibility, policyRate, taylorRate } from "@/lib/engine/monetary";
import { CYCLE_PHASE_LABELS, cycleDamping, cycleOf } from "@/lib/engine/business-cycle";
import { industryDeviation } from "@/lib/engine/industry";

const FF = "var(--font-barlow-condensed,'Barlow Condensed',sans-serif)";
const FFM = "var(--font-share-tech-mono,'Share Tech Mono',monospace)";
const GOOD = "#00C87E";
const BAD = "#FF2090";

const money = (n: number) => `M$ ${(n / 1_000_000).toFixed(1)}`;
const signed = (n: number, f: (v: number) => string) => `${n < 0 ? "−" : "+"}${f(Math.abs(n))}`;

interface Row {
  label: string;
  cur: number;
  prop: number;
  fmt: (n: number) => string;
  /** Hacia dónde es mejor: colorea la diferencia (undefined = sin juicio) */
  better?: "up" | "down";
  /** Diferencia mínima para mostrarla */
  eps: number;
}

function buildRows(c: EconomyProjection, p: EconomyProjection): Row[] {
  const pct = (n: number) => `${n.toFixed(1)}%`;
  return [
    { label: "Recaudación", cur: c.revenue, prop: p.revenue, fmt: money, better: "up", eps: 50_000 },
    { label: "Gasto (ministerios + fijos + obras)", cur: c.ministryExpenses + c.fixedExpenses + c.otherOutflows, prop: p.ministryExpenses + p.fixedExpenses + p.otherOutflows, fmt: money, eps: 50_000 },
    { label: "Caja del mes (superávit / déficit)", cur: c.cashBalance, prop: p.cashBalance, fmt: (n) => signed(n, money), better: "up", eps: 50_000 },
    { label: "Deuda total", cur: c.debtAfter, prop: p.debtAfter, fmt: money, better: "down", eps: 50_000 },
    { label: "Deuda / PIB", cur: c.debtToGdp * 100, prop: p.debtToGdp * 100, fmt: pct, better: "down", eps: 0.05 },
    { label: "Inflación anual", cur: c.inflation, prop: p.inflation, fmt: pct, better: "down", eps: 0.05 },
    { label: "Tipo de cambio (100 = inicial)", cur: c.exchangeRate, prop: p.exchangeRate, fmt: (n) => n.toFixed(1), eps: 0.05 },
    { label: "Balanza comercial", cur: c.tradeBalance, prop: p.tradeBalance, fmt: (n) => signed(n, money), better: "up", eps: 50_000 },
    { label: "Puntaje de calificación", cur: c.creditScore ?? 0, prop: p.creditScore ?? 0, fmt: (n) => n.toFixed(1), better: "up", eps: 0.05 },
  ];
}

function Card({ title, children, accent = "#00C2B8" }: { title: string; children: React.ReactNode; accent?: string }) {
  return (
    <div style={{ background: "#FFFFFF", border: "2.5px solid #0A0A0A", boxShadow: `4px 4px 0 ${accent}`, padding: 18 }}>
      <div style={{ fontFamily: FF, fontSize: 15, fontWeight: 900, letterSpacing: 2, textTransform: "uppercase", borderBottom: "2px solid #0A0A0A", paddingBottom: 8, marginBottom: 12 }}>
        {title}
      </div>
      {children}
    </div>
  );
}

function Kpi({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div style={{ border: "2px solid #0A0A0A", padding: "8px 10px", background: "#F5F0E8" }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#666", letterSpacing: 1.5, textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontFamily: FFM, fontSize: 18, color: color ?? "#0A0A0A" }}>{value}</div>
      {sub && <div style={{ fontSize: 10, color: "#666" }}>{sub}</div>}
    </div>
  );
}

function Line({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, padding: "2px 0" }}>
      <span>{label}</span>
      <span style={{ fontFamily: FFM, color }}>{value}</span>
    </div>
  );
}

/**
 * Panel de Economía: situación fiscal, monetaria y comercial del país y una proyección del próximo mes
 * "sin cambios" frente a "con tus decisiones pendientes" (presupuestos y sub-decisiones de cualquier ministerio).
 * Usa las mismas funciones puras del motor (engine/economy-projection.ts); es una estimación sin azar.
 */
export function EconomyPanel() {
  const gameState = useGameStore((s) => s.gameState);
  const pendingInput = useGameStore((s) => s.pendingInput);
  const setResponse = useGameStore((s) => s.setDebtCrisisResponse);
  const response = pendingInput.debtCrisisResponse;

  const data = useMemo(() => {
    if (!gameState) return null;
    const current = projectEconomyMonth(gameState);
    const proposed = projectEconomyMonth(gameState, pendingInput);
    const tax = calculateTaxRevenue(gameState);
    const debt = gameState.publicDebt ?? 0;
    return {
      current,
      proposed,
      evasion: tax.evasion,
      debt,
      debtRatio: debtToGdp(debt, gameState.gdp),
      debtRate: debtAnnualRate(gameState),
      rating: ratingFromScore(gameState.creditScore),
      spread: ratingSpread(gameState.creditScore),
      burden: interestBurden(monthlyDebtInterest(gameState), tax.revenue),
      crisisOpen: isDebtCrisisOpen(gameState),
      crisisMonths: gameState.debtCrisisMonths ?? 0,
      marketsClosed: gameState.marketsClosedMonths ?? 0,
      credibility: monetaryCredibility(gameState.organisms ?? []),
      taylor: taylorRate(gameState.inflation),
      rate: policyRate(gameState.ministries),
      tariff: tariffRate(gameState.ministries),
      fx: exchangeRateOf(gameState),
      cycle: cycleOf(gameState),
      damping: cycleDamping(gameState),
    };
  }, [gameState, pendingInput]);

  if (!gameState || !data) return null;
  const rows = buildRows(data.current, data.proposed);
  const hasChanges = rows.some((r) => Math.abs(r.prop - r.cur) >= r.eps) || data.proposed.rating !== data.current.rating;
  const graceLeft = Math.max(0, BALANCE.DEBT_CRISIS_GRACE_MONTHS + 1 - data.crisisMonths);
  const burdenTxt = Number.isFinite(data.burden) ? `${(data.burden * 100).toFixed(1)}%` : "—";
  const ratingColor = !data.rating ? undefined : ["AAA", "AA", "A", "BBB"].includes(data.rating) ? GOOD : BAD;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {data.crisisOpen && (
        <div style={{ background: "#FFF0F6", border: "2.5px solid #0A0A0A", boxShadow: `4px 4px 0 ${BAD}`, padding: 18 }}>
          <div style={{ fontFamily: FF, fontSize: 16, fontWeight: 900, color: BAD, letterSpacing: 1.5, textTransform: "uppercase" }}>
            Crisis de deuda: los mercados dejaron de prestar
          </div>
          <p style={{ fontSize: 12, margin: "6px 0 10px" }}>
            Los intereses consumen {Number.isFinite(data.burden) ? Math.round(data.burden * 100) : 100}% de la recaudación. Si no respondes en{" "}
            {graceLeft} mes{graceLeft === 1 ? "" : "es"}, el país cae en default automático.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              onClick={() => setResponse(response === "AUSTERITY" ? null : "AUSTERITY")}
              style={{ border: "2px solid #0A0A0A", padding: "6px 12px", fontWeight: 700, cursor: "pointer", background: response === "AUSTERITY" ? "#0A0A0A" : "#FFFFFF", color: response === "AUSTERITY" ? "#FFFFFF" : "#0A0A0A" }}
            >
              Austeridad (−{Math.round(BALANCE.AUSTERITY_BUDGET_CUT * 100)}% presupuestos)
            </button>
            <button
              type="button"
              onClick={() => setResponse(response === "DEFAULT" ? null : "DEFAULT")}
              style={{ border: "2px solid #0A0A0A", padding: "6px 12px", fontWeight: 700, cursor: "pointer", background: response === "DEFAULT" ? BAD : "#FFFFFF", color: response === "DEFAULT" ? "#FFFFFF" : "#0A0A0A" }}
            >
              Declarar default (−{Math.round(BALANCE.DEFAULT_HAIRCUT * 100)}% de la deuda)
            </button>
          </div>
          <p style={{ fontSize: 11, color: "#666", marginTop: 8 }}>
            Austeridad: recorta todos los presupuestos, baja la aprobación y calma a los mercados. Default: quita de la deuda, calificación D, mercados
            cerrados {BALANCE.DEFAULT_MARKET_CLOSURE_MONTHS} meses (el déficit se financia imprimiendo dinero) y sanciones. Se aplica al avanzar el mes.
          </p>
        </div>
      )}
      {data.marketsClosed > 0 && (
        <p style={{ fontSize: 12, color: BAD, fontWeight: 700 }}>
          Mercados cerrados {data.marketsClosed} mes{data.marketsClosed === 1 ? "" : "es"} más tras el default: no hay deuda nueva, el déficit se cubre
          imprimiendo dinero.
        </p>
      )}

      <Card title="Situación económica">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
          <Kpi label="PIB anual" value={`${((gameState.gdp ?? 0) / 1_000_000_000).toFixed(1)}B`} />
          <Kpi label="Deuda / PIB" value={`${(data.debtRatio * 100).toFixed(1)}%`} sub={`${money(data.debt)} al ${(data.debtRate * 100).toFixed(1)}% anual`} />
          <Kpi label="Calificación" value={data.rating ?? "—"} sub={data.rating ? `+${(data.spread * 100).toFixed(1)}% de diferencial` : "se calcula al avanzar el mes"} color={ratingColor} />
          <Kpi label="Inflación anual" value={`${gameState.inflation.toFixed(1)}%`} sub={`meta ${BALANCE.INFLATION_TARGET}%`} />
          <Kpi label="Tipo de cambio" value={data.fx.toFixed(1)} sub="100 = inicial; más alto, moneda más débil" />
          <Kpi
            label="Ciclo económico"
            value={CYCLE_PHASE_LABELS[data.cycle.phase]}
            sub={`índice ${data.cycle.index >= 0 ? "+" : ""}${data.cycle.index.toFixed(2)} · ${Math.max(0, data.cycle.phaseLength - data.cycle.monthsInPhase)} meses restantes aprox.`}
            color={data.cycle.index < -0.2 ? BAD : data.cycle.index > 0.2 ? GOOD : undefined}
          />
          <Kpi label="Balanza comercial" value={signed(gameState.tradeBalance ?? 0, money)} sub="último mes" color={(gameState.tradeBalance ?? 0) < 0 ? BAD : undefined} />
        </div>
      </Card>

      <Card title="Próximo mes: sin cambios vs. con tus decisiones" accent="#2468CC">
        <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "right", fontSize: 10, color: "#666", letterSpacing: 1 }}>
              <th style={{ textAlign: "left", fontWeight: 700 }}>INDICADOR</th>
              <th style={{ fontWeight: 700 }}>SIN CAMBIOS</th>
              <th style={{ fontWeight: 700 }}>CON TUS DECISIONES</th>
              <th style={{ fontWeight: 700 }}>DIF.</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const diff = r.prop - r.cur;
              const shown = Math.abs(diff) >= r.eps;
              const good = r.better === undefined ? undefined : (diff > 0) === (r.better === "up");
              return (
                <tr key={r.label} style={{ borderTop: "1px solid #DDD" }}>
                  <td style={{ padding: "4px 0" }}>{r.label}</td>
                  <td style={{ textAlign: "right", fontFamily: FFM }}>{r.fmt(r.cur)}</td>
                  <td style={{ textAlign: "right", fontFamily: FFM }}>{r.fmt(r.prop)}</td>
                  <td style={{ textAlign: "right", fontFamily: FFM, color: shown && good !== undefined ? (good ? GOOD : BAD) : "#999" }}>
                    {shown ? `${diff > 0 ? "+" : "−"}${r.fmt(Math.abs(diff)).replace(/^[−+]/, "")}` : "—"}
                  </td>
                </tr>
              );
            })}
            <tr style={{ borderTop: "1px solid #DDD" }}>
              <td style={{ padding: "4px 0" }}>Calificación</td>
              <td style={{ textAlign: "right", fontFamily: FFM }}>{data.current.rating ?? "—"}</td>
              <td style={{ textAlign: "right", fontFamily: FFM }}>{data.proposed.rating ?? "—"}</td>
              <td />
            </tr>
          </tbody>
        </table>
        <p style={{ fontSize: 11, color: "#666", marginTop: 8 }}>
          {hasChanges
            ? "Con las decisiones que dejaste pendientes (presupuestos y sub-decisiones de cualquier ministerio)."
            : "Mueve un presupuesto o una decisión de política para ver su efecto aquí."}{" "}
          Estimación sin azar: no incluye eventos, leyes u organismos nuevos ni los cambios de eficiencia del mes.
        </p>
      </Card>

      <Card title="Detalle fiscal, monetario y comercial" accent="#E08800">
        <Line label="Evasión fiscal" value={`${(data.evasion * 100).toFixed(1)}%`} />
        <Line label="Intereses de la deuda / recaudación" value={`${burdenTxt} (crisis desde ${Math.round(BALANCE.DEBT_CRISIS_INTEREST_BURDEN * 100)}%)`} />
        <Line label="Emisión monetaria proyectada" value={`${money(data.proposed.emission)}/mes`} />
        <Line label="Tasa vigente / regla de Taylor" value={`${data.rate.toFixed(1)}% / ${data.taylor.toFixed(1)}%`} />
        <Line label="Credibilidad monetaria" value={`${Math.round(data.credibility * 100)}%`} />
        <Line label="Inflación a la que tiende la economía" value={`${data.proposed.inflationEquilibrium.toFixed(1)}%`} />
        <Line
          label="Producción industrial: oferta / demanda"
          value={`${Math.round(data.proposed.industryRatio * 100)}% (neutral ${Math.round(BALANCE.INDUSTRY_BAND_LOW * 100)}–${Math.round(BALANCE.INDUSTRY_BAND_HIGH * 100)}%)`}
          color={industryDeviation(data.proposed.industryRatio) < 0 ? BAD : industryDeviation(data.proposed.industryRatio) > 0 ? GOOD : undefined}
        />
        <Line
          label="Efecto industrial en Salud, Defensa y Agricultura"
          value={`${data.proposed.industryFactor >= 1 ? "+" : "−"}${Math.abs((data.proposed.industryFactor - 1) * 100).toFixed(1)}% de eficiencia`}
          color={data.proposed.industryFactor < 1 ? BAD : data.proposed.industryFactor > 1 ? GOOD : undefined}
        />
        <Line label="Amortiguación de la recesión (tasa baja, Banco Central, fondo)" value={`${Math.round(data.damping * 100)}% (máx. ${Math.round(BALANCE.CYCLE_FUND_MAX_TOTAL * 100)}%)`} />
        <Line label="Arancel de importación" value={`${data.tariff.toFixed(0)}%`} />
        <Line label="Ingreso arancelario neto vs. inicial" value={`${signed(data.proposed.tariffNet, money)}/mes`} />
        <Line label="Ingreso por aranceles de exportación" value={`${money(data.proposed.exportTax)}/mes`} />
        <Line label="Cobertura del libre comercio" value={`${Math.round(data.proposed.tradeCoverage * 100)}%`} color={data.proposed.tradeCoverage > 0 ? GOOD : undefined} />
        <Line
          label="Inversión extranjera (100 = inicial)"
          value={`${data.proposed.foreignInvestment.toFixed(0)} · remesas ${money(data.proposed.remittances)}/mes`}
          color={data.proposed.foreignInvestment > 105 ? GOOD : data.proposed.foreignInvestment < 95 ? BAD : undefined}
        />
        <Line label="Costo de los incentivos a la inversión" value={`${money(data.proposed.incentivesCost)}/mes`} />
        <Line label="Costo de defender la moneda" value={`${money(data.proposed.interventionCost)}/mes`} />
        <Line label="Exportaciones / importaciones proyectadas" value={`${money(data.proposed.exports)} / ${money(data.proposed.imports)}`} />
      </Card>
    </div>
  );
}
