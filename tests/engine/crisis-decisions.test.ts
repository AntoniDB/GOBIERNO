import { describe, it, expect } from "vitest";
import type { EventState, RegimeMetricsState } from "@/lib/engine/types";
import {
  detectNewPendingDecisions,
  findDecisionOption,
  applyDecisionOptionEffects,
} from "@/lib/engine/crisis-decisions";

function crearEvento(overrides?: Partial<EventState>): EventState {
  return {
    id: "ev-1",
    type: "DISEASE_OUTBREAK",
    severity: 60,
    year: 2024,
    month: 3,
    description: "Brote de Gripe estacional en Costa Pacifica: prevalencia del 18.2%.",
    effectsApplied: { diseaseId: "d-gripe" },
    resolvedAt: null,
    ...overrides,
  };
}

function crearMetricas(overrides?: Partial<RegimeMetricsState>): RegimeMetricsState {
  return {
    powerConcentration: 30,
    pressFreedom: 70,
    judicialIndependence: 60,
    politicalPluralism: 70,
    civilLiberties: 70,
    transparency: 50,
    militarySubordination: 60,
    ...overrides,
  };
}

describe("detectNewPendingDecisions", () => {
  it("crea una decision para un evento cuyo tipo esta en CRISIS_DECISIONS", () => {
    const decisions = detectNewPendingDecisions([crearEvento()]);
    expect(decisions).toHaveLength(1);
    expect(decisions[0].decisionKey).toBe("disease_outbreak_response");
    expect(decisions[0].eventType).toBe("DISEASE_OUTBREAK");
    expect(decisions[0].resolvedAt).toBeNull();
    expect(decisions[0].chosenOptionKey).toBeNull();
    expect(decisions[0].context.eventDescription).toBe(crearEvento().description);
  });

  it("no crea decision para un tipo de evento sin catalogo", () => {
    const decisions = detectNewPendingDecisions([crearEvento({ type: "SCANDAL" })]);
    expect(decisions).toHaveLength(0);
  });

  it("procesa varios eventos, mezclando los que tienen catalogo y los que no", () => {
    const decisions = detectNewPendingDecisions([
      crearEvento({ id: "ev-1", type: "DISEASE_OUTBREAK" }),
      crearEvento({ id: "ev-2", type: "SCANDAL" }),
      crearEvento({ id: "ev-3", type: "HOSPITAL_COLLAPSE" }),
    ]);
    expect(decisions).toHaveLength(2);
    expect(decisions.map((d) => d.eventType)).toEqual(["DISEASE_OUTBREAK", "HOSPITAL_COLLAPSE"]);
  });

  it("genera ids deterministas basados en tipo + id del evento", () => {
    const decisions = detectNewPendingDecisions([crearEvento({ id: "ev-42" })]);
    expect(decisions[0].id).toBe("decision-DISEASE_OUTBREAK-ev-42");
  });
});

describe("findDecisionOption", () => {
  it("encuentra una opcion valida por decisionKey + optionKey", () => {
    const option = findDecisionOption("disease_outbreak_response", "cuarentena_nacional");
    expect(option).not.toBeNull();
    expect(option?.key).toBe("cuarentena_nacional");
  });

  it("devuelve null si decisionKey no existe", () => {
    expect(findDecisionOption("no_existe", "algo")).toBeNull();
  });

  it("devuelve null si optionKey no existe dentro de una decision valida", () => {
    expect(findDecisionOption("disease_outbreak_response", "no_existe")).toBeNull();
  });
});

describe("applyDecisionOptionEffects", () => {
  it("aplica delta de tesoreria sin tocar metricas si la opcion no las declara", () => {
    const option = findDecisionOption("disease_outbreak_response", "no_intervenir")!;
    const result = applyDecisionOptionEffects(crearMetricas(), 1_000_000_000, option);
    expect(result.treasury).toBe(1_000_000_000); // "no_intervenir" no tiene costo
    expect(result.regimeMetrics).toEqual(crearMetricas());
  });

  it("aplica delta negativo de civilLiberties y costo de tesoreria (cuarentena nacional)", () => {
    const option = findDecisionOption("disease_outbreak_response", "cuarentena_nacional")!;
    const result = applyDecisionOptionEffects(crearMetricas(), 1_000_000_000, option);
    expect(result.regimeMetrics.civilLiberties).toBe(62); // 70 - 8
    expect(result.treasury).toBe(1_000_000_000 - 80_000_000);
    // El resto de metricas queda sin cambios
    expect(result.regimeMetrics.pressFreedom).toBe(70);
  });

  it("clampa metricas de regimen a [0, 100]", () => {
    const option = findDecisionOption("disease_outbreak_response", "cuarentena_nacional")!;
    const result = applyDecisionOptionEffects(
      crearMetricas({ civilLiberties: 3 }),
      1_000_000_000,
      option,
    );
    expect(result.regimeMetrics.civilLiberties).toBe(0); // 3 - 8 clampado a 0
  });

  it("no muta el objeto de metricas original", () => {
    const original = crearMetricas();
    const option = findDecisionOption("disease_outbreak_response", "cuarentena_nacional")!;
    applyDecisionOptionEffects(original, 1_000_000_000, option);
    expect(original.civilLiberties).toBe(70); // sin cambios
  });
});
