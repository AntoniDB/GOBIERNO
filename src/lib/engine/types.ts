// ─── Tipos planos del motor de cálculo ──────────────────────────────────────
// Estos tipos son independientes de Prisma. El motor recibe y devuelve
// objetos planos, haciéndolo puro, testeable y serializable.

import type { EconomyProjectType } from "./economy-projects";
/**
 * Posición ideológica en 3 ejes (-100..100): económico (izq-der), social
 * (progresista-conservador), autoridad (libertario-autoritario). Usado por
 * Official, Party, Senator, Media y LawCatalog.idealIdeology.
 *
 * NOTA: interfaz reconstruida — se usaba en 6 archivos (candidates.ts,
 * congress.ts, app/actions/{game,turn,congress}.ts) pero faltaba su
 * declaración en este archivo, rompiendo `npm run build` (type error) desde
 * antes de esta sesión. No relacionado con el escalado de costos de F0.1.
 */
export interface Ideology {
  economic: number;
  social: number;
  authority: number;
}

/**
 * Enfermedad individual del catálogo (Salud-3A). `GameState.diseases` la usa
 * desde que existe el campo, pero la interfaz nunca se declaró aquí —
 * `types.ts` no compilaba consigo mismo (`Cannot find name 'DiseaseStateInput'`
 * en la propia declaración de `GameState`), y `programs.ts`/
 * `disease-prevalences-panel.tsx` la importaban sin que existiera. Shape
 * reconstruido contra el mapeo real en `app/actions/game.ts`/`turn.ts`
 * (hidratación desde Prisma) — análisis de auditoría de documentación, sept
 * 2026, no relacionado con ninguna fase en curso.
 */
export interface DiseaseStateInput {
  id: string;
  name: string;
  category: string;
  contagionRate: number;
  mortalityRate: number;
  prevalence: number;
  prevalenceBase: number;
  hasVaccine: boolean;
  preventionSensitivity: number;
  monthlyCostPerPatient: number;
  classAffinity: Record<string, number>;
}

/** Prevalencia actual de una enfermedad (Salud-3A) — distinto del historial `MonthSnapshotData.diseasePrevalences`. Mismo hallazgo/reconstrucción que `DiseaseStateInput`. */
export interface DiseasePrevalenceStateInput {
  id: string;
  diseaseId: string;
  currentPrevalence: number;
}

