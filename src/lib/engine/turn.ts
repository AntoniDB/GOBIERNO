// ─── Orquestador principal del motor de turno ────────────────────────────────
// Ejecuta los 14 pasos del ciclo mensual en orden, usando funciones puras.
// Recibe GameState + TurnInput + rng, devuelve TurnOutput con el nuevo estado,
// snapshot, notificaciones, eventos y coberturas mediáticas.

import type {
  GameState,
  TurnInput,
  TurnOutput,
  MinistryState,
  OfficialState,
  OrganismState,
  JudicialCaseState,
  TurnNotification,
  EventState,
  MediaCoverageData,
  MediaPollData,
} from "./types";
import { BALANCE, scaleByPopulation } from "../balance";
// ── Funciones del motor (económicas, ministeriales, corrupción, indicadores)
import { calculateIncome } from "./economy";
import { calculateExpenses } from "./economy";
import { calculateTreasury } from "./economy";
import { calculateGDP } from "./economy";
import { collectibleBase, debtToGdp, evasionRate } from "./fiscal";
import { applyCentralBankPolicy, calculateInflation, monetaryEmission } from "./monetary";
import { addEventShocks, decayIndicatorShocks, indicatorShock } from "./shocks";
import { applyEventStateEffects } from "./event-effects";
import {
  exchangeRateOf, exchangeRateTarget, interventionCost, interventionLevel, monthlyExports, monthlyOtherImports,
  nextExchangeRate, tariffRevenueDelta, exportTaxRevenue,
} from "./foreign-trade";
import { advanceDebtCrisis, applyDebtCrisisResponse, settleMonth, updateCreditScore } from "./debt-crisis";
import { calculateMinistryEfficiency, calculateMinistryInternalCorruption } from "./ministries";
import { updateOfficialCorruption } from "./corruption";
import {
  calculateHealth,
  calculateHealthRegional,
  calculateGini,
  calculateSocialMobility,
} from "./indicators";
// ── Funciones escritas en este módulo ────────────────────────────────────
import { calculateApprovalByClass, currentApproval, smoothApproval, calculateClassDemands } from "./approval";
import { advanceJudicialCases, openAutoCases } from "./justice";
import { evaluateMotions } from "./congress";
import {
  calculateRegimeMetrics,
  regenerateRegimeMetrics,
} from "./regime";
import { triggerRandomEvents, applyEventEffects } from "./events";
import { generateMediaCoverage, generateDecisionCoverage, generateEditorialCoverage, generateMediaPolls, generateInvestigativeReports } from "./media";
import { createMonthSnapshot } from "./snapshot";
import { checkGameOverConditions, canBeAssassinated, electionResult } from "./game-over";
import { generateCandidates, removeExpiredCandidates, candidateHireCost } from "./candidates";
import { scaleCost } from "./cost-scale";
import { resolveOrganismConfig } from "./organism-config";
import { applySubDecisionChanges } from "./sub-decisions";
import { advanceDecisions, createNewDecisions, applyDecisionEffects } from "./long-running-decisions";
import { createNewPrograms, advancePrograms, programNotifications } from "./programs";
import { processResourceBalance } from "./resource-balance";
import { applyIndustrialSupply } from "./industry";
import { projectIndustrySupply } from "./economy-projects";
import { ftaCoverage } from "./free-trade";
import { fdiIndexOf, fdiTarget, incentiveCost, monthlyRemittances, nextFdi } from "./foreign-investment";
import { advanceBusinessCycle } from "./business-cycle";
import { processTradeFlows } from "./trade";
import {
  CRISIS_DETECTORS,
  updateEfficiencyStreak,
  type CrisisContext,
} from "./health-crises";
import { entityId } from "./ids";
import { detectNewPendingDecisions } from "./crisis-decisions";
import { runLegislativeElection } from "./legislative-elections";
import { updateEducationLevels } from "./education";
import { updateEconomicSectors } from "./economic-sectors";
import { updateSecurityCategories, applyDrugPolicyRegimePressure } from "./security";
import { updateDefenseBranches } from "./defense";
import { updateJusticeCaseloads, applyRegionalJusticeAccessPressure } from "./justice-caseload";
import { updateAgricultureSectors } from "./agriculture";
import { updateLaborSegments, calculateUnemploymentWithLaborSegments } from "./labor";
import { updateScienceFields } from "./science-tech";
import { updatePopulationSegments, calculateLifeExpectancyWithDemographics } from "./demographics";
import { applyCulturalInvestmentRegimePressure } from "./culture";
import { updateSocialProgramCoverages } from "./social-development";
import { updateInfrastructures, calculateCrimeRateWithRegions, calculateEducationLevelWithRegions, calculatePovertyWithRegionalDispersion, calculateFoodSecurityWithRegions } from "./infrastructure";
import { calculateRegimeType, calculateSanctionsMultiplier, calculateGDPWithTreaties, updateCountries, processTreatyProposals, updateTreaties } from "./geopolitics";

/**
 * Clona profundamente el estado del juego para mutarlo de forma segura.
 */
function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

/**
 * Procesa un turno completo (un mes) de la simulación.
 *
 * Ejecuta los 14 pasos en orden:
 *  1. Aplicar decisiones del jugador
 *  2. Calcular income
 *  3. Calcular expenses
 *  4. Actualizar tesoro
 *  5. Calcular eficiencia ministerial
 *  6. Actualizar corrupción individual
 *  7. Calcular corrupción global
 *  8. Recalcular indicadores sociales
 *  9. Recalcular aprobación por clase
 * 10. Avanzar casos judiciales + abrir casos automáticos
 * 11. Recalcular métricas de régimen
 * 12. Disparar eventos aleatorios
 * 13. Generar coberturas mediáticas
 * 14. Crear snapshot mensual
 *
 * @param state - Estado actual del juego
 * @param input - Decisiones del jugador para este turno
 * @param rng - Función generadora de números aleatorios (determinista)
 * @returns Resultado completo del turno
 */
