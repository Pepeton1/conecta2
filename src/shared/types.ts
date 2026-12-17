export type QuestionCategory =
  | 'Rompehielos/Divertidas'
  | 'Nostálgicas'
  | 'Profundas/Románticas'
  | 'Hipotéticas/Imaginativas'
  | 'Intimas/Picantes';

export type GamePresetId = 'amigos' | 'parejas' | 'picante' | 'personalizado';

export type FailPenaltyMode = 'none' | 'minus_one' | 'minus_difficulty';

export type GamePhase =
  | 'LOBBY'
  | 'STARTING_COUNTDOWN'
  | 'PRE_ANSWERING'
  | 'GUESSER_READY'
  | 'GUESSER_ANSWERING'
  | 'REVEAL_STAGE'
  | 'VOTING'
  | 'TURN_RESULT'
  | 'GAME_OVER';

export interface QuestionItem {
  id: number;
  texto: string;
  categoria: QuestionCategory;
  dificultad: 1 | 2 | 3;
  razon: string;
}

export interface RoomConfig {
  roomName: string;
  hasPassword: boolean;
  numTeams: number; // 1 to 8
  rounds: number; // 1 to 6 (each round = every player reveals & guesses once)
  revealerSeconds: number; // 0 (no timer) or 10 to 120
  guesserSeconds: number; // 0 (no timer) or 10 to 120
  swapsPerPlayer: number; // 0 to 5
  failPenalty: FailPenaltyMode;
  preset: GamePresetId;
  categories: QuestionCategory[];
  difficulties: Array<1 | 2 | 3>;
  finalClimaxDouble: boolean;
  enableMesaBets: boolean;
  enableDoubleDown: boolean;
  enableHints: boolean;
  autoStartWhenFull: boolean;
}

export interface PlayerPublic {
  id: string;
  name: string;
  teamId: string | null;
  slotIndex: 0 | 1 | null;
  connected: boolean;
  swapsRemaining: number;
  hintsRemaining: number;
  personalHits: number;
  mesaPoints: number;
  fastestGuessMs: number | null;
}

export interface TeamPublic {
  id: string;
  index: number;
  name: string;
  color: string;
  emblem: string;
  score: number;
  streak: number;
  maxStreak: number;
  hits: number;
  misses: number;
  doubleDownAvailable: boolean;
  slots: [string | null, string | null]; // Player IDs
}

export interface PreAnswerProgressItem {
  playerId: string;
  name: string;
  teamId: string;
  answeredCount: number;
  totalRounds: number;
  done: boolean;
}

export interface PreAnsweringPublic {
  totalRounds: number;
  progress: PreAnswerProgressItem[];
  // Only populated for a specific player viewer who still has rounds left
  myCurrentRound: number | null;
  myQuestion: {
    id: number;
    texto: string;
    categoria: QuestionCategory;
    dificultad: 1 | 2 | 3;
  } | null;
  myDone: boolean;
  myPhaseEndsAt: number | null;
  myPausedRemainingMs: number | null;
}

export interface ActiveTurnPublic {
  turnNumber: number;
  totalTurns: number;
  roundNumber: number;
  totalRounds: number;
  isFinalClimax: boolean;
  teamId: string;
  revealerId: string;
  guesserId: string;
  question: {
    id: number;
    texto: string;
    categoria: QuestionCategory;
    dificultad: 1 | 2 | 3;
  };
  guesserReady: boolean;
  guesserSubmitted: boolean;
  guesserTyping: boolean;
  doubleDownActive: boolean;
  hintRequested: boolean;
  hintText: string | null;
  revealedRevealerAnswer: string | null;
  revealedGuesserAnswer: string | null;
  revealSubStage: 'guesser_only' | 'both' | null;
  votes: Record<string, 'correct' | 'incorrect'>;
  mesaBets: Record<string, 'correct' | 'incorrect'>;
  phaseEndsAt: number | null; // epoch ms (null if timer=0 or paused)
  pausedRemainingMs: number | null;
  outcome: {
    verdict: 'correct' | 'incorrect' | 'timeout';
    pointsDelta: number;
    reason: string;
    mesaWinners: string[];
  } | null;
}

export interface NightAward {
  id: string;
  title: string;
  winnerName: string;
  detail: string;
}

export interface RoomStatePublic {
  code: string;
  phase: GamePhase;
  config: RoomConfig;
  hostConnected: boolean;
  qrBypassToken?: string; // Only exposed to Host for QR generation
  pausedForPlayers: string[];
  teams: TeamPublic[];
  players: PlayerPublic[];
  preAnswering: PreAnsweringPublic | null;
  activeTurn: ActiveTurnPublic | null;
  countdownEndsAt: number | null;
  awards: NightAward[];
  availableQuestionsCount: number;
}

export interface ClientJoinAck {
  ok: boolean;
  error?: string;
  playerId?: string;
  sessionToken?: string;
  roomCode?: string;
}

export interface HostCreateAck {
  ok: boolean;
  error?: string;
  roomCode?: string;
  hostToken?: string;
}

export interface ActionAck {
  ok: boolean;
  error?: string;
}

export const TEAM_PALETTE = [
  { name: 'Coral', color: '#F25C54', emblem: '❤️' },
  { name: 'Dorado', color: '#F59E0B', emblem: '✨' },
  { name: 'Esmeralda', color: '#10B981', emblem: '🌿' },
  { name: 'Cielo', color: '#0EA5E9', emblem: '🌊' },
  { name: 'Violeta', color: '#8B5CF6', emblem: '🔮' },
  { name: 'Rosa', color: '#EC4899', emblem: '🌸' },
  { name: 'Mandarina', color: '#F97316', emblem: '🦊' },
  { name: 'Menta', color: '#14B8A6', emblem: '🍀' },
] as const;

export const PRESET_DEFINITIONS: Record<
  GamePresetId,
  { label: string; subtitle: string; categories: QuestionCategory[] }
> = {
  amigos: {
    label: 'Amigos y Fiesta',
    subtitle: 'Humor, ocurrencias e hipótesis locas',
    categories: ['Rompehielos/Divertidas', 'Hipotéticas/Imaginativas'],
  },
  parejas: {
    label: 'Parejas',
    subtitle: 'Recuerdos, complicidad y preguntas profundas',
    categories: ['Rompehielos/Divertidas', 'Nostálgicas', 'Profundas/Románticas'],
  },
  picante: {
    label: 'Sin Filtro +18',
    subtitle: 'Todas las categorías incluyendo Íntimas/Picantes',
    categories: [
      'Rompehielos/Divertidas',
      'Nostálgicas',
      'Profundas/Románticas',
      'Hipotéticas/Imaginativas',
      'Intimas/Picantes',
    ],
  },
  personalizado: {
    label: 'Personalizado',
    subtitle: 'Elige manualmente categorías y niveles',
    categories: [
      'Rompehielos/Divertidas',
      'Nostálgicas',
      'Profundas/Románticas',
      'Hipotéticas/Imaginativas',
    ],
  },
};