export interface GameState {
  /** Id de la partida (Game.id). Lo usan los ids que crea el motor para ser únicos entre partidas (ids.ts). */
  gameId?: string;
  countryName: string;
  currentYear: number;
  currentMonth: number;
  treasury: number;
  population: number;
  seed: string;
  gdp: number;
  povertyRate: number;
  unemploymentRate: number;
  sickRate: number;
  crimeRate: number;
  foodSecurity: number;
  educationLevel: number;
  inflation: number;
  lifeExpectancy: number;
  ministries: MinistryState[];
  officials: OfficialState[];
  parties: PartyState[];
  senators: SenatorState[];
  activeLaws: ActiveLawState[];
  judicialCases: JudicialCaseState[];
  organisms: OrganismState[];
  socialClasses: SocialClassState[];
  regimeMetrics: RegimeMetricsState;
  media: MediaState[];
  events: EventState[];
  longRunningDecisions: LongRunningDecisionState[];
  programs: MinistryProgramState[];
  resourceStocks: ResourceStockState[];
  regions: RegionState[];
  diseases: DiseaseStateInput[];
  diseasePrevalences: DiseasePrevalenceStateInput[];
  diseaseMortality: number;
  consecutiveLowApprovalMonths: number;
  healthEfficiencyStreak: number;
  consecutiveSaturationMonths: Record<string, number>;
  sanctionsMultiplier: number;
  tradeGoods: TradeGoodState[];
  tradeFlows: TradeFlowState[];
  tradeBalance: number;
  totalImports: number;
  totalExports: number;
  /** Deuda pública acumulada (Economía, Fase 1). Sin dato = 0. */
  publicDebt?: number;
  /**
   * Choques persistentes de eventos sobre indicadores (engine/shocks.ts): se suman a la fórmula del indicador
   * y se disipan cada mes. Ausente = sin choques.
   */
  indicatorShocks?: Partial<Record<
    "unemploymentRate" | "sickRate" | "crimeRate" | "foodSecurity" | "gdpPct" | "healthEfficiency" | "securityEfficiency",
    number
  >>;
  /** Tipo de cambio real (índice, 100 = inicial; más alto = más depreciado). Ausente = 100. Ver engine/foreign-trade.ts. */
  exchangeRate?: number;
  /** Inversión extranjera acumulada (índice, 100 = inicial). Ausente = 100. Ver engine/foreign-investment.ts. */
  foreignInvestment?: number;
  /** Ciclo económico (engine/business-cycle.ts). Ausente = neutro (expansión con índice 0). */
  businessCycle?: import("./business-cycle").BusinessCycleState | null;
  /** Puntaje de calificación crediticia 0-100 (engine/rating.ts). null/ausente = aún sin calcular (primer turno). */
  creditScore?: number | null;
  /** Crisis de deuda abierta: turnos que lleva sin resolverse (0 = no hay crisis). Ver engine/debt-crisis.ts. */
  debtCrisisMonths?: number;
  /** Turnos que faltan para que pueda abrirse otra crisis de deuda */
  debtCrisisCooldown?: number;
  /** Turnos que los mercados siguen cerrados tras un default (no se emite deuda: se monetiza el déficit) */
  marketsClosedMonths?: number;
  /** Meses desde el último default (null/ausente = nunca) */
  monthsSinceDefault?: number | null;
  /**
   * Base imponible (PIB neto de evasión) del primer mes jugado: la recaudación se mide contra ella.
   * null/ausente = aún sin fijar (se fija al cerrar el primer turno).
   */
  fiscalBaseReference?: number | null;
  pendingDecisions: PendingDecisionState[];
  educationLevels: EducationLevelState[];
  economicSectors: EconomicSectorState[];
  securityCategories: SecurityCategoryState[];
  defenseBranches: DefenseBranchState[];
  justiceCaseloads: JusticeCaseloadState[];
  agricultureSectors: AgricultureSectorState[];
  socialProgramCoverages: SocialProgramCoverageState[];
  infrastructures: InfrastructureState[];
  countries: CountryState[];
  populationSegments: PopulationSegmentState[];
  treaties: TreatyState[];
  laborSegments: LaborSegmentState[];
  scienceFields: ScienceFieldState[];
  /** Catálogo de contaminación (WIP de Medio Ambiente: aún sin siembra ni persistencia; el motor usa `?? []`) */
  pollutionSources?: PollutionSourceState[];
}

/**
 * Catálogo de niveles educativos (F3.1). Reemplaza al `educationLevel`
 * agregado (solo eficiencia×presupuesto) por un desglose real por etapa,
 * igual que Disease reemplazó al sickRate agregado en Salud-3A Capa C.
 */
export interface EducationLevelState {
  id: string;
  level: "PRIMARY" | "SECONDARY" | "TERTIARY";
  enrollmentRate: number;
  dropoutRate: number;
  completionRate: number;
  qualityIndex: number;
}

/**
 * Catálogo del mercado laboral (núcleo común de Trabajo, sept 2026).
 * Reemplaza al `unemploymentRate` agregado (solo capacitación/regulación vía
 * wrapper, ver `calculateUnemploymentWithLabor`) por un desglose real en 2
 * segmentos — excepción de 2 categorías, mismo criterio que
 * `AgricultureSectorState` (F3.6).
 */
export interface LaborSegmentState {
  id: string;
  segment: "FORMAL" | "INFORMAL";
  share: number;
  protectionCoverage: number;
  productivity: number;
}

/**
 * Catálogo de investigación (núcleo común de Ciencia y Tecnología, sept
 * 2026). Reemplaza al productor agregado de `engineers` (solo
 * ministryImpact + vinculacionUniversidades crudos) por un desglose real
 * en 2 campos — excepción de 2 categorías, mismo criterio que
 * `LaborSegmentState`/`AgricultureSectorState`.
 */
export interface ScienceFieldState {
  id: string;
  field: "BASIC" | "APPLIED";
  outputIndex: number;
  commercializationRate: number;
}

/**
 * Catálogo de contaminación (núcleo común de Ambiente, sept 2026). Primer
 * catálogo real del ministerio — antes solo wrappers computados (calidad
 * ambiental, emisiones). 3 categorías, mismo default que
 * `EducationLevelState`/`EconomicSectorState`/`SecurityCategoryState`.
 */