export function processTurn(
  state: GameState,
  input: TurnInput,
  rng: () => number
): TurnOutput {
  // Clonar estado para trabajar sobre copia mutable
  const newState = cloneState(state);
  const allNotifications: TurnNotification[] = [];
  let allNewEvents: EventState[] = [];
  let allMediaCoverages: MediaCoverageData[] = [];
  let allMediaPolls: MediaPollData[] = [];

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 1: Aplicar decisiones del jugador
  // ═══════════════════════════════════════════════════════════════════════

  // 1a. Ajustes de presupuesto por ministerio
  if (input.budgetAdjustments) {
    for (const [ministryKey, newPercent] of Object.entries(
      input.budgetAdjustments
    )) {
      // Math.max/min propagan NaN: un valor no numérico dejaría el presupuesto en NaN
      if (typeof newPercent !== "number" || !Number.isFinite(newPercent)) {
        allNotifications.push({
          type: "warning",
          title: "Ajuste de presupuesto rechazado",
          description: `El presupuesto de ${ministryKey} debe ser un número.`,
        });
        continue;
      }
      const clamped = Math.max(
        BALANCE.MIN_BUDGET_PERCENT,
        Math.min(BALANCE.MAX_BUDGET_PERCENT, newPercent)
      );
      const ministry = newState.ministries.find(
        (m) => m.key === ministryKey
      );
      if (ministry) {
        ministry.budgetPercent = clamped;
      }
    }
  }

  // 1b. Cambios de sub-decisiones por ministerio (solo claves y rangos válidos)
  for (const reason of applySubDecisionChanges(newState.ministries, input.subDecisionChanges)) {
    allNotifications.push({
      type: "warning",
      title: "Sub-decisión rechazada",
      description: `${reason[0].toUpperCase()}${reason.slice(1)}.`,
    });
  }

  // 1c. Decisiones de comercio exterior: targetVolume de cada TradeFlow
  if (input.tradeFlowDecisions) {
    for (const [flowId, cfg] of Object.entries(input.tradeFlowDecisions)) {
      const flow = newState.tradeFlows.find((f) => f.id === flowId);
      if (flow) {
        flow.targetVolume = Math.max(0, cfg.targetVolume);
      }
    }
  }

  // 1d. Nombramientos: asignar funcionarios a ministerios
  if (input.appointments) {
    for (const [ministryKey, officialId] of Object.entries(input.appointments)) {
      const official = newState.officials.find(
        (o) => o.id === officialId
      );
      if (!official) continue;

      const matchingMinistry = newState.ministries.find(
        (m) => m.key === ministryKey
      );
      if (!matchingMinistry) continue;

      // Si ya tenia un ministro, desasignarlo
      if (matchingMinistry.ministerOfficialId) {
        const oldMinister = newState.officials.find(
          (o) => o.id === matchingMinistry.ministerOfficialId
        );
        if (oldMinister) {
          oldMinister.ministryId = null;
        }
      }

      // Si el nuevo oficial ya estaba en otro ministerio, desasignarlo de alli
      if (official.ministryId) {
        const oldMinistry = newState.ministries.find(
          (m) => m.id === official.ministryId
        );
        if (oldMinistry) {
          oldMinistry.ministerOfficialId = null;
        }
      }

      matchingMinistry.ministerOfficialId = official.id;
      official.ministryId = matchingMinistry.id;
    }
  }

  // 1d. Crear nuevos organismos
  if (input.newOrganisms) {
    let orgIndex = 0;
    for (const [type, config] of Object.entries(input.newOrganisms)) {
      // Presupuesto, personal y autonomía los elige el jugador, pero el motor los valida y acota
      const resolved = resolveOrganismConfig(config, newState.population);
      for (const warning of resolved.warnings) {
        allNotifications.push({
          type: "warning",
          title: "Configuración de organismo ajustada",
          description: `${config.name}: ${warning}.`,
        });
      }
      if (resolved.budgetAdjusted) {
        allNotifications.push({
          type: "info",
          title: "Presupuesto de organismo ajustado",
          description: `${config.name}: el presupuesto se fijó en M$ ${Math.round(resolved.monthlyBudget / 1_000_000)} (rango permitido para el país).`,
        });
      }
      const organism: OrganismState = {
        id: entityId(newState, "org", newState.currentYear, newState.currentMonth, orgIndex),
        type,
        name: config.name,
        monthlyBudget: resolved.monthlyBudget,
        staff: resolved.staff,
        effectiveness: 50,
        autonomyLevel: resolved.autonomyLevel,
        headOfficialId: config.headOfficialId ?? null,
      };
      newState.organisms.push(organism);
      orgIndex++;

      if (config.headOfficialId) {
        const head = newState.officials.find(
          (o) => o.id === config.headOfficialId
        );
        if (head) {
          // Asignar rol válido según tipo de organismo
          const organismRoleMap: Record<string, string> = {
            COMPTROLLER: "COMPTROLLER",
            ANTICORRUPTION_PROSECUTION: "PROSECUTOR",
            INTELLIGENCE: "CHIEF_OF_INTELLIGENCE",
            OMBUDSMAN: "OMBUDSMAN",
            CONSTITUTIONAL_COURT: "JUDGE",
            CENTRAL_BANK: "CENTRAL_BANK_PRESIDENT",
            TAX_AGENCY: "COMPTROLLER",
            ELECTORAL_COUNCIL: "JUDGE",
          };
          head.role = organismRoleMap[type] ?? head.role;
          allNotifications.push({
            type: "info",
            title: "Nuevo organismo creado",
            description: `Se ha creado el organismo ${config.name} con ${head.name} como director.`,
          });
        }
      }
    }
  }

  // 1d. Cambiar titular de organismos existentes
  if (input.organismHeadChanges) {
    const organismRoleMap: Record<string, string> = {
      COMPTROLLER: "COMPTROLLER",
      ANTICORRUPTION_PROSECUTION: "PROSECUTOR",
      INTELLIGENCE: "CHIEF_OF_INTELLIGENCE",
      OMBUDSMAN: "OMBUDSMAN",
      CONSTITUTIONAL_COURT: "JUDGE",
      CENTRAL_BANK: "CENTRAL_BANK_PRESIDENT",
      TAX_AGENCY: "COMPTROLLER",
      ELECTORAL_COUNCIL: "JUDGE",
    };
    for (const [organismId, headOfficialId] of Object.entries(input.organismHeadChanges)) {
      const org = newState.organisms.find((o) => o.id === organismId);
      if (!org) continue;
      const head = newState.officials.find((o) => o.id === headOfficialId);
      if (!head) continue;

      // Si el oficial ya lideraba otro organismo, desasignarlo
      for (const other of newState.organisms) {
        if (other.id !== organismId && other.headOfficialId === headOfficialId) {
          other.headOfficialId = null;
        }
      }

      org.headOfficialId = headOfficialId;
      head.role = organismRoleMap[org.type] ?? head.role;

      allNotifications.push({
        type: "info",
        title: "Titular asignado",
        description: `${head.name} ha sido designado como nuevo titular del organismo ${org.name}.`,
      });
    }
  }

  // 1d-2. Disolver organismos
  if (input.dissolveOrganismIds && input.dissolveOrganismIds.length > 0) {
    // Mapa de impacto en métricas de régimen al disolver cada tipo
    const dissolveRegimeImpacts: Record<string, Record<string, number>> = {
      COMPTROLLER: { transparency: -10, powerConcentration: 3 },
      ANTICORRUPTION_PROSECUTION: { transparency: -8, judicialIndependence: -5, powerConcentration: 3 },
      INTELLIGENCE: { civilLiberties: -3, powerConcentration: -2 },
      OMBUDSMAN: { civilLiberties: -10, transparency: -5, powerConcentration: 5 },
      CONSTITUTIONAL_COURT: { judicialIndependence: -15, powerConcentration: 8 },
      CENTRAL_BANK: { powerConcentration: 3 },
      TAX_AGENCY: { transparency: -5, powerConcentration: 2 },
      ELECTORAL_COUNCIL: { politicalPluralism: -12, powerConcentration: 8 },
    };

    for (const organismId of input.dissolveOrganismIds) {
      const org = newState.organisms.find((o) => o.id === organismId);
      if (!org || org.effectiveness <= 0) continue;

      // Liberar al titular
      if (org.headOfficialId) {
        const head = newState.officials.find((o) => o.id === org.headOfficialId);
        if (head) {
          head.ministryId = null;
          head.status = "ACTIVE";
        }
        org.headOfficialId = null;
      }

      // Marcar como disuelto (efectividad a 0)
      org.effectiveness = 0;
      org.monthlyBudget = 0;
      org.staff = 0;
      // Reintegrar presupuesto al tesoro (una devolución simbólica)
      // El ajuste real se hace via el presupuesto mensual que ya no se gasta

      // Aplicar impactos en métricas de régimen
      const regimeMetricKeys: Record<string, keyof typeof newState.regimeMetrics> = {
        transparency: "transparency",
        judicialIndependence: "judicialIndependence",
        civilLiberties: "civilLiberties",
        powerConcentration: "powerConcentration",
        politicalPluralism: "politicalPluralism",
      };
      const impacts = dissolveRegimeImpacts[org.type] ?? {};
      for (const [key, value] of Object.entries(impacts)) {
        const metricKey = regimeMetricKeys[key];
        if (metricKey) {
          const current = newState.regimeMetrics[metricKey];
          newState.regimeMetrics[metricKey] = Math.max(0, Math.min(100, current + value));
        }
      }

      allNotifications.push({
        type: "info",
        title: "Organismo disuelto",
        description: `El organismo ${org.name} ha sido disuelto. Su titular y presupuesto han sido liberados.`,
      });
    }
  }

  // 1e. Acciones sobre medios
  if (input.mediaActions) {
    for (const [mediaId, action] of Object.entries(input.mediaActions)) {
      const medium = newState.media.find((m) => m.id === mediaId);
      if (!medium) continue;

      switch (action) {
        case "censor":
          medium.status = "CENSORED";
          medium.credibility = Math.max(10, medium.credibility - 20);
          allNotifications.push({
            type: "warning",
            title: "Medio censurado",
            description: `El medio ${medium.name} ha sido censurado por el gobierno.`,
          });
          break;
        case "close":
          medium.status = "CLOSED";
          allNotifications.push({
            type: "warning",
            title: "Medio clausurado",
            description: `El medio ${medium.name} ha sido clausurado.`,
          });
          break;
        case "boost":
          medium.reach = Math.min(100, medium.reach + 10);
          medium.credibility = Math.min(100, medium.credibility + 5);
          allNotifications.push({
            type: "info",
            title: "Medio impulsado",
            description: `El gobierno ha impulsado al medio ${medium.name}.`,
          });
          break;
        case "restore":
          medium.status = "ACTIVE";
          allNotifications.push({
            type: "info",
            title: "Medio restaurado",
            description: `El medio ${medium.name} ha sido restaurado y vuelve a operar libremente.`,
          });
          break;
        case "buyAffinity": {
          // Siempre se puede comprar afinidad, incluso si el medio esta CENSORED o CLOSED
          const buyAffinityCost = scaleCost(BALANCE.MEDIA_BUY_AFFINITY_COST, newState.population);
          if (newState.treasury >= buyAffinityCost) {
            newState.treasury -= buyAffinityCost;
            medium.governmentAffinity = Math.min(
              100,
              medium.governmentAffinity + BALANCE.MEDIA_BUY_AFFINITY_AMOUNT
            );
            // La compra de afinidad implica acuerdos bajo mesa que reducen transparencia
            newState.regimeMetrics.transparency = Math.max(
              0,
              newState.regimeMetrics.transparency + BALANCE.MEDIA_BUY_AFFINITY_TRANSPARENCY_PENALTY
            );
            allNotifications.push({
              type: "info",
              title: "Afinidad mediatica comprada",
              description: `Se ha mejorado la afinidad de ${medium.name} mediante incentivos economicos. Costo: M$ ${(buyAffinityCost / 1_000_000).toFixed(1)}.`,
            });
          }
          break;
        }
        case "none":
        default:
          break;
      }
    }
  }

  // 1f. Investigaciones: abrir casos judiciales contra funcionarios
  if (input.investigations && input.investigations.length > 0) {
    let caseIdx = 0;
    const prosecutors = newState.officials.filter(
      (o) => o.role === "PROSECUTOR" && o.status === "ACTIVE"
    );
    const judges = newState.officials.filter(
      (o) => o.role === "JUDGE" && o.status === "ACTIVE"
    );

    // Dedeuplicar: el mismo officialId solo se procesa una vez
    const seenIds = new Set<string>();

    for (const officialId of input.investigations) {
      if (seenIds.has(officialId)) continue;
      seenIds.add(officialId);

      const official = newState.officials.find(
        (o) => o.id === officialId
      );
      if (!official) continue;

      // Validar que el funcionario esté en condiciones de ser investigado.
      // Solo funcionarios ACTIVE pueden ser investigados por orden del ejecutivo.
      // Esto es una validación de servidor — la UI también la aplica, pero no se debe
      // confiar únicamente en el cliente.
      if (official.status !== "ACTIVE") continue;

      // Verificar si ya existe un caso activo del mismo tipo para este funcionario
      const existingActive = newState.judicialCases.find(
        (jc) =>
          jc.defendantOfficialId === official.id &&
          jc.caseType === "CORRUPTION" &&
          jc.currentPhase !== "CLOSED"
      );
      if (existingActive) continue;

      // Excluir al acusado de la lista de fiscales y jueces
      const eligibleProsecutors = prosecutors.filter(
        (o) => o.id !== official.id
      );
      const eligibleJudges = judges.filter(
        (o) => o.id !== official.id
      );
      if (eligibleProsecutors.length === 0 || eligibleJudges.length === 0) continue;

      const prosecutor =
        eligibleProsecutors.length > 0
          ? eligibleProsecutors[caseIdx % eligibleProsecutors.length]
          : null;
      const judge =
        eligibleJudges.length > 0 ? eligibleJudges[caseIdx % eligibleJudges.length] : null;

      const investigationCase: JudicialCaseState = {
        id: entityId(
          newState,
          "invest",
          newState.currentYear,
          newState.currentMonth,
          caseIdx
        ),
        defendantOfficialId: official.id,
        caseType: "CORRUPTION",
        currentPhase: "INVESTIGATION",
        monthsInPhase: 0,
        evidenceStrength: 30 + Math.floor(rng() * 30),
        prosecutorId: prosecutor?.id ?? null,
        judgeId: judge?.id ?? null,
        verdict: null,
        sentenceMonths: null,
      };

      newState.judicialCases.push(investigationCase);
      official.status = "INVESTIGATED";
      caseIdx++;

      allNotifications.push({
        type: "case",
        title: "Investigación abierta",
        description: `Se ha abierto una investigación contra ${official.name} por orden del ejecutivo.`,
      });
    }
  }

  // 1g. Contratar candidatos: cambiar status de CANDIDATE a ACTIVE
  // y descontar el costo del tesoro
  if (input.hireCandidateIds && input.hireCandidateIds.length > 0) {
    for (const candidateId of input.hireCandidateIds) {
      const candidate = newState.officials.find(
        (o) => o.id === candidateId && o.status === "CANDIDATE"
      );
      if (!candidate) continue;

      const sameRoleCount = newState.officials.filter(
        (o) => o.role === candidate.role && o.status === "ACTIVE"
      ).length;
      const hireCost = candidateHireCost(sameRoleCount, newState.population);

      if (newState.treasury >= hireCost) {
        newState.treasury -= hireCost;
        candidate.status = "ACTIVE";
        allNotifications.push({
          type: "info",
          title: "Candidato contratado",
          description: `${candidate.name} ha sido contratado como ${candidate.role}. Costo: M$ ${(hireCost / 1_000_000).toFixed(1)}.`,
        });
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 1h: Pool de candidatos naturales
  // Cada 6 meses se generan nuevos funcionarios (candidatos) segun el
  // nivel educativo. Los candidatos expiran si no se contratan en 6 meses.
  // ═══════════════════════════════════════════════════════════════════════
  newState.officials = removeExpiredCandidates(
    newState.officials,
    newState.currentYear,
    newState.currentMonth
  );

  const newCandidates = generateCandidates(newState, rng);
  if (newCandidates.length > 0) {
    newState.officials.push(...newCandidates);
    allNotifications.push({
      type: "info",
      title: "Nuevos candidatos disponibles",
      description: `Han surgido ${newCandidates.length} nuevo(s) candidato(s) para cargos publicos. Revisalos en Justicia > Candidatos.`,
    });
  }

  // Los choques de eventos de meses anteriores se disipan al inicio, antes de calcular ingresos, eficiencias e
  // indicadores: todos ven el mismo choque vigente (Issues 25 y 26)
  decayIndicatorShocks(newState);
  // El ciclo económico avanza en el mismo punto: PIB, desempleo e ingresos del mes lo ven igual (Fase 4)
  allNotifications.push(...advanceBusinessCycle(newState));

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 1i: Banco Central autónomo (Economía, Fase 2)
  // Fija la tasa de interés con la regla de Taylor y anula la emisión, por encima
  // de lo que haya pedido el jugador este mes.
  // ═══════════════════════════════════════════════════════════════════════
  allNotifications.push(...applyCentralBankPolicy(newState, input.subDecisionChanges?.ECONOMY));

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 1j: Respuesta a la crisis de deuda (Economía, Fase 3)
  // Austeridad (recorta los presupuestos ya ajustados por el jugador) o default.
  // ═══════════════════════════════════════════════════════════════════════
  allNotifications.push(...applyDebtCrisisResponse(newState, input.debtCrisisResponse));

  // ═══════════════════════════════════════════════════════════════════════
  // ════════════════════════════════════════════════════════
  // PASO 1k: Propuestas de tratado (contenido nuevo, sept 2026)
  // Solo prosperan las propuestas cuya relacion es elegible para ese tipo
  // (ALLIANCE/COMMERCIAL/NON_AGGRESSION) sin tratado activo ya del mismo
  // tipo — ver geopolitics.ts:processTreatyProposals/isEligibleForTreaty.
  // ═══════════════════════════════════════════════════════════════════════
  if (input.proposeTreaties && input.proposeTreaties.length > 0) {
    const newTreaties = processTreatyProposals(
      newState,
      input.proposeTreaties,
      (index) => entityId(newState, "treaty", newState.currentYear, newState.currentMonth, index)
    );
    if (newTreaties.length > 0) {
      newState.treaties = [...(newState.treaties ?? []), ...newTreaties];
      for (const treaty of newTreaties) {
        const country = newState.countries.find((c) => c.id === treaty.countryId);
        const label = treaty.type === "COMMERCIAL"
          ? "Tratado comercial firmado"
          : treaty.type === "NON_AGGRESSION"
            ? "Pacto de no agresión firmado"
            : "Alianza firmada";
        const verbo = treaty.type === "COMMERCIAL"
          ? "un tratado comercial con"
          : treaty.type === "NON_AGGRESSION"
            ? "un pacto de no agresión con"
            : "una alianza con";
        allNotifications.push({
          type: "info",
          title: label,
          description: `Se ha formalizado ${verbo} ${country?.name ?? "otro país"}.`,
        });
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // ════════════════════════════════════════════════════════
  // PASO 2: Calcular ingresos fiscales (+ emisión monetaria, ingreso no tributario)
  // ═══════════════════════════════════════════════════════════════════════
  const income = calculateIncome(newState);
  const emission = monetaryEmission(newState.ministries, income);
  if (emission > 0) {
    allNotifications.push({
      type: "warning",
      title: "Emisión monetaria",
      description: `Se emitieron M$ ${(emission / 1_000_000).toFixed(1)} para financiar al Estado. Alivia el tesoro, pero presiona la inflación de los próximos meses.`,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 3: Calcular gastos
  // ═══════════════════════════════════════════════════════════════════════
  const expenses = calculateExpenses(newState);

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 4: Actualizar tesoro
  // ═══════════════════════════════════════════════════════════════════════
  newState.treasury = calculateTreasury(newState.treasury, income + emission, expenses);

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 4b: Avanzar decisiones de varios meses (LRD)
  // - Decrementa monthsRemaining de cada LRD activa
  // - Descuenta monthlyCost del tesoro por cada LRD activa
  // - Crea nuevas LRD desde el input del jugador
  // - Marca COMPLETED las que llegan a 0 meses restantes
  // - Cancela las marcadas por el jugador
  // ═══════════════════════════════════════════════════════════════════════

  // Crear nuevas LRD (antes de avanzar, para que no se avancen en el mismo turno)
  const { decisions: newDecisions, rejections: decisionRejections } = createNewDecisions(newState, input);
  for (const reason of decisionRejections) {
    allNotifications.push({ type: "warning", title: "Decisión rechazada", description: reason });
  }

  // Avanzar LRD existentes
  const lrdResult = advanceDecisions(newState, input);
  newState.treasury -= lrdResult.totalCost;

  // Agregar nuevas LRD al estado
  newState.longRunningDecisions = [
    ...lrdResult.updatedDecisions,
    ...newDecisions,
  ];

  // Aplicar efectos de LRD completadas
  if (lrdResult.completed.length > 0) {
    applyDecisionEffects(lrdResult.completed, newState);
    for (const completed of lrdResult.completed) {
      allNotifications.push({
        type: "info",
        title: "Decisión completada",
        description: `La decisión "${completed.name}" se ha completado tras ${completed.totalMonths} meses.`,
      });
    }
  }

  for (const cancelled of lrdResult.cancelled) {
    allNotifications.push({
      type: "warning",
      title: "Decisión cancelada",
      description: `La decisión "${cancelled.name}" ha sido cancelada. Se pierde lo invertido.`,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 4c: Avanzar programas operativos del Ministerio de Salud
  // (Salud-3A Capa D). Programas persistentes (campañas de vacunacion,
  // prevencion, salud mental) que el Ministro activa sin Senado.
  // - Crea nuevos programas desde el input del jugador
  // - Descuenta monthlyCost del tesoro por cada programa activo
  // - Aplica efectos sobre diseasePrevalences (reduccion o recuperacion)
  // - Cancela los indicados por el jugador
  // ═══════════════════════════════════════════════════════════════════════

  // Crear nuevos programas (antes de avanzar, para que no se avancen el mismo mes)
  const { programs: newPrograms, rejections: programRejections } = createNewPrograms(newState, input);
  for (const reason of programRejections) {
    allNotifications.push({ type: "warning", title: "Programa rechazado", description: reason });
  }

  // Avanzar programas existentes
  const progResult = advancePrograms(newState, input);
  newState.treasury -= progResult.totalCost;

  // Agregar nuevos programas al estado
  newState.programs = [
    ...progResult.updatedPrograms,
    ...newPrograms,
  ];

  // Notificaciones de programas cancelados este mes
  allNotifications.push(...programNotifications(progResult.cancelled));

  // Notificacion de programas nuevos
  for (const np of newPrograms) {
    allNotifications.push({
      type: "info",
      title: "Programa iniciado",
      description: `Se ha iniciado un nuevo programa operativo.`,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 5: Calcular eficiencia de cada ministerio
  // ═══════════════════════════════════════════════════════════════════════
  for (const ministry of newState.ministries) {
    const minister = ministry.ministerOfficialId
      ? newState.officials.find((o) => o.id === ministry.ministerOfficialId)
      : undefined;
    const directors = newState.officials.filter(
      (o) => o.role === "MINISTRY_DIRECTOR" && o.ministryId === ministry.id && o.status === "ACTIVE"
    );
    ministry.efficiency = calculateMinistryEfficiency(ministry, minister, directors.length > 0 ? directors : undefined);
    // Issue 26: una epidemia tensa a Salud y una ola de criminalidad a Seguridad (choques que se disipan)
    if (ministry.key === "HEALTH" || ministry.key === "salud") {
      ministry.efficiency = Math.max(0, ministry.efficiency - indicatorShock(newState, "healthEfficiency"));
    } else if (ministry.key === "SECURITY" || ministry.key === "seguridad") {
      ministry.efficiency = Math.max(0, ministry.efficiency - indicatorShock(newState, "securityEfficiency"));
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 5b: Balance de recursos entre ministerios
  // - Calcula produccion y consumo nacional por tipo de recurso
  // - Actualiza stocks con floor 0 y decaimiento de excedente
  // - Ajusta eficiencia de ministerios con deficit/bonus de recursos
  // ═══════════════════════════════════════════════════════════════════════
  processResourceBalance(newState);

  // Producción industrial (Economía, Fase 4): la razón oferta/demanda mueve la eficiencia de Salud, Defensa y Agricultura
  const industrialRatio = applyIndustrialSupply(newState.ministries, projectIndustrySupply(newState));
  if (industrialRatio < BALANCE.INDUSTRY_BAND_LOW - 0.1) {
    allNotifications.push({
      type: "warning",
      title: "Escasez de producción industrial",
      description: `La industria produce ${Math.round(industrialRatio * 100)}% de lo que piden Salud, Defensa y Agricultura (equipamiento, maquinaria, insumos): su eficiencia cae. Sube la eficiencia de Economía o el proteccionismo, o recorta esos presupuestos.`,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 5c: Procesar flujos de comercio exterior (Salud-3B-i)
  // - Calcula volumen de importaciones por bien
  // - Aplica restricción por tesorería (curva continua)
  // - Aplica sanctionsMultiplier (reduce volumen, no costo)
  // - Descuenta costo total del tesoro
  // ═══════════════════════════════════════════════════════════════════════
  const tradeFlowsSnapshot = processTradeFlows(newState);

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 5d: Comercio exterior agregado y tipo de cambio (Economía, Fase 4)
  // - Exportaciones (productividad, apertura, tipo de cambio, represalia por aranceles, sanciones)
  // - Otras importaciones (apertura, aranceles, tipo de cambio) y su ingreso arancelario neto al tesoro
  // - Balanza → presión sobre el tipo de cambio, que se mueve con inercia; la intervención cambiaria cuesta tesoro
  // ═══════════════════════════════════════════════════════════════════════
  const monthlyGdp = calculateGDP(newState) / 12;
  const exportsValue = monthlyExports(newState, monthlyGdp);
  const otherImports = monthlyOtherImports(newState, monthlyGdp);
  // Remesas de utilidades de la inversión extranjera (sobre el nivel inicial): suman a las importaciones y presionan el tipo de cambio
  const remittances = monthlyRemittances(newState, monthlyGdp);
  const totalImports = tradeFlowsSnapshot.totalImports + otherImports + remittances;
  // Exportaciones = las del modelo agregado + el excedente del stock industrial (parques industriales, processTradeFlows)
  const totalExports = exportsValue + (tradeFlowsSnapshot.totalExports ?? 0);
  newState.totalExports = totalExports;
  newState.totalImports = totalImports;
  newState.tradeBalance = totalExports - totalImports;
  // Aranceles de importación (rebajados por el libre comercio) y retenciones a la exportación (Fase 4, entrega C)
  newState.treasury += tariffRevenueDelta(newState.ministries, otherImports, ftaCoverage(newState)) + exportTaxRevenue(newState.ministries, exportsValue);
  // Exenciones a la inversión extranjera
  newState.treasury -= incentiveCost(newState.ministries, monthlyGdp);

  const previousFx = exchangeRateOf(newState);
  const fxStep = nextExchangeRate(
    previousFx,
    exchangeRateTarget({ tradeDeficit: -newState.tradeBalance, monthlyGdp, inflation: newState.inflation, creditScore: newState.creditScore }),
    interventionLevel(newState.ministries),
  );
  newState.treasury -= interventionCost(fxStep.avoidedMove, monthlyGdp);
  newState.exchangeRate = fxStep.rate;
  const fxMovePct = ((fxStep.rate - previousFx) / previousFx) * 100;
  if (Math.abs(fxMovePct) >= BALANCE.FX_WARN_MOVE) {
    allNotifications.push({
      type: "warning",
      title: fxMovePct > 0 ? "Depreciación fuerte de la moneda" : "Apreciación fuerte de la moneda",
      description: `El tipo de cambio se movió ${fxMovePct > 0 ? "+" : ""}${fxMovePct.toFixed(1)}% este mes (índice ${fxStep.rate.toFixed(0)}). ${fxMovePct > 0 ? "Encarece lo importado y presiona la inflación, pero abarata tus exportaciones." : "Abarata lo importado, pero resta competitividad a tus exportaciones."}`,
    });
  }

  // PASO 5e: Inversión extranjera acumulada: se acerca con inercia al objetivo que fija el clima de negocios (Fase 4, entrega C)
  const previousFdi = fdiIndexOf(newState);
  newState.foreignInvestment = nextFdi(previousFdi, fdiTarget(newState, calculateRegimeType(newState)));
  if (previousFdi >= BALANCE.FDI_WARN_LOW && newState.foreignInvestment < BALANCE.FDI_WARN_LOW) {
    allNotifications.push({
      type: "warning",
      title: "Fuga de inversión extranjera",
      description: `El clima de negocios (calificación, corrupción, apertura, impuestos) ahuyenta al capital extranjero: el índice cayó a ${newState.foreignInvestment.toFixed(0)} y frena el PIB y el empleo.`,
    });
  } else if (previousFdi <= BALANCE.FDI_WARN_HIGH && newState.foreignInvestment > BALANCE.FDI_WARN_HIGH) {
    allNotifications.push({
      type: "info",
      title: "Boom de inversión extranjera",
      description: `El capital extranjero fluye al país (índice ${newState.foreignInvestment.toFixed(0)}): más PIB y empleo, pero también remesas de utilidades al exterior.`,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 6: Actualizar corrupción individual de cada funcionario
  // ═══════════════════════════════════════════════════════════════════════
  for (const official of newState.officials) {
    official.corruption = updateOfficialCorruption(official, newState);
  }

  // Sincronizar internalCorruption de cada ministerio con promedio
  // ponderado de sus officials (ministro + directores subordinados).
  // La nueva formula de eficiencia lee la corrupcion del ministro
  // directamente, pero persistimos internalCorruption para UI.
  for (const ministry of newState.ministries) {
    ministry.internalCorruption = calculateMinistryInternalCorruption(
      ministry,
      newState.officials
    );
  }

  // PASO 7 (corrupcion global pre-judicial) se elimino en F3.5: quedo sin
  // uso tras un refactor previo — la clasificacion de regimen ya no ocurre
  // aqui, sino en snapshot.ts PASO 14 y game-over.ts PASO 15, ambos DESPUES
  // de PASO 9 (advanceJudicialCases), asi que ambos ya usan corrupcion
  // post-judicial de forma consistente. KNOWN_ISSUES.md #1 documentaba
  // exactamente esta divergencia contra el `globalCorruption` de aqui, que
  // ya no existe — resuelto, ver KNOWN_ISSUES.md.

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 8: Recalcular indicadores sociales explícitamente
  // Cada indicador se deriva de la eficiencia ministerial real calculada
  // en el paso 5. Se persisten en GameState para que los pasos siguientes
  // (eventos, aprobación, snapshot) usen valores frescos.
  // La inflación va primero: tiene memoria (parte de la del mes anterior) y la
  // pobreza y la aprobación la leen del estado.
  // ═══════════════════════════════════════════════════════════════════════
  newState.inflation = calculateInflation(newState, { taxRevenue: income, expenses, emission }).inflation;
  // F3.7: catálogo de cobertura social añade un segundo término real a la
  // pobreza legacy (que ya leía eficiencia ministerial, pero ignoraba
  // focalización/prioridad demográfica). Se actualiza antes para que
  // calculatePovertyWithSocialPrograms lea el catálogo fresco.
  newState.socialProgramCoverages = updateSocialProgramCoverages(newState);
  // Fase 4 (Desarrollo Social Capa A): penalización por dispersión regional
  // de pobreza, encima del catálogo de cobertura social.
  newState.povertyRate = calculatePovertyWithRegionalDispersion(newState);
  // Nucleo comun de Trabajo (profundizacion de F5.3): catalogo de segmentos
  // FORMAL/INFORMAL reemplaza al wrapper simple sobre el desempleo legacy.
  // Se actualiza antes para que calculateUnemploymentWithLaborSegments lea
  // el catalogo fresco (mismo orden que el resto de catalogos de este PASO).
  newState.laborSegments = updateLaborSegments(newState);
  newState.unemploymentRate = calculateUnemploymentWithLaborSegments(newState);
  // Nucleo comun de Ciencia y Tecnologia (profundizacion de F5.3): catalogo
  // BASIC/APPLIED. No alimenta ningun indicador agregado nacional
  // directamente (el motor no tenia uno para este ministerio) — su salida
  // real es calculateEngineerProductionFromScienceTech (resource-balance.ts,
  // PASO 5c) y calculateLabEquipmentDemand, ambas ya calculadas este turno
  // contra el catalogo del turno anterior (mismo retraso de un turno que
  // calculateTeacherDemand con educationLevels).
  newState.scienceFields = updateScienceFields(newState);
  newState.sickRate = calculateHealthRegional(newState);
  // F3.6: catálogo de sectores reemplaza el `foodSecurity` legacy (solo
  // eficiencia, nunca importaciones pese a que SPEC §5 lo pedía).
  newState.agricultureSectors = updateAgricultureSectors(newState);
  // F5.3/Fase 4: bono/penalidad de calidad ambiental (Medio Ambiente) +
  // bono/penalidad de infraestructura rural regional (Agricultura Capa A),
  // no el legacy `calculateFoodSecurityWithTrade` solo.
  newState.foodSecurity = calculateFoodSecurityWithRegions(newState);
  // F3.3: catálogo por categoría reemplaza al `crimeRate` agregado legacy.
  newState.securityCategories = updateSecurityCategories(newState);
  // Fase 4 (Seguridad Capa A): penalización/bono por dificultad de acceso
  // estatal regional, encima del agregado de categorías.
  newState.crimeRate = calculateCrimeRateWithRegions(newState, newState.securityCategories);
  // F3.4: catálogo por rama militar — sin agregado legacy que reemplazar
  // (defenseImpact en game-over.ts sigue usando efficiency×budgetPercent;
  // el catálogo aporta el modificador de golpe por lealtad, ver ese archivo).
  newState.defenseBranches = updateDefenseBranches(newState);
  // F3.1: catálogo por nivel reemplaza al agregado legacy eficiencia×presupuesto.
  newState.educationLevels = updateEducationLevels(newState);
  // Fase 4 (Educación Capa A): bono/penalización por infraestructura
  // regional, encima del agregado de niveles.
  newState.educationLevel = calculateEducationLevelWithRegions(newState, newState.educationLevels);
  // F3.2: catálogo de sectores reemplaza al factor eficiencia/100 del PIB. economicSectors debe actualizarse ANTES
  // del PIB porque lo lee fresco. La inflación (con tasa de interés y Banco Central) ya se calculó arriba: es una sola.
  newState.economicSectors = updateEconomicSectors(newState);
  // F5.1: catálogo de infraestructura aporta un bono multiplicativo al PIB
  // (calidad de energía/agua/caminos/etc.) — se actualiza antes para que
  // calculateGDPWithRegions (que encadena calculateGDPWithInfrastructure)
  // lea el catálogo fresco.
  newState.infrastructures = updateInfrastructures(newState);
  // F5.2: régimen politico calculado una vez y reutilizado para el PIB
  // (inversion extranjera), sanctionsMultiplier (comercio exterior,
  // trade.ts en PASO 5c) y la evolucion de relaciones con paises vecinos.
  const currentRegimeType = calculateRegimeType(newState);
  // Fase 4 (Economía Capa A) + tratados: penalización por dispersión
  // regional de infraestructura y bono por alianzas activas, encima de la
  // cadena PIB existente (ver geopolitics.ts).
  newState.gdp = calculateGDPWithTreaties(newState, newState.economicSectors, newState.infrastructures, currentRegimeType);
  // sanctionsMultiplier queda listo para el PASO 5c (trade.ts) del PRÓXIMO
  // turno — este turno ya calculó su comercio exterior con el valor de
  // regimen del turno anterior. Deliberado, no un bug de orden: aplicar el
  // regimen de ESTE turno a un paso que ya corrió seria retroactivo.
  newState.sanctionsMultiplier = calculateSanctionsMultiplier(currentRegimeType);
  newState.countries = updateCountries(newState);
  // Tratados: se rompen automaticamente los ALLIANCE cuyo pais ya no esta
  // en ALLY — DESPUES de updateCountries, mismo orden que
  // applyDrugPolicyRegimePressure/applyCulturalInvestmentRegimePressure
  // (lee el regimen YA actualizado de este turno).
  newState.treaties = updateTreaties(newState, newState.countries);

  // Demografía detallada (PHASE2.md §6): flujo de tramos etarios, no toca
  // state.population real (ver cabecera de demographics.ts).
  newState.populationSegments = updatePopulationSegments(newState);
  // Esperanza de vida: se calcula a partir de los indicadores ya frescos,
  // mas la calidad demografica del catalogo recien actualizado.
  newState.lifeExpectancy = calculateLifeExpectancyWithDemographics(newState);

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 9: Avanzar casos judiciales + abrir casos automáticos
  // (produce regimeImpacts que usa el paso 10)
  // ═══════════════════════════════════════════════════════════════════════
  const { updatedCases, updatedOfficials, notifications: caseNotifications, regimeImpacts } =
    advanceJudicialCases(newState.judicialCases, newState.officials);
  newState.judicialCases = updatedCases;
  for (const upd of updatedOfficials) {
    const off = newState.officials.find((o) => o.id === upd.id);
    if (off) {
      off.status = upd.status;
      if ((upd as { corruption?: number }).corruption !== undefined) {
        off.corruption = (upd as { corruption?: number }).corruption!;
      }
    }
  }
  allNotifications.push(...caseNotifications);

  const { newCases, notifications: autoCaseNotifications } = openAutoCases(
    newState,
    rng
  );
  newState.judicialCases.push(...newCases);
  allNotifications.push(...autoCaseNotifications);

  // F3.5: catálogo por tipo de caso — se actualiza AQUÍ (no en PASO 8) a
  // propósito: lee `state.judicialCases` para su backlog real, y debe
  // reflejar los casos YA avanzados/abiertos/cerrados este mes, no el
  // estado de casos de antes de PASO 9. Mismo criterio de frescura que
  // llevó a resolver KNOWN_ISSUES.md #1 (usar datos post-judicial).
  newState.justiceCaseloads = updateJusticeCaseloads(newState);

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 9.5: Evaluar mociones del congreso (censura, juicio político)
  // ═══════════════════════════════════════════════════════════════════════
  const generalApproval = currentApproval(newState);
  const motions = evaluateMotions(
    {
      officials: newState.officials.map((o) => ({
        id: o.id, name: o.name, role: o.role,
        corruption: o.corruption, status: o.status,
      })),
      senators: newState.senators,
      parties: newState.parties,
      generalApproval,
    },
    rng,
  );

  for (const motion of motions) {
    if (motion.type === "censure_ministro" && motion.targetOfficialId) {
      const target = newState.officials.find((o) => o.id === motion.targetOfficialId);
      if (target) {
        target.status = "DISMISSED";
        allNotifications.push({
          type: "crisis",
          title: "Censura del Congreso",
          description: `El Congreso ha censurado al ministro ${motion.targetName}. Ha sido destituido de su cargo.`,
        });
      }
    } else if (motion.type === "juicio_politico") {
      allNotifications.push({
        type: "crisis",
        title: "Juicio politico iniciado",
        description: "El Congreso ha iniciado un juicio politico contra el mandatario. La situacion es critica y podria terminar en la destitucion.",
        severity: 90,
      });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 10: Recalcular métricas de régimen + clasificar
  // (se ejecuta antes de eventos para que las métricas estén actualizadas
  //  al evaluar condiciones como subordinación militar para golpes.
  //  regimeImpacts viene del paso 9)
  // ═══════════════════════════════════════════════════════════════════════
  const regimeActions = {
    censorMedia: Object.values(input.mediaActions ?? {}).some(
      (a) => a === "censor" || a === "close"
    ),
    restoreMedia: Object.values(input.mediaActions ?? {}).some(
      (a) => a === "restore"
    ),
    nombrarJuecesAfines: Object.keys(input.appointments ?? {}).some(
      (r) => r === "JUDGE"
    ),
    disolverCongreso: false,
    estadoEmergencia: newState.activeLaws.some(
      (l) => l.lawKey === "estado-emergencia"
    ),
    comprarVotos:
      input.voteBuyingPartyIds !== undefined &&
      input.voteBuyingPartyIds.length > 0,
    directoresAfines: (() => {
      // Detecta si algun ministerio tiene todos sus directores + ministro con authority > 0
      for (const ministry of newState.ministries) {
        const directors = newState.officials.filter(
          (o) => o.role === "MINISTRY_DIRECTOR" && o.ministryId === ministry.id && o.status === "ACTIVE"
        );
        if (directors.length < 3) continue;
        const minister = newState.officials.find(
          (o) => o.id === ministry.ministerOfficialId && o.status === "ACTIVE"
        );
        const allDirectorsAfines = directors.every((d) => d.ideology.authority > 0);
        const ministerAfin = minister ? minister.ideology.authority > 0 : false;
        if (allDirectorsAfines && ministerAfin) return true;
      }
      return false;
    })(),
  };

  const metricsBefore = { ...newState.regimeMetrics };

  newState.regimeMetrics = calculateRegimeMetrics(
    newState.regimeMetrics,
    regimeActions,
    newState.activeLaws,
    newState.organisms,
    regimeImpacts
  );

  newState.regimeMetrics = regenerateRegimeMetrics(
    newState.regimeMetrics,
    metricsBefore
  );

  // F3.3: presión mensual de politicaDrogas sobre libertades civiles. Se
  // aplica DESPUÉS de regenerateRegimeMetrics (no antes) para que la
  // regeneración de este turno no la compare como "sin cambios" y la
  // cancele — el próximo turno ya la ve como el nuevo valor de partida.
  applyDrugPolicyRegimePressure(newState);
  // F5.3: presión mensual de inversión cultural sobre pluralismo político —
  // mismo criterio de orden que la línea anterior (después de
  // regenerateRegimeMetrics, para que no se cancele el mismo turno).
  applyCulturalInvestmentRegimePressure(newState);
  // Fase 4 (Justicia Capa A): presión mensual de acceso estatal regional
  // sobre independencia judicial — mismo criterio de orden.
  applyRegionalJusticeAccessPressure(newState);

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 11: Disparar eventos aleatorios
  // (se ejecuta ANTES de la aprobación para que los eventos del mes
  //  impacten la aprobación que se calcula en el paso 13)
  // ═══════════════════════════════════════════════════════════════════════
  const { newEvents, notifications: eventNotifications } =
    triggerRandomEvents(newState, rng);

  newState.events.push(...newEvents);
  allNewEvents = newEvents;
  allNotifications.push(...eventNotifications);

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 11b: Aplicar efectos de eventos al estado
  // Las epidemias suben sickRate, los desastres descuentan tesorería,
  // las crisis criminales suben crimeRate, etc.
  // ═══════════════════════════════════════════════════════════════════════
  const eventsThisMonth = newState.events.filter(
    (e) =>
      e.year === newState.currentYear &&
      e.month === newState.currentMonth
  );

  const eventDeltas = applyEventEffects(eventsThisMonth);

  // Issue 25: los efectos de los eventos sobre desempleo, enfermos, crimen y alimentación entran como choques
  // persistentes (se suman a la fórmula y se disipan), no como un delta que el snapshot recalculaba y perdía.
  // Issue 26: el resto de los efectos declarados (PIB, eficiencia de Salud/Seguridad, corrupción, reputación,
  // subordinación militar, libertades civiles) también tiene destino: choques o estado persistente.
  addEventShocks(newState, eventDeltas);
  applyEventStateEffects(newState, eventDeltas);
  // PIB con la cadena completa (infraestructura, régimen, regiones, tratados) y los choques de los eventos de este mes
  newState.gdp = calculateGDPWithTreaties(newState, newState.economicSectors, newState.infrastructures, currentRegimeType);
  newState.sickRate = calculateHealthRegional(newState);
  newState.crimeRate = calculateCrimeRateWithRegions(newState, newState.securityCategories);
  // Sin piso en 0: un desastre que supera la caja se financia con deuda al cerrar el mes.
  newState.treasury -= eventDeltas.treasuryDelta;
  // Un ataque especulativo baja la calificación (se aplica al puntaje del mes anterior; el paso 13b lo actualiza)
  if (eventDeltas.creditScoreDelta > 0 && typeof newState.creditScore === "number") {
    newState.creditScore = Math.max(0, newState.creditScore - eventDeltas.creditScoreDelta);
  }
  newState.foodSecurity = calculateFoodSecurityWithRegions(newState);
  newState.inflation = Math.max(0, Math.min(100, newState.inflation + eventDeltas.inflationDelta));
  newState.unemploymentRate = calculateUnemploymentWithLaborSegments(newState);

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 11c: Disparar crisis por ministerio (registro CRISIS_DETECTORS)
  // F1.3: antes este paso invocaba las 5 crisis de Salud por nombre, en
  // secuencia, con notificaciones entretejidas inline. Ahora recorre
  // CRISIS_DETECTORS sin conocer el ministerio o los detalles de cada una —
  // añadir una crisis nueva (de cualquier ministerio) es añadir una entrada
  // al registro en su archivo del motor, no editar este paso.
  // ═══════════════════════════════════════════════════════════════════════

  const crisisContext: CrisisContext = {
    completedLRDTypes: (lrdResult.completed ?? []).map((lrd) => lrd.type),
    generalApproval: currentApproval(newState),
  };

  const autoProposedLaws: string[] = [];

  for (const detectors of Object.values(CRISIS_DETECTORS)) {
    for (const detector of detectors) {
      const events = detector.detect(newState, rng, crisisContext);
      for (const ev of events) {
        newState.events.push(ev);
        allNewEvents.push(ev);
        const fx = ev.effectsApplied as Record<string, unknown>;
        if (fx.autoProposeLaw) {
          autoProposedLaws.push("estado-emergencia");
        }
        allNotifications.push({
          type: detector.notificationType,
          title: detector.notificationTitle,
          description: ev.description,
          severity: ev.severity,
        });
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 11d: Aplicar efectos de crisis + tracking de streaks
  // ═══════════════════════════════════════════════════════════════════════

  for (const detectors of Object.values(CRISIS_DETECTORS)) {
    for (const detector of detectors) {
      const extraNotifications = detector.applyEffects?.(newState, rng) ?? [];
      allNotifications.push(...extraNotifications);
    }
  }

  // Actualizar streak de eficiencia de Salud (para avance medico Crisis 5)
  updateEfficiencyStreak(newState);

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 11e: Detectar decisiones bloqueantes (F2.1, SPEC §7.10)
  // Revisa los eventos generados hasta ahora este mes (PASO 9-11d, de
  // cualquier sistema) contra CRISIS_DECISIONS. Si alguno bloquea,
  // advanceMonth (app/actions/turn.ts) rechazara el proximo avance hasta
  // que el jugador la resuelva via resolvePendingDecision.
  // ═══════════════════════════════════════════════════════════════════════

  newState.pendingDecisions = [
    ...(newState.pendingDecisions ?? []),
    ...detectNewPendingDecisions(allNewEvents),
  ];

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 12: Generar coberturas mediáticas (eventos + decisiones)
  // ═══════════════════════════════════════════════════════════════════════
  allMediaCoverages = generateMediaCoverage(
    newState,
    eventsThisMonth,
    rng
  );

  // Cobertura de decisiones gubernamentales (leyes, presupuestos, organismos, nombramientos)
  const decisionCoverages = generateDecisionCoverage(
    newState,
    input,
    allNewEvents,
    rng
  );
  allMediaCoverages.push(...decisionCoverages);

  // Editoriales de opinión mensuales (una por medio activo)
  const editorialCoverages = generateEditorialCoverage(newState, rng);
  allMediaCoverages.push(...editorialCoverages);

  // Encuestas de opinión simuladas (una por medio activo)
  allMediaPolls = generateMediaPolls(newState, rng);

  // Reportajes de investigación anticorrupción (medios opositores)
  const investigativeResults = generateInvestigativeReports(newState, rng);
  for (const result of investigativeResults) {
    newState.events.push(result.event);
    allNewEvents.push(result.event);
    allMediaCoverages.push(result.coverage);

    // Aplicar reducción de reputación
    const target = newState.officials.find(
      (o) => o.id === result.exposedOfficialId
    );
    if (target) {
      target.reputation = Math.max(
        0,
        target.reputation - result.reputationHit
      );
    }

    // Si dispara caso automático, abrirlo
    if (result.opensCase) {
      const prosecutors = newState.officials.filter(
        (o) => o.role === "PROSECUTOR" && o.status === "ACTIVE"
      );
      const judges = newState.officials.filter(
        (o) => o.role === "JUDGE" && o.status === "ACTIVE"
      );
      if (
        prosecutors.length > 0 &&
        judges.length > 0 &&
        target
      ) {
        const newCase: JudicialCaseState = {
          id: entityId(newState, "auto-invest", newState.currentYear, newState.currentMonth, result.exposedOfficialId),
          defendantOfficialId: result.exposedOfficialId,
          caseType: "CORRUPTION",
          currentPhase: "INVESTIGATION",
          monthsInPhase: 0,
          evidenceStrength: 40 + Math.floor(rng() * 30),
          prosecutorId: prosecutors[0].id,
          judgeId: judges[0].id,
          verdict: null,
          sentenceMonths: null,
        };
        newState.judicialCases.push(newCase);
        if (target) target.status = "INVESTIGATED";
        allNotifications.push({
          type: "case",
          title: "Caso abierto por reportaje",
          description: `Tras el reportaje de investigación, se ha abierto un caso judicial contra ${target.name}.`,
        });
      }
    }

    allNotifications.push({
      type: "warning",
      title: "Reportaje de investigación",
      description: result.event.description,
      severity: result.event.severity,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 12b: Aplicar impacto de coberturas mediáticas a la aprobación
  // Cada cobertura tiene un impactOnApproval por clase social, calculado
  // según el sentimiento y el alcance del medio.
  // ═══════════════════════════════════════════════════════════════════════
  for (const coverage of allMediaCoverages) {
    for (const sc of newState.socialClasses) {
      const impact = coverage.impactOnApproval[sc.key] ?? 0;
      sc.approval = Math.max(0, Math.min(100, sc.approval + impact));
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 13: Recalcular aprobación por clase social
  // Ahora se ejecuta DESPUÉS de eventos (paso 11) y coberturas (paso 12),
  // por lo que ambos afectan la aprobación final de cada clase.
  // La aprobación tiene inercia: se acerca al valor objetivo de este mes (calculateApprovalByClass)
  // una fracción APPROVAL_INERTIA, partiendo de la del mes anterior (más el impacto de las coberturas
  // del paso 12b). Así un mes malo aislado no dispara el fin de partida.
  // ═══════════════════════════════════════════════════════════════════════
  for (const sc of newState.socialClasses) {
    sc.approval = smoothApproval(sc.approval, calculateApprovalByClass(sc, newState, eventsThisMonth));
    sc.demands = calculateClassDemands(sc, newState);
  }

  // Recalcular movilidad social y actualizar porcentajes poblacionales
  const newPopulationPercents = calculateSocialMobility(newState);
  for (const sc of newState.socialClasses) {
    if (newPopulationPercents[sc.key] !== undefined) {
      sc.populationPercent = newPopulationPercents[sc.key];
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 13b: Cerrar la caja del mes (Economía, Fases 1 y 3)
  // - Tesoro negativo → se emite deuda pública por el faltante (tesoro 0); con los mercados cerrados
  //   tras un default se imprime dinero en su lugar (inflación).
  // - Caja por encima de la reserva (DEBT_CASH_RESERVE_MONTHS meses de gasto) → amortiza deuda.
  // - Calificación crediticia del mes y máquina de la crisis de deuda (abrir, plazo, default automático).
  // - Primer turno: se fija la base imponible de referencia con la que se mide la recaudación.
  // ═══════════════════════════════════════════════════════════════════════
  const debtSettlement = settleMonth(newState, expenses, income);
  if (debtSettlement.issued > 0) {
    allNotifications.push({
      type: "warning",
      title: "Emisión de deuda pública",
      description: `El tesoro no alcanzó para cubrir los gastos del mes: se emitieron M$ ${(debtSettlement.issued / 1_000_000).toFixed(1)} de deuda. La deuda total es M$ ${((newState.publicDebt ?? 0) / 1_000_000).toFixed(1)} (${(debtToGdp(newState.publicDebt ?? 0, newState.gdp) * 100).toFixed(1)}% del PIB) y paga intereses cada mes.`,
    });
  }
  if (debtSettlement.amortized > 0) {
    allNotifications.push({
      type: "info",
      title: "Amortización de deuda",
      description: `El superávit permitió amortizar M$ ${(debtSettlement.amortized / 1_000_000).toFixed(1)} de deuda pública. Deuda restante: M$ ${((newState.publicDebt ?? 0) / 1_000_000).toFixed(1)}.`,
    });
  }
  if (debtSettlement.monetized > 0) {
    allNotifications.push({
      type: "warning",
      title: "Déficit monetizado",
      description: `Con los mercados cerrados nadie presta: el banco central imprimió M$ ${(debtSettlement.monetized / 1_000_000).toFixed(1)} para cubrir el déficit y la inflación sube.`,
    });
  }
  updateCreditScore(newState, { monthlyRevenue: income, monthlyExpenses: expenses });
  allNotifications.push(...advanceDebtCrisis(newState, { monthlyRevenue: income, monthlyExpenses: expenses }));
  if (!(newState.fiscalBaseReference && newState.fiscalBaseReference > 0)) {
    // La referencia es la economía "normal" del primer mes: sin el choque de un evento de ese mes (Issue 26) ni el ciclo
    const gdpWithoutShock = calculateGDP({ ...newState, indicatorShocks: { ...newState.indicatorShocks, gdpPct: 0 }, businessCycle: null, foreignInvestment: BALANCE.FDI_BASE });
    const reference = collectibleBase(gdpWithoutShock, evasionRate(newState.officials, newState.organisms));
    newState.fiscalBaseReference = reference > 0 ? reference : null;
  }

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 14: Crear MonthSnapshot
  // ═══════════════════════════════════════════════════════════════════════
  const monthSnapshot = createMonthSnapshot(
    newState,
    newState.currentYear,
    newState.currentMonth
  );

  // ═══════════════════════════════════════════════════════════════════════
  // PASO 15: Evaluar condiciones de fin de partida
  // Lee valores YA calculados (aprobacion, corrupcion, regimen, crimen).
  // No duplica ningun calculo.
  // ═══════════════════════════════════════════════════════════════════════

  // Actualizar contador de meses consecutivos con baja aprobacion (<10%)
  const postApproval = currentApproval(newState);
  if (postApproval < 10) {
    newState.consecutiveLowApprovalMonths = (newState.consecutiveLowApprovalMonths ?? 0) + 1;
  } else {
    newState.consecutiveLowApprovalMonths = 0;
  }

  let gameOver = checkGameOverConditions(newState, undefined, allNotifications);

  // Si no hay game over y es mes de elecciones, verificar si gano
  // para generar notificacion de reeleccion y evento
  if (!gameOver) {
    const totalMonths = (newState.currentYear - 1) * 12 + newState.currentMonth;
    if (totalMonths > 0 && totalMonths % 60 === 0 && newState.currentMonth === 0) {
      const result = electionResult(newState);
      if (result.winner) {
        allNotifications.push({
          type: "info",
          title: "Elecciones presidenciales",
          description: `Has sido reelecto con el ${result.votePercent.toFixed(1)}% de los votos. La oposicion obtuvo el ${(100 - result.votePercent).toFixed(1)}%. Inicias un nuevo mandato.`,
        });

        // Evento de eleccion para cobertura mediatica
        const electionEvent = {
          id: `election-${newState.currentYear}-${newState.currentMonth}`,
          type: "OTHER",
          severity: Math.min(100, Math.round(100 - result.votePercent)),
          year: newState.currentYear,
          month: newState.currentMonth,
          description: `Elecciones presidenciales: el mandatario reelecto con ${result.votePercent.toFixed(1)}% de los votos.`,
          effectsApplied: {} as Record<string, unknown>,
          resolvedAt: null,
        };
        newState.events.push(electionEvent);
        allNewEvents.push(electionEvent);
      }
    }
  }

  // Elecciones legislativas (F2.2, SPEC §4.2): recompone el Congreso cada
  // SENATE_ELECTION_CYCLE_YEARS. Independiente de las presidenciales
  // (default 5 años) — pueden coincidir o no en el mismo mes. Antes de F2.2
  // las bancas se generaban una vez al crear la partida y nunca cambiaban.
  if (!gameOver) {
    const totalMonths = (newState.currentYear - 1) * 12 + newState.currentMonth;
    const legislativeCycleMonths = BALANCE.SENATE_ELECTION_CYCLE_YEARS * 12;
    if (totalMonths > 0 && totalMonths % legislativeCycleMonths === 0 && newState.currentMonth === 0) {
      const legislativeResult = runLegislativeElection(
        newState.parties,
        newState.senators,
        postApproval,
        rng,
        `${newState.currentYear}-${newState.currentMonth}`,
      );
      newState.parties = legislativeResult.parties;
      newState.senators = legislativeResult.senators;

      const winner = legislativeResult.parties.find((p) => p.id === legislativeResult.winningPartyId);
      const winnerLabel = winner
        ? `${winner.name} obtiene la mayor bancada con ${winner.seatsLower + winner.seatsUpper} escaños combinados.`
        : "Se han celebrado elecciones legislativas.";

      allNotifications.push({
        type: "info",
        title: "Elecciones legislativas",
        description: `Se han celebrado elecciones legislativas. ${winnerLabel}`,
      });

      const legislativeElectionEvent = {
        id: `legislative-election-${newState.currentYear}-${newState.currentMonth}`,
        type: "OTHER",
        severity: 20,
        year: newState.currentYear,
        month: newState.currentMonth,
        description: `Elecciones legislativas: ${winnerLabel}`,
        effectsApplied: {} as Record<string, unknown>,
        resolvedAt: null,
      };
      newState.events.push(legislativeElectionEvent);
      allNewEvents.push(legislativeElectionEvent);
    }
  }

  // Chequeo de asesinato (requiere rng por su naturaleza probabilistica)
  if (!gameOver) {
    gameOver = canBeAssassinated(newState, rng);
  }

  // ── Construir y devolver resultado ─────────────────────────────────────
  return {
    newState,
    monthSnapshot,
    notifications: allNotifications,
    newEvents: allNewEvents,
    mediaCoverages: allMediaCoverages,
    mediaPolls: allMediaPolls,
    gameOver,
    autoProposedLaws,
  };
}
