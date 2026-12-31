import { create } from "zustand";
import type { GameState, TurnInput, TurnOutput, TurnNotification, GameOverResult, MonthSnapshotData } from "@/lib/engine/types";
import type { EconomyProjectType } from "@/lib/engine/economy-projects";
import { advanceMonth as advanceMonthAction } from "@/app/actions/turn";
import { resolvePendingDecision as resolvePendingDecisionAction } from "@/app/actions/decisions";
import { getGameState } from "@/app/actions/game";

/**
 * Velocidad de avance automático (F6.2, SPEC §2) — "off" desactiva por
 * completo. El intervalo real por velocidad vive en `AUTO_ADVANCE_DELAY_MS`
 * (`game-shell.tsx`, junto al efecto que lo consume) para no acoplar el
 * store a un detalle de UI.
 */
export type AutoAdvanceSpeed = "off" | "slow" | "normal" | "fast";

export interface GameStore {
  // ─── Estado ────────────────────────────────────────────────────────────────
  gameId: string | null;
  gameState: GameState | null;
  notifications: TurnNotification[];
  isLoading: boolean;
  lastTurnResult: TurnOutput | null;
  pendingInput: TurnInput;
  snapshots: MonthSnapshotData[];
  gameOver: GameOverResult | null;
  autoAdvanceSpeed: AutoAdvanceSpeed;

  // ─── Acciones ──────────────────────────────────────────────────────────────
  setGameState: (state: GameState) => void;
  setGameId: (id: string) => void;
  setSnapshots: (snapshots: MonthSnapshotData[]) => void;
  advanceMonth: () => Promise<void>;
  resolveDecision: (decisionId: string, optionKey: string) => Promise<void>;
  updateBudget: (ministryKey: string, percent: number) => void;
  updateSubDecision: (ministryKey: string, key: string, value: number | boolean) => void;
  proposeLaw: (lawKey: string) => void;
  removeProposedLaw: (lawKey: string) => void;
  createOrganism: (
    type: string,
    name: string,
    monthlyBudget: number,
    headOfficialId?: string,
    options?: { staff?: number; autonomyLevel?: number },
  ) => void;
  clearNotifications: () => void;
  resetPendingInput: () => void;
  setMediaAction: (mediaId: string, action: "censor" | "close" | "boost" | "restore" | "buyAffinity" | "none") => void;
  appointMinister: (ministryKey: string, officialId: string) => void;
  hireCandidate: (officialId: string) => void;
  assignOrganismHead: (organismId: string, officialId: string) => void;
  dissolveOrganism: (organismId: string) => void;
  /** Respuesta a una crisis de deuda abierta (se envía al avanzar el mes); null la retira */
  setDebtCrisisResponse: (response: "AUSTERITY" | "DEFAULT" | null) => void;
  startLongRunningDecision: (type: "HOSPITAL_CONSTRUCTION" | "MEDICAL_RESEARCH" | EconomyProjectType | "FREE_TRADE_AGREEMENT", parameters?: Record<string, unknown>) => void;
  cancelLongRunningDecision: (lrdId: string) => void;
  startProgram: (type: string, parameters?: Record<string, unknown>) => void;
  cancelProgram: (programId: string) => void;
  updateTradeFlowTarget: (tradeFlowId: string, targetVolume: number) => void;
  proposeTreaty: (countryId: string, type: string) => void;
  setAutoAdvanceSpeed: (speed: AutoAdvanceSpeed) => void;
}