export interface PollutionSourceState {
  id: string;
  source: "AIR" | "WATER" | "SOIL";
  pollutionLevel: number;
}

/**
 * Catálogo de sectores económicos (F3.2). Reemplaza al PIB agregado (solo
 * eficiencia×presupuesto) por un desglose real por sector — cada uno
 * responde distinto a `politicaIndustrial` (INDUSTRIAL con proteccionismo,
 * SERVICES con apertura).
 */
export interface EconomicSectorState {
  id: string;
  sector: "PRIMARY" | "INDUSTRIAL" | "SERVICES";
  productivity: number;
  outputShare: number;
}

export interface SecurityCategoryState {
  id: string;
  category: "VIOLENT" | "PROPERTY" | "DRUG_TRAFFICKING";
  incidenceRate: number;
  clearanceRate: number;
}

export interface DefenseBranchState {
  id: string;
  branch: "ARMY" | "NAVY" | "AIR_FORCE";
  readiness: number;
  loyalty: number;
}

export interface JusticeCaseloadState {
  id: string;
  caseType: "CORRUPTION" | "CRIMINAL" | "CIVIL";
  backlogRate: number;
  convictionRate: number;
}

export interface AgricultureSectorState {
  id: string;
  sector: "SMALLHOLDER" | "AGROINDUSTRY";
  yield: number;
  landShare: number;
}

export interface SocialProgramCoverageState {
  id: string;
  group: "CHILDREN" | "ELDERLY" | "WOMEN";
  coverageRate: number;
  effectivenessRate: number;
}

export type InfrastructureType = "ENERGY" | "WATER" | "ROADS" | "RAIL" | "INTERNET" | "HOUSING";

export interface InfrastructureState {
  id: string;
  type: InfrastructureType;
  coveragePercent: number;
  condition: number;
}

export interface CountryState {
  id: string;
  name: string;
  relationStatus: "ALLY" | "NEUTRAL" | "HOSTILE";
  militaryPower: number;
  economicPower: number;
  isNeighbor: boolean;
}

/**
 * Tratado con un país (contenido nuevo, sept 2026 — resuelve el gap
 * documentado en F5.2: "Country/Treaty sin ministerio dueño... Treaty sigue
 * sin usar"). `type` genérico en el motor (string, no union) — mismo patrón
 * que `ProgramType`/`TradeGoodCategory`: agregar un tipo nuevo no requiere
 * tocar este archivo. Tipos implementados: "ALLIANCE", "COMMERCIAL",
 * "NON_AGGRESSION" (ver `TREATY_TYPE_PROFILES` en geopolitics.ts).
 */
export interface TreatyState {
  id: string;
  countryId: string;
  type: string;
  isActive: boolean;
  signedAt: string;
}

export interface PopulationSegmentState {
  id: string;
  ageGroup: "CHILDREN" | "WORKING_AGE" | "ELDERLY";
  populationPercent: number;
  birthRate: number;
  deathRate: number;
}

/**
 * Decision bloqueante ante una crisis (F2.1, SPEC §7.10): a diferencia de un
 * Event pasivo, el jugador debe elegir una opcion de CRISIS_DECISIONS
 * (balance.ts) antes de que advanceMonth vuelva a aceptar avanzar el mes.
 */
export interface PendingDecisionState {
  id: string;
  decisionKey: string;
  eventType: string;
  context: Record<string, unknown>;
  createdAt: string;
  resolvedAt: string | null;
  chosenOptionKey: string | null;
}

export interface ResourceStockState {
  id: string;
  resourceType: string;
  quantity: number;
}

export interface HealthCoveragePerLevel {
  facilities: number;
  beds: number;
  operationalCost: number;
}

export interface RegionState {
  id: string;
  name: string;
  type: string;
  populationPercent: number;
  povertyRate: number;
  infrastructureLevel: number;
  accessModifier: number;
  povertyModifier: number;
  healthCoverage: {
    primary: HealthCoveragePerLevel;
    secondary: HealthCoveragePerLevel;
    tertiary: HealthCoveragePerLevel;
  };
}

export interface MinistryState {
  id: string;
  key: string;
  budgetPercent: number;
  efficiency: number;
  internalCorruption: number;
  subDecisions: Record<string, number | boolean>;
  ministerOfficialId: string | null;
  producedResources: Record<string, number>;
  consumedResources: Record<string, number>;
  healthBudgetSplit: Record<string, number>;
}

export interface OfficialState {
  id: string;
  name: string;
  role: string;
  specialty: string | null;
  ministryId: string | null;
  partyId: string | null;
  loyalty: number;
  ambition: number;
  wealth: number;
  ideology: Ideology;
  corruption: number;
  skill: number;
  reputation: number;
  status: string;
}

export interface PartyState {
  id: string;
  name: string;
  ideology: Ideology;
  leaderOfficialId: string | null;
  popularity: number;
  seatsLower: number;
  seatsUpper: number;
}

export interface SenatorState {
  id: string;
  partyId: string;
  name: string;
  personalIdeology: Ideology;
  chamber: "LOWER" | "UPPER";
  loyalty: number;
}

export interface ActiveLawState {
  id: string;
  lawKey: string;
  activatedAt: string;
  effectsJson: Record<string, unknown>;
}

/**
 * Entrada del catálogo global de leyes (LawCatalog — sin gameId, compartido
 * entre partidas). `cost` y `effectsJson.monthlyCost` están calibrados contra
 * REFERENCE_POPULATION y se escalan por partida via scaleByPopulation() al
 * hidratar el estado (KNOWN_ISSUES.md #4).
 *
 * NOTA: interfaz reconstruida — ver comentario de `Ideology` más arriba.
 */
export interface LawCatalogEntry {
  key: string;
  name: string;
  description: string;
  effectsJson: Record<string, unknown>;
  idealIdeology: Ideology;
  cost: number;
}

export interface JudicialCaseState {
  id: string;
  defendantOfficialId: string;
  caseType: string;
  currentPhase: string;
  monthsInPhase: number;
  evidenceStrength: number;
  prosecutorId: string | null;
  judgeId: string | null;
  verdict: string | null;
  sentenceMonths: number | null;
}

export interface OrganismState {
  id: string;
  type: string;
  name: string;
  monthlyBudget: number;
  staff: number;
  effectiveness: number;
  autonomyLevel: number;
  headOfficialId: string | null;
}

export interface SocialClassState {
  id: string;
  key: string;
  populationPercent: number;
  averageIncome: number;
  approval: number;
  demands: string[];
  educationLevel: number;
  healthAccess: number;
}

export interface RegimeMetricsState {
  powerConcentration: number;
  pressFreedom: number;
  judicialIndependence: number;
  politicalPluralism: number;
  civilLiberties: number;
  transparency: number;
  militarySubordination: number;
}

export interface MediaState {
  id: string;
  name: string;
  type: string;
  ideologicalAffinity: Ideology;
  reach: number;
  credibility: number;
  governmentAffinity: number;
  status: string;
}

export interface EventState {
  id: string;
  type: string;
  severity: number;
  year: number;
  month: number;
  description: string;
  effectsApplied: Record<string, unknown>;
  resolvedAt: string | null;
}

export interface LongRunningDecisionState {
  id: string;
  type: string;
  name: string;
  monthsRemaining: number;
  totalMonths: number;
  monthlyCost: number;
  parameters: Record<string, unknown>;
  status: "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  startedAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  progressLog: string[];
  effectOnCompletion: Record<string, unknown>;
}

export interface DiseaseStateInput {
  id: string;
  name: string;
  category: string;
  contagionRate: number;
  mortalityRate: number;
  prevalence: number;
  prevalenceBase: number;
  hasVaccine: boolean;
  preventionSensitivity: number;
  monthlyCostPerPatient: number;
  classAffinity: Record<string, number>;
}

export interface DiseasePrevalenceStateInput {
  id: string;
  diseaseId: string;
  currentPrevalence: number;
}

export interface LawCatalogEntry {
  key: string;
  name: string;
  description: string;
  effectsJson: Record<string, unknown>;
  idealIdeology: Ideology;
  cost: number;
}

export interface Ideology {
  economic: number;
  social: number;
  authority: number;
}

/** Configuracion de fin de partida */
export interface GameOverConfig {
  electionIntervalYears: number;
  termLimit: number;
  consecutiveLowApprovalMonths: number;
}