export const useGameStore = create<GameStore>((set, get) => ({
  gameId: null,
  gameState: null,
  notifications: [],
  isLoading: false,
  lastTurnResult: null,
  pendingInput: {},
  snapshots: [],
  gameOver: null,
  autoAdvanceSpeed: "off",

  setGameState: (state: GameState) => {
    set({ gameState: state });
  },

  setGameId: (id: string) => {
    set({ gameId: id });
  },

  setSnapshots: (snapshots: MonthSnapshotData[]) => {
    set({ snapshots });
  },

  advanceMonth: async () => {
    const { gameId, pendingInput } = get();
    if (!gameId) {
      throw new Error("No se puede avanzar el mes: gameId es nulo");
    }
    set({ isLoading: true });
    try {
      const result = await advanceMonthAction(gameId, pendingInput);
      set({
        gameState: {
          ...result.newState,
          gdp: result.monthSnapshot.gdp,
          povertyRate: result.monthSnapshot.povertyRate,
          unemploymentRate: result.monthSnapshot.unemploymentRate,
          sickRate: result.monthSnapshot.sickRate,
          crimeRate: result.monthSnapshot.crimeRate,
          foodSecurity: result.monthSnapshot.foodSecurity,
          educationLevel: result.monthSnapshot.educationLevel,
          inflation: result.monthSnapshot.inflation,
          lifeExpectancy: result.monthSnapshot.lifeExpectancy,
        },
        lastTurnResult: result,
        notifications: [...get().notifications, ...result.notifications],
        gameOver: result.gameOver ?? null,
        snapshots: [...get().snapshots, result.monthSnapshot],
      });
      get().resetPendingInput();
    } finally {
      set({ isLoading: false });
    }
  },

  resolveDecision: async (decisionId: string, optionKey: string) => {
    const { gameId } = get();
    if (!gameId) {
      throw new Error("No se puede resolver la decision: gameId es nulo");
    }
    set({ isLoading: true });
    try {
      await resolvePendingDecisionAction(gameId, decisionId, optionKey);
      // La resolucion no pasa por processTurn (no avanza el mes) — refresca
      // el estado completo para reflejar treasury/regimeMetrics/pendingDecisions.
      const freshState = await getGameState(gameId);
      if (freshState) set({ gameState: freshState });
    } finally {
      set({ isLoading: false });
    }
  },

  updateBudget: (ministryKey: string, percent: number) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        budgetAdjustments: {
          ...prev.pendingInput.budgetAdjustments,
          [ministryKey]: percent,
        },
      },
    }));
  },

  updateSubDecision: (ministryKey: string, key: string, value: number | boolean) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        subDecisionChanges: {
          ...prev.pendingInput.subDecisionChanges,
          [ministryKey]: {
            ...(prev.pendingInput.subDecisionChanges?.[ministryKey] ?? {}),
            [key]: value,
          },
        },
      },
    }));
  },

  proposeLaw: (lawKey: string) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        proposedLaws: [...(prev.pendingInput.proposedLaws ?? []), lawKey],
      },
    }));
  },

  removeProposedLaw: (lawKey: string) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        proposedLaws: prev.pendingInput.proposedLaws?.filter((l) => l !== lawKey) ?? [],
      },
    }));
  },

  createOrganism: (type, name, monthlyBudget, headOfficialId, options) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        newOrganisms: {
          ...prev.pendingInput.newOrganisms,
          // staff y autonomyLevel los valida y acota el motor (engine/organism-config.ts)
          [type]: { name, monthlyBudget, headOfficialId, staff: options?.staff, autonomyLevel: options?.autonomyLevel },
        },
      },
    }));
  },

  clearNotifications: () => {
    set({ notifications: [] });
  },

  resetPendingInput: () => {
    set({ pendingInput: {} });
  },

  setMediaAction: (mediaId: string, action: "censor" | "close" | "boost" | "restore" | "buyAffinity" | "none") => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        mediaActions: {
          ...prev.pendingInput.mediaActions,
          [mediaId]: action,
        },
      },
    }));
  },

  appointMinister: (ministryKey: string, officialId: string) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        appointments: {
          ...prev.pendingInput.appointments,
          [ministryKey]: officialId,
        },
      },
    }));
  },

  hireCandidate: (officialId: string) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        hireCandidateIds: [
          ...(prev.pendingInput.hireCandidateIds ?? []),
          officialId,
        ],
      },
    }));
  },

  assignOrganismHead: (organismId: string, officialId: string) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        organismHeadChanges: {
          ...prev.pendingInput.organismHeadChanges,
          [organismId]: officialId,
        },
      },
    }));
  },

  dissolveOrganism: (organismId: string) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        dissolveOrganismIds: [
          ...(prev.pendingInput.dissolveOrganismIds ?? []),
          organismId,
        ],
      },
    }));
  },

  setDebtCrisisResponse: (response) => {
    set((prev) => ({
      pendingInput: { ...prev.pendingInput, debtCrisisResponse: response ?? undefined },
    }));
  },

  startLongRunningDecision: (type, parameters) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        newLongRunningDecisions: [
          ...(prev.pendingInput.newLongRunningDecisions ?? []),
          { type, parameters },
        ],
      },
    }));
  },

  cancelLongRunningDecision: (lrdId: string) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        cancelDecisionIds: [
          ...(prev.pendingInput.cancelDecisionIds ?? []),
          lrdId,
        ],
      },
    }));
  },

  startProgram: (type, parameters) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        newPrograms: [
          ...(prev.pendingInput.newPrograms ?? []),
          { type, parameters },
        ],
      },
    }));
  },

  cancelProgram: (programId: string) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        cancelProgramIds: [
          ...(prev.pendingInput.cancelProgramIds ?? []),
          programId,
        ],
      },
    }));
  },

  updateTradeFlowTarget: (tradeFlowId: string, targetVolume: number) => {
    set((prev) => ({
      pendingInput: {
        ...prev.pendingInput,
        tradeFlowDecisions: {
          ...prev.pendingInput.tradeFlowDecisions,
          [tradeFlowId]: { targetVolume },
        },
      },
    }));
  },

  // Contenido nuevo (sept 2026): propone un tratado (ALLIANCE/COMMERCIAL/
  // NON_AGGRESSION) con un país. Se acumula en pendingInput.proposeTreaties
  // y se procesa recien al avanzar el mes (processTreatyProposals,
  // geopolitics.ts) — el dedup es por par (countryId, type), asi un mismo
  // pais puede recibir propuestas de 2 tipos distintos en el mismo turno.
  proposeTreaty: (countryId: string, type: string) => {
    set((prev) => {
      const already = prev.pendingInput.proposeTreaties ?? [];
      if (already.some((p) => p.countryId === countryId && p.type === type)) return prev;
      return {
        pendingInput: {
          ...prev.pendingInput,
          proposeTreaties: [...already, { countryId, type }],
        },
      };
    });
  },

  // F6.2 (sept 2026): velocidad de avance automatico. El temporizador en si
  // vive en GameShell (efecto dependiente de este valor) — el store solo
  // guarda la preferencia, no el intervalo activo, para que un cambio de
  // pantalla no lo pierda.
  setAutoAdvanceSpeed: (speed: AutoAdvanceSpeed) => {
    set({ autoAdvanceSpeed: speed });
  },
}));