/** Resultado de evaluar condiciones de fin de partida */
export interface GameOverResult {
  /** Motivo del fin de partida (los de game-over.ts, o un texto libre al recargar una partida terminada) */
  reason: "golpe_estado" | "juicio_politico" | "renuncia_forzada" | "perdida_electoral" | "fin_mandato" | "asesinato" | "estado_fallido" | "reeleccion" | (string & {});
  description?: string;
  regimeType?: string;
  approval?: number;
  corruption?: number;
  treasury?: number;
  gdp?: number;
  /** % de votos obtenidos (solo para perdida_electoral y reeleccion) */
  votePercent?: number;
  /** Desglose de votos por clase social (solo elecciones) */
  perClassVotes?: Record<string, number>;
  /** Solo en el resultado reconstruido al recargar una partida ya terminada (actions/turn.ts) */
  finalApproval?: number;
  totalTurns?: number;
}

// ─── Programas operativos de ministerios (Salud-3A Capa D) ──────────────────
// Programas persistentes (no requieren Senado): campañas de vacunación,
// prevención sanitaria, salud mental. El Ministro los activa/desactiva.
// Costo mensual descontado del tesoro.

export interface MinistryProgramState {
  id: string;
  /**
   * ProgramType (enum Prisma) — string generico en el motor para que añadir
   * un tipo nuevo (otro ministerio) no requiera tocar este archivo. La forma
   * de cada tipo se declara en MINISTRY_PROGRAM_PROFILES (programs.ts).
   */
  type: string;
  ministryKey: string;
  /** diseaseId (vacunación), null para los demás tipos */
  parameters: Record<string, unknown>;
  monthlyCost: number;
  status: "ACTIVE" | "COMPLETED" | "CANCELLED";
  startedAt: string;
  deactivatedAt: string | null;
}

// ─── Comercio Exterior (Salud-3B-i) ───────────────────────────────────────────
// Sistema genérico de bienes comerciables y flujos de importación/exportación.

export type TradeGoodCategory =
  | "MEDICAMENTS_GENERIC"
  | "MEDICAMENTS_BRAND"
  | "AGRICULTURAL_STAPLE"
  | "INDUSTRIAL_MANUFACTURED";

export type TradeFlowDirection = "IMPORT" | "EXPORT";

export interface TradeGoodState {
  id: string;
  gameId: string;
  key: string;
  category: TradeGoodCategory;
  name: string;
  description: string | null;
  baseCostPerUnit: number;
  unitDescription: string;
  demandPerCapita: number;
}

export interface TradeFlowState {
  id: string;
  gameId: string;
  tradeGoodId: string;
  direction: TradeFlowDirection;
  monthlyVolume: number;
  targetVolume: number;
  unitCost: number;
  sanctionsMultiplier: number;
  monthlyCost: number;
  isActive: boolean;
}

export interface MonthSnapshotData {
  year: number;
  month: number;
  treasury: number;
  gdp: number;
  population: number;
  approval: number;
  corruption: number;
  povertyRate: number;
  unemploymentRate: number;
  sickRate: number;
  crimeRate: number;
  foodSecurity: number;
  educationLevel: number;
  inflation: number;
  gini: number;
  regimeType: string;
  regimeMetrics: RegimeMetricsState;
  lifeExpectancy: number;
  activeLrdCount: number;
  lrdMonthlyCost: number;
  lrdCompletedThisMonth: number;
  lrdCancelledThisMonth: number;
  activeProgramsCount: number;
  programMonthlyCost: number;
  /** Historico de prevalencias por enfermedad (Salud-3A): [{diseaseId, name, category, prevalence}] */
  diseasePrevalences?: Array<{ diseaseId: string; name: string; category: string; prevalence: number }>;
  tradeBalance: number;
  totalImports: number;
  totalExports: number;
  /** Deuda pública al cierre del mes. */
  publicDebt?: number;
  /** Puntaje de calificación crediticia (0-100) al cierre del mes. */
  creditScore?: number;
  /** Tipo de cambio real al cierre del mes (índice, 100 = inicial). */
  exchangeRate?: number;
}

export interface TurnNotification {
  type: "event" | "warning" | "info" | "law" | "case" | "crisis";
  title: string;
  description: string;
  severity?: number;
}

export interface MediaCoverageData {
  id: string;
  mediaId: string;
  headline: string;
  sentiment: number;
  impactOnApproval: Record<string, number>;
}

export interface MediaPollData {
  mediaId: string;
  mediaName: string;
  approvalPoll: number;
  corruptionPoll: number;
  credibility: number;
  governmentAffinity: number;
}

// ─── Turn Input / Output ─────────────────────────────────────────────────────

/** Entrada del jugador al avanzar el mes */
export interface TurnInput {
  /** Ajustes de presupuesto por ministerio key → nuevo % */
  budgetAdjustments?: Record<string, number>;
  /** Respuesta a una crisis de deuda abierta: recorte de austeridad o default (se ignora si no hay crisis) */
  debtCrisisResponse?: "AUSTERITY" | "DEFAULT";
  /** Sub-decisiones modificadas por ministerio key → { key: value } */
  subDecisionChanges?: Record<string, Record<string, number | boolean>>;
  /** Leyes propuestas este mes (keys del catálogo) */
  proposedLaws?: string[];
  /** Nombramientos: role → officialId */
  appointments?: Record<string, string>;
  /** Organismos creados: type → { name, budget, headOfficialId } */
  newOrganisms?: Record<string, { name: string; monthlyBudget: number; headOfficialId?: string; staff?: number; autonomyLevel?: number }>;
  /** Acciones sobre medios: mediaId → acción */
  mediaActions?: Record<string, "censor" | "close" | "boost" | "restore" | "buyAffinity" | "none">;
  /** ¿El jugador ordenó investigar a alguien? officialId[] */
  investigations?: string[];
  /** IDs de partidos a los que el jugador ofrece beneficios a cambio de votos */
  voteBuyingPartyIds?: string[];
  /** IDs de candidatos a contratar (status CANDIDATE → ACTIVE) */
  hireCandidateIds?: string[];
  /** Cambios de titular de organismos existentes: organismId → officialId */
  organismHeadChanges?: Record<string, string>;
  /** IDs de organismos a disolver este mes */
  dissolveOrganismIds?: string[];
  /** IDs de LRD a cancelar este mes */
  cancelDecisionIds?: string[];
  /**
   * Nuevas LRD a iniciar este mes. Solo tipo y parámetros: el motor fija nombre,
   * duración y costo (el cliente no es de fiar) y rechaza lo inválido.
   * HOSPITAL_CONSTRUCTION: { regionId, level }. MEDICAL_RESEARCH: { diseaseIds } (1-2).
   * FREE_TRADE_AGREEMENT: { partnerId } (socio del catálogo). Proyectos de Economía (INDUSTRIAL_PARK, LOGISTICS_PORT, STABILIZATION_FUND, TAX_REFORM, INDUSTRIAL_FISHING): sin parámetros.
   */
  newLongRunningDecisions?: Array<{
    type: "HOSPITAL_CONSTRUCTION" | "MEDICAL_RESEARCH" | EconomyProjectType | "FREE_TRADE_AGREEMENT";
    parameters?: Record<string, unknown>;
  }>;
  /**
   * Nuevos programas operativos (Salud-3A). El costo lo fija el motor.
   * VACCINATION_CAMPAIGN: { diseaseId } de una enfermedad con vacuna.
   */
  newPrograms?: Array<{
    type: string;
    parameters?: Record<string, unknown>;
  }>;
  cancelProgramIds?: string[];
  /** Decisiones de comercio exterior: tradeFlowId → targetVolume */
  tradeFlowDecisions?: Record<string, { targetVolume: number }>;
  /**
   * Propuestas de tratado (contenido nuevo, sept 2026): pares (countryId,
   * type) que el jugador quiere proponer este turno. Solo prospera si la
   * relación del país es elegible para ese tipo y no hay ya un tratado
   * ACTIVE del mismo tipo con ese país (ver
   * geopolitics.ts:processTreatyProposals/isEligibleForTreaty).
   */
  proposeTreaties?: { countryId: string; type: string }[];
}

export interface TurnOutput {
  newState: GameState;
  monthSnapshot: MonthSnapshotData;
  notifications: TurnNotification[];
  gameOver: GameOverResult | null;
  newEvents: EventState[];
  mediaCoverages: MediaCoverageData[];
  mediaPolls: MediaPollData[];
  autoProposedLaws: string[];
}

