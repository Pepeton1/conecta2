import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  PRESET_DEFINITIONS,
  TEAM_PALETTE,
  type ActiveTurnPublic,
  type FailPenaltyMode,
  type GamePhase,
  type GamePresetId,
  type NightAward,
  type PlayerPublic,
  type PreAnswerProgressItem,
  type PreAnsweringPublic,
  type QuestionCategory,
  type QuestionItem,
  type RoomConfig,
  type RoomStatePublic,
  type TeamPublic,
} from '../src/shared/types.ts';

interface InternalPlayer extends PlayerPublic {
  sessionToken: string;
  socketId: string | null;
}

interface PreAnswerEntry {
  roundNumber: number;
  question: QuestionItem;
  answer: string | null;
}

interface PreTimerState {
  endsAt: number | null;
  pausedRemainingMs: number | null;
  draft: string;
}

interface InternalTurn {
  turnNumber: number;
  totalTurns: number;
  roundNumber: number;
  totalRounds: number;
  isFinalClimax: boolean;
  teamId: string;
  revealerId: string;
  guesserId: string;
  question: QuestionItem;
  revealerAnswer: string | null;
  guesserReady: boolean;
  guesserAnswer: string | null;
  guesserDraft: string;
  guesserTyping: boolean;
  guesserStartedAt: number | null;
  doubleDownActive: boolean;
  hintRequested: boolean;
  hintText: string | null;
  revealSubStage: 'guesser_only' | 'both' | null;
  votes: Record<string, 'correct' | 'incorrect'>;
  mesaBets: Record<string, 'correct' | 'incorrect'>;
  phaseEndsAt: number | null;
  pausedRemainingMs: number | null;
  outcome: {
    verdict: 'correct' | 'incorrect' | 'timeout';
    pointsDelta: number;
    reason: string;
    mesaWinners: string[];
  } | null;
}

interface InternalRoom {
  code: string;
  hostToken: string;
  qrBypassToken: string;
  hostSocketId: string | null;
  passwordSalt: string | null;
  passwordHash: string | null;
  phase: GamePhase;
  config: RoomConfig;
  teams: TeamPublic[];
  players: Map<string, InternalPlayer>;
  usedQuestionIds: Set<number>;
  preAnswers: Record<string, PreAnswerEntry[]>;
  preTimers: Record<string, PreTimerState>;
  activeTurn: InternalTurn | null;
  turnOrder: Array<{
    roundNumber: number;
    teamIndex: number;
    revealerSlot: 0 | 1;
    guesserSlot: 0 | 1;
  }>;
  currentTurnCursor: number;
  countdownEndsAt: number | null;
  pausedForPlayers: string[];
  pauseBypassedIds: Set<string>;
  awards: NightAward[];
  timerHandle: ReturnType<typeof setTimeout> | null;
  lastActivityAt: number;
}

interface SerializedRoom {
  code: string;
  hostToken: string;
  qrBypassToken: string;
  passwordSalt: string | null;
  passwordHash: string | null;
  phase: GamePhase;
  config: RoomConfig;
  teams: TeamPublic[];
  players: InternalPlayer[];
  usedQuestionIds: number[];
  preAnswers: Record<string, PreAnswerEntry[]>;
  preTimers: Record<string, PreTimerState>;
  activeTurn: InternalTurn | null;
  turnOrder: InternalRoom['turnOrder'];
  currentTurnCursor: number;
  countdownEndsAt: number | null;
  pausedForPlayers: string[];
  awards: NightAward[];
  lastActivityAt: number;
}

export interface CreateRoomInput {
  roomName?: string;
  password?: string;
  numTeams?: number;
  rounds?: number;
  revealerSeconds?: number;
  guesserSeconds?: number;
  swapsPerPlayer?: number;
  failPenalty?: FailPenaltyMode;
  preset?: GamePresetId;
  categories?: QuestionCategory[];
  difficulties?: Array<1 | 2 | 3>;
  finalClimaxDouble?: boolean;
  enableMesaBets?: boolean;
  enableDoubleDown?: boolean;
  enableHints?: boolean;
  autoStartWhenFull?: boolean;
}

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000;
const SNAPSHOT_FILE = path.join(os.tmpdir(), 'conectados-rooms-snapshot.json');

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function verifyPassword(
  candidate: string,
  salt: string | null,
  expectedHash: string | null
): boolean {
  if (!expectedHash || !salt) return true;
  const candidateHash = crypto.scryptSync(candidate, salt, 32);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (candidateHash.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(candidateHash, expectedBuf);
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number.parseInt(String(val ?? ''), 10);
  if (Number.isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampSeconds(val: unknown, fallback: number): number {
  if (val === undefined || val === null || val === '') return fallback;
  const n = typeof val === 'number' ? val : Number.parseInt(String(val), 10);
  if (Number.isNaN(n)) return fallback;
  if (n <= 0) return 0; // 0 = sin tiempo / ilimitado
  return Math.max(5, Math.min(120, Math.round(n)));
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

const ACTIVE_TURN_PHASES = new Set<GamePhase>([
  'GUESSER_READY',
  'GUESSER_ANSWERING',
  'REVEAL_STAGE',
  'VOTING',
  'TURN_RESULT',
]);

export class GameEngine {
  private rooms = new Map<string, InternalRoom>();
  private preTimerHandles = new Map<string, ReturnType<typeof setTimeout>>();
  private questions: QuestionItem[];
  private onBroadcastRoom: (roomCode: string) => void;
  private cleanupInterval: ReturnType<typeof setInterval>;
  private saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    questions: QuestionItem[],
    onBroadcastRoom: (roomCode: string) => void
  ) {
    this.questions = questions;
    this.onBroadcastRoom = onBroadcastRoom;
    this.loadSnapshot();
    this.cleanupInterval = setInterval(() => this.pruneIdleRooms(), 5 * 60 * 1000);
  }

  public dispose(): void {
    clearInterval(this.cleanupInterval);
    if (this.saveDebounceTimer) clearTimeout(this.saveDebounceTimer);
    this.saveSnapshotSync();
    for (const room of this.rooms.values()) {
      if (room.timerHandle) clearTimeout(room.timerHandle);
    }
    for (const handle of this.preTimerHandles.values()) {
      clearTimeout(handle);
    }
    this.preTimerHandles.clear();
  }

  private scheduleSnapshotSave(): void {
    if (this.saveDebounceTimer) return;
    this.saveDebounceTimer = setTimeout(() => {
      this.saveDebounceTimer = null;
      this.saveSnapshotSync();
    }, 600);
  }

  public saveSnapshotSync(): void {
    try {
      const payload: SerializedRoom[] = [];
      for (const r of this.rooms.values()) {
        payload.push({
          code: r.code,
          hostToken: r.hostToken,
          qrBypassToken: r.qrBypassToken,
          passwordSalt: r.passwordSalt,
          passwordHash: r.passwordHash,
          phase: r.phase,
          config: r.config,
          teams: r.teams,
          players: Array.from(r.players.values()).map((p) => ({
            ...p,
            socketId: null,
            connected: false,
          })),
          usedQuestionIds: Array.from(r.usedQuestionIds),
          preAnswers: r.preAnswers,
          preTimers: r.preTimers,
          activeTurn: r.activeTurn,
          turnOrder: r.turnOrder,
          currentTurnCursor: r.currentTurnCursor,
          countdownEndsAt: r.countdownEndsAt,
          pausedForPlayers: r.pausedForPlayers,
          awards: r.awards,
          lastActivityAt: r.lastActivityAt,
        });
      }
      const tmp = `${SNAPSHOT_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmp, SNAPSHOT_FILE);
    } catch {
      // Non-fatal
    }
  }

  private loadSnapshot(): void {
    try {
      if (!fs.existsSync(SNAPSHOT_FILE)) return;
      const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
      const list = JSON.parse(raw) as SerializedRoom[];
      if (!Array.isArray(list)) return;
      const now = Date.now();

      for (const item of list) {
        if (now - item.lastActivityAt > ROOM_IDLE_TTL_MS) continue;
        const playersMap = new Map<string, InternalPlayer>();
        for (const p of item.players) {
          playersMap.set(p.id, { ...p, socketId: null, connected: false });
        }

        const preTimers = item.preTimers ?? {};
        if (item.phase === 'PRE_ANSWERING') {
          for (const [pid, timer] of Object.entries(preTimers)) {
            if (timer.endsAt && timer.pausedRemainingMs === null) {
              timer.pausedRemainingMs = Math.max(2000, timer.endsAt - now);
            }
            timer.endsAt = null;
            if (!item.preAnswers?.[pid]) delete preTimers[pid];
          }
        }

        const activeTurn = item.activeTurn;
        let pausedNames = item.pausedForPlayers ?? [];
        if (activeTurn && ACTIVE_TURN_PHASES.has(item.phase)) {
          if (activeTurn.phaseEndsAt && activeTurn.pausedRemainingMs === null) {
            activeTurn.pausedRemainingMs = Math.max(2000, activeTurn.phaseEndsAt - now);
          }
          activeTurn.phaseEndsAt = null;
          const seatedNames = Array.from(playersMap.values())
            .filter((p) => p.teamId)
            .map((p) => p.name);
          if (seatedNames.length > 0) pausedNames = seatedNames;
        }

        const room: InternalRoom = {
          code: item.code,
          hostToken: item.hostToken,
          qrBypassToken:
            item.qrBypassToken ?? crypto.randomBytes(10).toString('hex'),
          hostSocketId: null,
          passwordSalt: item.passwordSalt,
          passwordHash: item.passwordHash,
          phase:
            item.phase === 'STARTING_COUNTDOWN' ? 'LOBBY' : item.phase,
          config: item.config,
          teams: item.teams,
          players: playersMap,
          usedQuestionIds: new Set(item.usedQuestionIds ?? []),
          preAnswers: item.preAnswers ?? {},
          preTimers,
          activeTurn,
          turnOrder: item.turnOrder ?? [],
          currentTurnCursor: item.currentTurnCursor ?? 0,
          countdownEndsAt: null,
          pausedForPlayers: pausedNames,
          pauseBypassedIds: new Set(),
          awards: item.awards ?? [],
          timerHandle: null,
          lastActivityAt: item.lastActivityAt,
        };
        this.rooms.set(room.code, room);
      }
      if (this.rooms.size > 0) {
        console.log(
          `[Conectados] Restauradas ${this.rooms.size} sala(s) desde caché local.`
        );
      }
    } catch {
      // Ignore corrupted snapshot
    }
  }

  private pruneIdleRooms(): void {
    const now = Date.now();
    let changed = false;
    for (const [code, room] of this.rooms.entries()) {
      if (now - room.lastActivityAt > ROOM_IDLE_TTL_MS) {
        this.clearTimer(room);
        this.clearAllPreTimers(room);
        this.rooms.delete(code);
        changed = true;
      }
    }
    if (changed) this.scheduleSnapshotSave();
  }

  private emitState(room: InternalRoom): void {
    this.scheduleSnapshotSave();
    this.onBroadcastRoom(room.code);
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 40; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_CHARS[crypto.randomInt(0, ROOM_CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(2).toString('hex').toUpperCase();
  }

  private buildTeams(numTeams: number, existing?: TeamPublic[]): TeamPublic[] {
    const list: TeamPublic[] = [];
    for (let i = 0; i < numTeams; i++) {
      const palette = TEAM_PALETTE[i % TEAM_PALETTE.length];
      const prev = existing?.[i];
      list.push({
        id: prev?.id ?? `team-${i + 1}`,
        index: i,
        name: prev?.name ?? `Pareja ${i + 1}`,
        color: prev?.color ?? palette.color,
        emblem: prev?.emblem ?? palette.emblem,
        score: 0,
        streak: 0,
        maxStreak: 0,
        hits: 0,
        misses: 0,
        doubleDownAvailable: true,
        slots: prev?.slots ?? [null, null],
      });
    }
    return list;
  }

  private getFilteredPool(room: InternalRoom, excludeIds?: Set<number>): QuestionItem[] {
    const catSet = new Set(room.config.categories);
    const difSet = new Set(room.config.difficulties);
    let pool = this.questions.filter(
      (q) =>
        catSet.has(q.categoria) &&
        difSet.has(q.dificultad) &&
        !room.usedQuestionIds.has(q.id) &&
        !(excludeIds && excludeIds.has(q.id))
    );
    if (pool.length === 0) {
      room.usedQuestionIds.clear();
      pool = this.questions.filter(
        (q) =>
          catSet.has(q.categoria) &&
          difSet.has(q.dificultad) &&
          !(excludeIds && excludeIds.has(q.id))
      );
    }
    if (pool.length === 0) {
      pool = this.questions.filter((q) => !(excludeIds && excludeIds.has(q.id)));
    }
    if (pool.length === 0) {
      pool = this.questions;
    }
    return pool;
  }

  private pickQuestion(
    room: InternalRoom,
    preferHighDifficulty = false,
    excludeIds?: Set<number>
  ): QuestionItem {
    let pool = this.getFilteredPool(room, excludeIds);
    if (preferHighDifficulty) {
      const hard = pool.filter((q) => q.dificultad >= 2);
      if (hard.length > 0) pool = hard;
    }
    const chosen = pool[crypto.randomInt(0, pool.length)];
    room.usedQuestionIds.add(chosen.id);
    return chosen;
  }

  private clearTimer(room: InternalRoom): void {
    if (room.timerHandle) {
      clearTimeout(room.timerHandle);
      room.timerHandle = null;
    }
  }

  private clearPlayerPreTimer(roomCode: string, playerId: string): void {
    const key = `${roomCode}:${playerId}`;
    const handle = this.preTimerHandles.get(key);
    if (handle) {
      clearTimeout(handle);
      this.preTimerHandles.delete(key);
    }
  }

  private clearAllPreTimers(room: InternalRoom): void {
    for (const pid of room.players.keys()) {
      this.clearPlayerPreTimer(room.code, pid);
    }
  }

  public createRoom(
    hostSocketId: string,
    rawInput: CreateRoomInput
  ): { room: InternalRoom; hostToken: string } {
    const code = this.generateRoomCode();
    const hostToken = crypto.randomBytes(16).toString('hex');
    const qrBypassToken = crypto.randomBytes(10).toString('hex');
    const password = sanitizeText(rawInput.password, 24);
    const passwordSalt = password ? crypto.randomBytes(8).toString('hex') : null;
    const passwordHash =
      password && passwordSalt ? hashPassword(password, passwordSalt) : null;

    const preset: GamePresetId =
      rawInput.preset && rawInput.preset in PRESET_DEFINITIONS
        ? rawInput.preset
        : 'parejas';

    const categories: QuestionCategory[] =
      Array.isArray(rawInput.categories) && rawInput.categories.length > 0
        ? rawInput.categories
        : [...PRESET_DEFINITIONS[preset].categories];

    const difficulties: Array<1 | 2 | 3> =
      Array.isArray(rawInput.difficulties) && rawInput.difficulties.length > 0
        ? rawInput.difficulties.filter((d): d is 1 | 2 | 3 => d === 1 || d === 2 || d === 3)
        : [1, 2, 3];

    const numTeams = clampInt(rawInput.numTeams, 1, 8, 2);
    const failPenalty: FailPenaltyMode =
      rawInput.failPenalty === 'none' ||
      rawInput.failPenalty === 'minus_one' ||
      rawInput.failPenalty === 'minus_difficulty'
        ? rawInput.failPenalty
        : 'minus_one';

    const config: RoomConfig = {
      roomName: sanitizeText(rawInput.roomName, 32) || `Sala ${code}`,
      hasPassword: Boolean(passwordHash),
      numTeams,
      rounds: clampInt(rawInput.rounds, 1, 6, 2),
      revealerSeconds: clampSeconds(rawInput.revealerSeconds, 45),
      guesserSeconds: clampSeconds(rawInput.guesserSeconds, 30),
      swapsPerPlayer: clampInt(rawInput.swapsPerPlayer, 0, 5, 3),
      failPenalty,
      preset,
      categories,
      difficulties: difficulties.length > 0 ? difficulties : [1, 2, 3],
      finalClimaxDouble: rawInput.finalClimaxDouble ?? true,
      enableMesaBets: rawInput.enableMesaBets ?? true,
      enableDoubleDown: rawInput.enableDoubleDown ?? true,
      enableHints: rawInput.enableHints ?? true,
      autoStartWhenFull: rawInput.autoStartWhenFull ?? true,
    };

    const room: InternalRoom = {
      code,
      hostToken,
      qrBypassToken,
      hostSocketId,
      passwordSalt,
      passwordHash,
      phase: 'LOBBY',
      config,
      teams: this.buildTeams(numTeams),
      players: new Map(),
      usedQuestionIds: new Set(),
      preAnswers: {},
      preTimers: {},
      activeTurn: null,
      turnOrder: [],
      currentTurnCursor: 0,
      countdownEndsAt: null,
      pausedForPlayers: [],
      pauseBypassedIds: new Set(),
      awards: [],
      timerHandle: null,
      lastActivityAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.scheduleSnapshotSave();
    return { room, hostToken };
  }

  public getRoom(code: string): InternalRoom | undefined {
    return this.rooms.get(code.toUpperCase().trim());
  }

  public reconnectHost(
    code: string,
    hostToken: string,
    socketId: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'La sala ya no existe.' };
    if (room.hostToken !== hostToken) {
      return { ok: false, error: 'Token de anfitrión inválido.' };
    }
    room.hostSocketId = socketId;
    room.lastActivityAt = Date.now();
    this.emitState(room);
    return { ok: true };
  }

  public joinPlayer(
    code: string,
    socketId: string,
    nameRaw: string,
    passwordRaw?: string,
    sessionToken?: string,
    qrToken?: string
  ): {
    ok: boolean;
    error?: string;
    player?: InternalPlayer;
    roomCode?: string;
  } {
    const room = this.getRoom(code);
    if (!room) {
      return { ok: false, error: 'No existe ninguna sala con ese código.' };
    }
    room.lastActivityAt = Date.now();

    if (sessionToken) {
      for (const player of room.players.values()) {
        if (player.sessionToken === sessionToken) {
          player.socketId = socketId;
          player.connected = true;
          room.pauseBypassedIds.delete(player.id);
          this.evaluatePauseState(room);
          this.emitState(room);
          return { ok: true, player, roomCode: room.code };
        }
      }
    }

    if (room.phase !== 'LOBBY' && room.phase !== 'STARTING_COUNTDOWN') {
      return {
        ok: false,
        error: 'La partida ya comenzó. Solo pueden reconectarse jugadores existentes.',
      };
    }

    const validQrBypass =
      typeof qrToken === 'string' &&
      qrToken.length > 0 &&
      qrToken === room.qrBypassToken;

    if (room.config.hasPassword && !validQrBypass) {
      const provided = sanitizeText(passwordRaw, 24);
      if (!verifyPassword(provided, room.passwordSalt, room.passwordHash)) {
        return { ok: false, error: 'Contraseña de sala incorrecta.' };
      }
    }

    const name = sanitizeText(nameRaw, 20);
    if (!name) {
      return { ok: false, error: 'Ingresa tu nombre para unirte.' };
    }

    for (const p of room.players.values()) {
      if (p.name.toLowerCase() === name.toLowerCase() && p.connected) {
        return { ok: false, error: 'Ya hay un jugador conectado con ese nombre.' };
      }
    }

    const id = `p-${crypto.randomBytes(6).toString('hex')}`;
    const newToken = crypto.randomBytes(16).toString('hex');
    const player: InternalPlayer = {
      id,
      name,
      teamId: null,
      slotIndex: null,
      connected: true,
      swapsRemaining: room.config.swapsPerPlayer,
      hintsRemaining: room.config.enableHints ? 1 : 0,
      personalHits: 0,
      mesaPoints: 0,
      fastestGuessMs: null,
      sessionToken: newToken,
      socketId,
    };

    room.players.set(id, player);
    this.emitState(room);
    return { ok: true, player, roomCode: room.code };
  }

  public handleDisconnect(socketId: string): void {
    for (const room of this.rooms.values()) {
      let changed = false;
      if (room.hostSocketId === socketId) {
        room.hostSocketId = null;
        changed = true;
      }
      for (const player of room.players.values()) {
        if (player.socketId === socketId) {
          player.socketId = null;
          player.connected = false;
          changed = true;
        }
      }
      if (changed) {
        this.evaluatePauseState(room);
        this.emitState(room);
      }
    }
  }

  public leavePlayer(code: string, playerId: string): { ok: boolean } {
    const room = this.getRoom(code);
    if (!room) return { ok: true };
    const player = room.players.get(playerId);
    if (!player) return { ok: true };

    if (
      room.phase === 'LOBBY' ||
      room.phase === 'STARTING_COUNTDOWN' ||
      room.phase === 'GAME_OVER'
    ) {
      if (player.teamId && player.slotIndex !== null) {
        const team = room.teams.find((t) => t.id === player.teamId);
        if (team && team.slots[player.slotIndex] === playerId) {
          team.slots[player.slotIndex] = null;
        }
      }
      room.players.delete(playerId);
      if (room.phase === 'STARTING_COUNTDOWN') {
        this.clearTimer(room);
        room.phase = 'LOBBY';
        room.countdownEndsAt = null;
      }
      this.emitState(room);
      return { ok: true };
    }

    player.socketId = null;
    player.connected = false;
    this.evaluatePauseState(room);
    this.emitState(room);
    return { ok: true };
  }

  private evaluatePauseState(room: InternalRoom): void {
    if (room.phase === 'PRE_ANSWERING') {
      const missingUnfinished: string[] = [];
      for (const p of room.players.values()) {
        if (!p.teamId) continue;
        const entries = room.preAnswers[p.id] ?? [];
        const hasPending = entries.some((e) => e.answer === null);
        if (!hasPending) continue;

        const timer = room.preTimers[p.id];
        if (!p.connected) {
          if (!room.pauseBypassedIds.has(p.id)) {
            missingUnfinished.push(p.name);
            if (timer && timer.endsAt !== null) {
              timer.pausedRemainingMs = Math.max(1500, timer.endsAt - Date.now());
              timer.endsAt = null;
              this.clearPlayerPreTimer(room.code, p.id);
            }
          }
        } else {
          room.pauseBypassedIds.delete(p.id);
          if (timer && timer.pausedRemainingMs !== null) {
            const rem = timer.pausedRemainingMs;
            timer.pausedRemainingMs = null;
            this.armPlayerPreTimer(room, p.id, rem);
          }
        }
      }
      room.pausedForPlayers = missingUnfinished;
      return;
    }

    if (!room.activeTurn || !ACTIVE_TURN_PHASES.has(room.phase)) {
      room.pausedForPlayers = [];
      return;
    }

    for (const p of room.players.values()) {
      if (p.connected) {
        room.pauseBypassedIds.delete(p.id);
      }
    }

    const missingSeated = Array.from(room.players.values())
      .filter((p) => p.teamId !== null && !p.connected && !room.pauseBypassedIds.has(p.id))
      .map((p) => p.name);

    room.pausedForPlayers = missingSeated;

    if (missingSeated.length > 0) {
      if (room.activeTurn.phaseEndsAt !== null) {
        room.activeTurn.pausedRemainingMs = Math.max(
          1500,
          room.activeTurn.phaseEndsAt - Date.now()
        );
        room.activeTurn.phaseEndsAt = null;
        this.clearTimer(room);
      }
    } else if (room.activeTurn.pausedRemainingMs !== null) {
      const rem = room.activeTurn.pausedRemainingMs;
      room.activeTurn.pausedRemainingMs = null;
      this.rearmCurrentPhaseTimer(room, rem);
    }
  }

  public hostResumePaused(
    code: string,
    hostToken: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.hostToken !== hostToken) return { ok: false, error: 'No autorizado.' };

    for (const p of room.players.values()) {
      if (p.teamId !== null && !p.connected) {
        room.pauseBypassedIds.add(p.id);
      }
    }
    room.pausedForPlayers = [];

    if (room.phase === 'PRE_ANSWERING') {
      if (room.config.revealerSeconds === 0) {
        // Without a timer, disconnected players' pending entries would deadlock the match
        for (const p of room.players.values()) {
          if (!p.teamId || p.connected) continue;
          const entries = room.preAnswers[p.id] ?? [];
          for (const entry of entries) {
            if (entry.answer === null) {
              entry.answer = '(Sin respuesta · desconectado)';
            }
          }
        }
        this.checkAllPreAnswersDone(room);
        return { ok: true };
      }

      for (const [pid, timer] of Object.entries(room.preTimers)) {
        if (timer.pausedRemainingMs !== null) {
          const rem = timer.pausedRemainingMs;
          timer.pausedRemainingMs = null;
          this.armPlayerPreTimer(room, pid, rem);
        }
      }
    } else if (room.activeTurn && room.activeTurn.pausedRemainingMs !== null) {
      const rem = room.activeTurn.pausedRemainingMs;
      room.activeTurn.pausedRemainingMs = null;
      this.rearmCurrentPhaseTimer(room, rem);
    }
    this.emitState(room);
    return { ok: true };
  }

  private rearmCurrentPhaseTimer(room: InternalRoom, delayMs: number): void {
    if (!room.activeTurn) return;
    this.clearTimer(room);
    room.activeTurn.phaseEndsAt = Date.now() + delayMs;

    if (room.phase === 'GUESSER_ANSWERING') {
      this.scheduleGuesserTimeout(room, delayMs);
    } else if (room.phase === 'REVEAL_STAGE') {
      room.timerHandle = setTimeout(() => this.enterVoting(room), delayMs);
    } else if (room.phase === 'VOTING') {
      room.timerHandle = setTimeout(() => this.resolveVoting(room, true), delayMs);
    } else if (room.phase === 'TURN_RESULT') {
      room.timerHandle = setTimeout(() => this.advanceAfterTurn(room), delayMs);
    }
  }

  public closeRoomByHost(
    code: string,
    hostToken: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.hostToken !== hostToken) return { ok: false, error: 'No autorizado.' };
    this.clearTimer(room);
    this.clearAllPreTimers(room);
    this.rooms.delete(room.code);
    this.scheduleSnapshotSave();
    return { ok: true };
  }

  public selectTeamSlot(
    code: string,
    playerId: string,
    teamId: string,
    slotIndex: 0 | 1
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.phase !== 'LOBBY' && room.phase !== 'STARTING_COUNTDOWN') {
      return { ok: false, error: 'No puedes cambiar de equipo durante la partida.' };
    }

    const player = room.players.get(playerId);
    if (!player) return { ok: false, error: 'Jugador no encontrado.' };

    const targetTeam = room.teams.find((t) => t.id === teamId);
    if (!targetTeam) return { ok: false, error: 'Equipo no encontrado.' };

    const occupantId = targetTeam.slots[slotIndex];
    if (occupantId && occupantId !== playerId) {
      return { ok: false, error: 'Ese lugar ya está ocupado.' };
    }

    if (player.teamId && player.slotIndex !== null) {
      const oldTeam = room.teams.find((t) => t.id === player.teamId);
      if (oldTeam && oldTeam.slots[player.slotIndex] === playerId) {
        oldTeam.slots[player.slotIndex] = null;
      }
    }

    targetTeam.slots[slotIndex] = playerId;
    player.teamId = teamId;
    player.slotIndex = slotIndex;
    room.lastActivityAt = Date.now();

    this.checkAutoStart(room);
    this.emitState(room);
    return { ok: true };
  }

  public customizeTeam(
    code: string,
    actorId: string | 'HOST',
    teamId: string,
    nameRaw?: string,
    paletteIndex?: number
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.phase !== 'LOBBY' && room.phase !== 'STARTING_COUNTDOWN') {
      return { ok: false, error: 'Solo se puede editar en la sala de espera.' };
    }

    const team = room.teams.find((t) => t.id === teamId);
    if (!team) return { ok: false, error: 'Equipo no encontrado.' };

    if (actorId !== 'HOST') {
      const player = room.players.get(actorId);
      if (!player || player.teamId !== teamId) {
        return { ok: false, error: 'Solo integrantes del equipo pueden editarlo.' };
      }
    }

    if (typeof nameRaw === 'string') {
      const clean = sanitizeText(nameRaw, 22);
      if (clean) team.name = clean;
    }
    if (typeof paletteIndex === 'number' && paletteIndex >= 0) {
      const pal = TEAM_PALETTE[paletteIndex % TEAM_PALETTE.length];
      team.color = pal.color;
      team.emblem = pal.emblem;
    }

    room.lastActivityAt = Date.now();
    this.emitState(room);
    return { ok: true };
  }

  public updateLobbyConfig(
    code: string,
    hostToken: string,
    partial: Partial<CreateRoomInput>
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.hostToken !== hostToken) return { ok: false, error: 'No autorizado.' };
    if (room.phase !== 'LOBBY' && room.phase !== 'STARTING_COUNTDOWN') {
      return { ok: false, error: 'Solo editable en sala de espera.' };
    }

    if (partial.numTeams !== undefined) {
      const nextCount = clampInt(partial.numTeams, 1, 8, room.config.numTeams);
      if (nextCount < room.teams.length) {
        for (let i = nextCount; i < room.teams.length; i++) {
          for (const pid of room.teams[i].slots) {
            if (pid) {
              const p = room.players.get(pid);
              if (p) {
                p.teamId = null;
                p.slotIndex = null;
              }
            }
          }
        }
      }
      room.config.numTeams = nextCount;
      room.teams = this.buildTeams(nextCount, room.teams);
    }

    if (partial.rounds !== undefined) {
      room.config.rounds = clampInt(partial.rounds, 1, 6, room.config.rounds);
    }
    if (partial.revealerSeconds !== undefined) {
      room.config.revealerSeconds = clampSeconds(
        partial.revealerSeconds,
        room.config.revealerSeconds
      );
    }
    if (partial.guesserSeconds !== undefined) {
      room.config.guesserSeconds = clampSeconds(
        partial.guesserSeconds,
        room.config.guesserSeconds
      );
    }
    if (partial.swapsPerPlayer !== undefined) {
      room.config.swapsPerPlayer = clampInt(
        partial.swapsPerPlayer,
        0,
        5,
        room.config.swapsPerPlayer
      );
      for (const p of room.players.values()) {
        p.swapsRemaining = room.config.swapsPerPlayer;
      }
    }
    if (partial.preset && partial.preset in PRESET_DEFINITIONS) {
      room.config.preset = partial.preset;
      if (partial.preset !== 'personalizado') {
        room.config.categories = [...PRESET_DEFINITIONS[partial.preset].categories];
      }
    }
    if (Array.isArray(partial.categories) && partial.categories.length > 0) {
      room.config.categories = partial.categories;
    }
    if (Array.isArray(partial.difficulties) && partial.difficulties.length > 0) {
      room.config.difficulties = partial.difficulties;
    }
    if (partial.failPenalty) {
      room.config.failPenalty = partial.failPenalty;
    }
    if (partial.finalClimaxDouble !== undefined) {
      room.config.finalClimaxDouble = partial.finalClimaxDouble;
    }
    if (partial.enableMesaBets !== undefined) {
      room.config.enableMesaBets = partial.enableMesaBets;
    }
    if (partial.enableDoubleDown !== undefined) {
      room.config.enableDoubleDown = partial.enableDoubleDown;
    }
    if (partial.enableHints !== undefined) {
      room.config.enableHints = partial.enableHints;
      for (const p of room.players.values()) {
        p.hintsRemaining = room.config.enableHints ? 1 : 0;
      }
    }
    if (partial.autoStartWhenFull !== undefined) {
      room.config.autoStartWhenFull = partial.autoStartWhenFull;
    }

    if (room.phase === 'STARTING_COUNTDOWN') {
      this.clearTimer(room);
      room.phase = 'LOBBY';
      room.countdownEndsAt = null;
    }

    this.checkAutoStart(room);
    this.emitState(room);
    return { ok: true };
  }

  public kickPlayer(
    code: string,
    hostToken: string,
    targetPlayerId: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.hostToken !== hostToken) return { ok: false, error: 'No autorizado.' };

    const player = room.players.get(targetPlayerId);
    if (!player) return { ok: false, error: 'Jugador no encontrado.' };

    if (player.teamId && player.slotIndex !== null) {
      const team = room.teams.find((t) => t.id === player.teamId);
      if (team && team.slots[player.slotIndex] === targetPlayerId) {
        team.slots[player.slotIndex] = null;
      }
    }
    this.clearPlayerPreTimer(room.code, targetPlayerId);
    delete room.preAnswers[targetPlayerId];
    delete room.preTimers[targetPlayerId];
    room.pauseBypassedIds.delete(targetPlayerId);
    room.players.delete(targetPlayerId);

    if (room.phase === 'STARTING_COUNTDOWN') {
      this.clearTimer(room);
      room.phase = 'LOBBY';
      room.countdownEndsAt = null;
    }

    this.evaluatePauseState(room);
    this.emitState(room);
    return { ok: true };
  }

  private areAllTeamsFull(room: InternalRoom): boolean {
    return (
      room.teams.length > 0 &&
      room.teams.every((t) => t.slots[0] !== null && t.slots[1] !== null)
    );
  }

  private checkAutoStart(room: InternalRoom): void {
    if (room.phase === 'LOBBY' && room.config.autoStartWhenFull && this.areAllTeamsFull(room)) {
      this.clearTimer(room);
      room.phase = 'STARTING_COUNTDOWN';
      room.countdownEndsAt = Date.now() + 3500;
      room.timerHandle = setTimeout(() => {
        if (this.areAllTeamsFull(room) && room.phase === 'STARTING_COUNTDOWN') {
          this.beginMatch(room);
        } else {
          room.phase = 'LOBBY';
          room.countdownEndsAt = null;
          this.emitState(room);
        }
      }, 3500);
    } else if (room.phase === 'STARTING_COUNTDOWN' && !this.areAllTeamsFull(room)) {
      this.clearTimer(room);
      room.phase = 'LOBBY';
      room.countdownEndsAt = null;
    }
  }

  public hostStartMatch(code: string, hostToken: string): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.hostToken !== hostToken) return { ok: false, error: 'No autorizado.' };

    const fullTeams = room.teams.filter((t) => t.slots[0] && t.slots[1]);
    if (fullTeams.length === 0) {
      return { ok: false, error: 'Se necesita al menos 1 pareja completa (2 jugadores).' };
    }

    if (fullTeams.length < room.teams.length) {
      room.teams = fullTeams.map((t, idx) => ({ ...t, index: idx }));
      room.config.numTeams = fullTeams.length;
    }

    this.clearTimer(room);
    this.beginMatch(room);
    return { ok: true };
  }

  // Starts simultaneous pre-answering for ALL seated players across ALL rounds
  private beginMatch(room: InternalRoom): void {
    this.clearTimer(room);
    this.clearAllPreTimers(room);
    room.countdownEndsAt = null;
    room.pausedForPlayers = [];
    room.pauseBypassedIds.clear();
    room.awards = [];
    room.turnOrder = [];
    room.activeTurn = null;
    room.preAnswers = {};
    room.preTimers = {};

    // Every round: every seated player plays BOTH roles (Revealer once & Guesser once)
    for (let r = 1; r <= room.config.rounds; r++) {
      for (let t = 0; t < room.teams.length; t++) {
        room.turnOrder.push({
          roundNumber: r,
          teamIndex: t,
          revealerSlot: 0,
          guesserSlot: 1,
        });
      }
      for (let t = 0; t < room.teams.length; t++) {
        room.turnOrder.push({
          roundNumber: r,
          teamIndex: t,
          revealerSlot: 1,
          guesserSlot: 0,
        });
      }
    }

    // Deal questions for Round 1..rounds to every seated player
    const dealtInRoom = new Set<number>();
    for (const team of room.teams) {
      for (const pid of team.slots) {
        if (!pid) continue;
        const player = room.players.get(pid);
        if (!player) continue;
        player.swapsRemaining = room.config.swapsPerPlayer;
        player.hintsRemaining = room.config.enableHints ? 1 : 0;

        const entries: PreAnswerEntry[] = [];
        for (let r = 1; r <= room.config.rounds; r++) {
          const preferHard =
            room.config.finalClimaxDouble &&
            room.config.rounds > 1 &&
            r === room.config.rounds;
          const q = this.pickQuestion(room, preferHard, dealtInRoom);
          dealtInRoom.add(q.id);
          entries.push({
            roundNumber: r,
            question: q,
            answer: null,
          });
        }
        room.preAnswers[pid] = entries;
        room.preTimers[pid] = {
          endsAt: null,
          pausedRemainingMs: null,
          draft: '',
        };
      }
    }

    room.currentTurnCursor = 0;
    room.phase = 'PRE_ANSWERING';

    if (room.config.revealerSeconds > 0) {
      const durationMs = room.config.revealerSeconds * 1000;
      for (const pid of Object.keys(room.preAnswers)) {
        this.armPlayerPreTimer(room, pid, durationMs);
      }
    }

    this.evaluatePauseState(room);
    this.emitState(room);
  }

  private armPlayerPreTimer(
    room: InternalRoom,
    playerId: string,
    durationMs: number
  ): void {
    this.clearPlayerPreTimer(room.code, playerId);
    const timer = room.preTimers[playerId];
    if (!timer || durationMs <= 0) return;
    timer.endsAt = Date.now() + durationMs;
    timer.pausedRemainingMs = null;

    const handle = setTimeout(() => {
      this.onPlayerPreTimeout(room, playerId);
    }, durationMs);
    this.preTimerHandles.set(`${room.code}:${playerId}`, handle);
  }

  private onPlayerPreTimeout(room: InternalRoom, playerId: string): void {
    if (room.phase !== 'PRE_ANSWERING') return;
    const entries = room.preAnswers[playerId];
    const timer = room.preTimers[playerId];
    if (!entries || !timer) return;

    const current = entries.find((e) => e.answer === null);
    if (!current) return;

    const draft = sanitizeText(timer.draft, 160);
    current.answer = draft || '(Sin respuesta a tiempo)';
    timer.draft = '';
    timer.endsAt = null;
    timer.pausedRemainingMs = null;

    const nextPending = entries.find((e) => e.answer === null);
    if (nextPending && room.config.revealerSeconds > 0) {
      this.armPlayerPreTimer(room, playerId, room.config.revealerSeconds * 1000);
    }

    this.checkAllPreAnswersDone(room);
  }

  public setPreTypingState(
    code: string,
    playerId: string,
    draft: string
  ): void {
    const room = this.getRoom(code);
    if (!room || room.phase !== 'PRE_ANSWERING') return;
    const timer = room.preTimers[playerId];
    if (!timer) return;
    timer.draft = sanitizeText(draft, 160);
  }

  public swapPreQuestion(
    code: string,
    playerId: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || room.phase !== 'PRE_ANSWERING') {
      return { ok: false, error: 'Solo puedes descartar preguntas al responder.' };
    }
    const player = room.players.get(playerId);
    if (!player || player.swapsRemaining <= 0) {
      return { ok: false, error: 'Ya no te quedan descartes.' };
    }
    const entries = room.preAnswers[playerId];
    if (!entries) return { ok: false, error: 'No tienes preguntas asignadas.' };

    const current = entries.find((e) => e.answer === null);
    if (!current) {
      return { ok: false, error: 'Ya completaste todas tus preguntas.' };
    }

    const exclude = new Set<number>();
    for (const list of Object.values(room.preAnswers)) {
      for (const item of list) exclude.add(item.question.id);
    }

    const preferHard =
      room.config.finalClimaxDouble &&
      room.config.rounds > 1 &&
      current.roundNumber === room.config.rounds;

    player.swapsRemaining--;
    current.question = this.pickQuestion(room, preferHard, exclude);

    const timer = room.preTimers[playerId];
    if (timer) {
      timer.draft = '';
      if (room.config.revealerSeconds > 0) {
        this.armPlayerPreTimer(room, playerId, room.config.revealerSeconds * 1000);
      }
    }

    room.lastActivityAt = Date.now();
    this.emitState(room);
    return { ok: true };
  }

  public submitPreAnswer(
    code: string,
    playerId: string,
    answerRaw: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || room.phase !== 'PRE_ANSWERING') {
      return { ok: false, error: 'La fase de respuestas ya terminó.' };
    }
    const entries = room.preAnswers[playerId];
    if (!entries) return { ok: false, error: 'No participas en esta ronda.' };

    const current = entries.find((e) => e.answer === null);
    if (!current) {
      return { ok: false, error: 'Ya respondiste todas tus rondas.' };
    }

    const answer = sanitizeText(answerRaw, 160);
    if (!answer) {
      return { ok: false, error: 'Escribe una respuesta antes de continuar.' };
    }

    current.answer = answer;
    this.clearPlayerPreTimer(room.code, playerId);

    const timer = room.preTimers[playerId];
    if (timer) {
      timer.draft = '';
      timer.endsAt = null;
      timer.pausedRemainingMs = null;
    }

    const nextPending = entries.find((e) => e.answer === null);
    if (nextPending && room.config.revealerSeconds > 0) {
      this.armPlayerPreTimer(room, playerId, room.config.revealerSeconds * 1000);
    }

    room.lastActivityAt = Date.now();
    this.checkAllPreAnswersDone(room);
    return { ok: true };
  }

  private checkAllPreAnswersDone(room: InternalRoom): void {
    const allDone = Object.values(room.preAnswers).every((entries) =>
      entries.every((e) => e.answer !== null)
    );
    if (allDone) {
      this.clearAllPreTimers(room);
      this.startCurrentTurn(room);
    } else {
      this.evaluatePauseState(room);
      this.emitState(room);
    }
  }

  private startCurrentTurn(room: InternalRoom): void {
    this.clearTimer(room);

    if (room.currentTurnCursor >= room.turnOrder.length) {
      this.finishMatch(room);
      return;
    }

    const spec = room.turnOrder[room.currentTurnCursor];
    const team = room.teams[spec.teamIndex];
    const revealerId = team.slots[spec.revealerSlot]!;
    const guesserId = team.slots[spec.guesserSlot]!;
    const isFinalClimax =
      room.config.finalClimaxDouble &&
      room.config.rounds > 1 &&
      spec.roundNumber === room.config.rounds;

    const preList = room.preAnswers[revealerId] ?? [];
    const entry =
      preList.find((e) => e.roundNumber === spec.roundNumber) ?? preList[0];
    const question = entry ? entry.question : this.pickQuestion(room, isFinalClimax);
    const revealerAnswer = entry?.answer ?? '(Sin respuesta)';

    room.activeTurn = {
      turnNumber: room.currentTurnCursor + 1,
      totalTurns: room.turnOrder.length,
      roundNumber: spec.roundNumber,
      totalRounds: room.config.rounds,
      isFinalClimax,
      teamId: team.id,
      revealerId,
      guesserId,
      question,
      revealerAnswer,
      guesserReady: false,
      guesserAnswer: null,
      guesserDraft: '',
      guesserTyping: false,
      guesserStartedAt: null,
      doubleDownActive: false,
      hintRequested: false,
      hintText: null,
      revealSubStage: null,
      votes: {},
      mesaBets: {},
      phaseEndsAt: null,
      pausedRemainingMs: null,
      outcome: null,
    };

    room.phase = 'GUESSER_READY';
    this.evaluatePauseState(room);
    this.emitState(room);
  }

  public guesserReady(
    code: string,
    playerId: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || !room.activeTurn) return { ok: false, error: 'Turno no activo.' };
    if (room.phase !== 'GUESSER_READY') {
      return { ok: false, error: 'El turno ya comenzó.' };
    }
    if (playerId !== room.activeTurn.guesserId) {
      return { ok: false, error: 'Solo el Adivino puede iniciar la pregunta.' };
    }

    room.activeTurn.guesserReady = true;
    room.lastActivityAt = Date.now();
    this.enterGuesserAnswering(room);
    return { ok: true };
  }

  public setTypingState(
    code: string,
    playerId: string,
    draft: string,
    isTyping: boolean
  ): void {
    const room = this.getRoom(code);
    if (!room || !room.activeTurn) return;
    const cleanDraft = sanitizeText(draft, 160);

    if (
      room.phase === 'GUESSER_ANSWERING' &&
      playerId === room.activeTurn.guesserId
    ) {
      room.activeTurn.guesserDraft = cleanDraft;
      if (room.activeTurn.guesserTyping !== isTyping) {
        room.activeTurn.guesserTyping = isTyping;
        this.emitState(room);
      }
    }
  }

  public activateDoubleDown(
    code: string,
    playerId: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || !room.activeTurn) return { ok: false, error: 'Turno no activo.' };
    if (!room.config.enableDoubleDown) {
      return { ok: false, error: 'Las fichas Conexión Total están desactivadas.' };
    }
    if (
      room.phase !== 'GUESSER_READY' &&
      room.phase !== 'GUESSER_ANSWERING'
    ) {
      return { ok: false, error: 'Ya pasó el momento de activar Conexión Total.' };
    }
    if (playerId !== room.activeTurn.guesserId) {
      return { ok: false, error: 'Solo el Adivino puede activar Conexión Total.' };
    }
    const team = room.teams.find((t) => t.id === room.activeTurn!.teamId);
    if (!team || !team.doubleDownAvailable) {
      return { ok: false, error: 'Tu pareja ya usó su ficha Conexión Total.' };
    }
    if (room.activeTurn.doubleDownActive) {
      return { ok: false, error: 'Ya está activada en este turno.' };
    }

    team.doubleDownAvailable = false;
    room.activeTurn.doubleDownActive = true;
    this.emitState(room);
    return { ok: true };
  }

  public placeMesaBet(
    code: string,
    playerId: string,
    bet: 'correct' | 'incorrect'
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || !room.activeTurn) return { ok: false, error: 'Turno no activo.' };
    if (!room.config.enableMesaBets) {
      return { ok: false, error: 'Las apuestas de la mesa están desactivadas.' };
    }
    if (
      room.phase !== 'GUESSER_READY' &&
      room.phase !== 'GUESSER_ANSWERING'
    ) {
      return { ok: false, error: 'Las apuestas cerraron.' };
    }
    const player = room.players.get(playerId);
    if (!player || player.teamId === room.activeTurn.teamId) {
      return { ok: false, error: 'El equipo en turno no puede apostar.' };
    }

    room.activeTurn.mesaBets[playerId] = bet;
    this.emitState(room);
    return { ok: true };
  }

  private enterGuesserAnswering(room: InternalRoom): void {
    if (!room.activeTurn) return;
    this.clearTimer(room);
    room.phase = 'GUESSER_ANSWERING';
    room.activeTurn.guesserStartedAt = Date.now();

    if (room.config.guesserSeconds > 0) {
      const durationMs = room.config.guesserSeconds * 1000;
      room.activeTurn.phaseEndsAt = Date.now() + durationMs;
      room.activeTurn.pausedRemainingMs = null;
      this.evaluatePauseState(room);
      if (room.pausedForPlayers.length === 0) {
        this.scheduleGuesserTimeout(room, durationMs);
      }
    } else {
      // Sin límite de tiempo
      room.activeTurn.phaseEndsAt = null;
      room.activeTurn.pausedRemainingMs = null;
      this.evaluatePauseState(room);
    }
    this.emitState(room);
  }

  private scheduleGuesserTimeout(room: InternalRoom, delayMs: number): void {
    this.clearTimer(room);
    room.timerHandle = setTimeout(() => {
      if (!room.activeTurn || room.phase !== 'GUESSER_ANSWERING') return;
      const draft = sanitizeText(room.activeTurn.guesserDraft, 160);
      room.activeTurn.guesserAnswer = draft || '(Sin respuesta a tiempo)';
      room.activeTurn.guesserTyping = false;
      this.enterRevealStage(room);
    }, delayMs);
  }

  public requestHint(code: string, playerId: string): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || !room.activeTurn) return { ok: false, error: 'Turno no activo.' };
    if (!room.config.enableHints) {
      return { ok: false, error: 'Las pistas están desactivadas.' };
    }
    if (room.phase !== 'GUESSER_ANSWERING') {
      return { ok: false, error: 'Solo puedes pedir pista mientras adivinas.' };
    }
    if (playerId !== room.activeTurn.guesserId) {
      return { ok: false, error: 'Solo el Adivino puede pedir pista.' };
    }
    const player = room.players.get(playerId);
    if (!player || player.hintsRemaining <= 0) {
      return { ok: false, error: 'Ya usaste tu pista de la partida.' };
    }
    if (room.activeTurn.hintRequested) {
      return { ok: false, error: 'Ya pediste una pista en este turno.' };
    }

    player.hintsRemaining--;
    room.activeTurn.hintRequested = true;

    if (room.config.guesserSeconds > 0) {
      if (room.activeTurn.phaseEndsAt) {
        room.activeTurn.phaseEndsAt += 10000;
        const remaining = Math.max(2000, room.activeTurn.phaseEndsAt - Date.now());
        this.scheduleGuesserTimeout(room, remaining);
      } else if (room.activeTurn.pausedRemainingMs !== null) {
        room.activeTurn.pausedRemainingMs += 10000;
      }
    }

    this.emitState(room);
    return { ok: true };
  }

  public sendHint(
    code: string,
    playerId: string,
    hintRaw: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || !room.activeTurn) return { ok: false, error: 'Turno no activo.' };
    if (room.phase !== 'GUESSER_ANSWERING') {
      return { ok: false, error: 'Fase incorrecta.' };
    }
    if (playerId !== room.activeTurn.revealerId) {
      return { ok: false, error: 'Solo el Revelador envía la pista.' };
    }
    if (!room.activeTurn.hintRequested || room.activeTurn.hintText) {
      return { ok: false, error: 'No hay solicitud de pista pendiente.' };
    }

    const hint = sanitizeText(hintRaw, 35);
    if (!hint) return { ok: false, error: 'Escribe una pista corta.' };
    room.activeTurn.hintText = hint;
    this.emitState(room);
    return { ok: true };
  }

  public submitGuess(
    code: string,
    playerId: string,
    guessRaw: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || !room.activeTurn) return { ok: false, error: 'Turno no activo.' };
    if (room.phase !== 'GUESSER_ANSWERING') {
      return { ok: false, error: 'El tiempo ya terminó.' };
    }
    if (playerId !== room.activeTurn.guesserId) {
      return { ok: false, error: 'Solo el Adivino puede responder.' };
    }

    const guess = sanitizeText(guessRaw, 160);
    if (!guess) return { ok: false, error: 'Escribe qué crees que respondió.' };

    const player = room.players.get(playerId);
    if (player && room.activeTurn.guesserStartedAt) {
      const elapsed = Date.now() - room.activeTurn.guesserStartedAt;
      if (player.fastestGuessMs === null || elapsed < player.fastestGuessMs) {
        player.fastestGuessMs = elapsed;
      }
    }

    room.activeTurn.guesserAnswer = guess;
    room.activeTurn.guesserTyping = false;
    room.lastActivityAt = Date.now();
    this.enterRevealStage(room);
    return { ok: true };
  }

  private enterRevealStage(room: InternalRoom): void {
    if (!room.activeTurn) return;
    this.clearTimer(room);
    room.phase = 'REVEAL_STAGE';
    room.activeTurn.revealSubStage = 'guesser_only';
    room.activeTurn.phaseEndsAt = Date.now() + 2400;
    room.activeTurn.pausedRemainingMs = null;

    this.evaluatePauseState(room);
    if (room.pausedForPlayers.length === 0) {
      room.timerHandle = setTimeout(() => {
        this.enterVoting(room);
      }, 2400);
    }
    this.emitState(room);
  }

  private getEligibleVoterIds(room: InternalRoom): string[] {
    if (!room.activeTurn) return [];
    if (room.teams.length === 1) {
      return [room.activeTurn.revealerId];
    }
    const eligible: string[] = [];
    for (const p of room.players.values()) {
      if (p.connected && p.teamId && p.teamId !== room.activeTurn.teamId) {
        eligible.push(p.id);
      }
    }
    return eligible;
  }

  private enterVoting(room: InternalRoom): void {
    if (!room.activeTurn) return;
    this.clearTimer(room);
    room.phase = 'VOTING';
    room.activeTurn.revealSubStage = 'both';
    room.activeTurn.phaseEndsAt = Date.now() + 30000;
    room.activeTurn.pausedRemainingMs = null;

    this.evaluatePauseState(room);
    if (room.pausedForPlayers.length === 0) {
      room.timerHandle = setTimeout(() => {
        this.resolveVoting(room, true);
      }, 30000);
    }
    this.emitState(room);
  }

  public submitVote(
    code: string,
    playerId: string,
    vote: 'correct' | 'incorrect'
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || !room.activeTurn) return { ok: false, error: 'Turno no activo.' };
    if (room.phase !== 'VOTING') {
      return { ok: false, error: 'La votación no está abierta.' };
    }

    const eligible = this.getEligibleVoterIds(room);
    if (!eligible.includes(playerId)) {
      return { ok: false, error: 'No te corresponde votar en este turno.' };
    }

    room.activeTurn.votes[playerId] = vote;
    room.lastActivityAt = Date.now();

    const allVoted = eligible.every((id) => Boolean(room.activeTurn!.votes[id]));
    if (allVoted) {
      this.resolveVoting(room, false);
    } else {
      this.emitState(room);
    }
    return { ok: true };
  }

  public hostResolveVoting(
    code: string,
    hostToken: string,
    forcedVerdict?: 'correct' | 'incorrect'
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || !room.activeTurn) return { ok: false, error: 'Sala o turno no activo.' };
    if (room.hostToken !== hostToken) return { ok: false, error: 'No autorizado.' };
    if (room.phase !== 'VOTING') return { ok: false, error: 'No está en votación.' };

    if (forcedVerdict) {
      this.applyVerdict(room, forcedVerdict, 'Decisión del Anfitrión');
    } else {
      this.resolveVoting(room, true);
    }
    return { ok: true };
  }

  private resolveVoting(room: InternalRoom, fromTimeout: boolean): void {
    if (!room.activeTurn || room.phase !== 'VOTING') return;
    const voteValues = Object.values(room.activeTurn.votes);
    let correctCount = 0;
    let incorrectCount = 0;
    for (const v of voteValues) {
      if (v === 'correct') correctCount++;
      else incorrectCount++;
    }

    if (voteValues.length === 0) {
      this.applyVerdict(
        room,
        'incorrect',
        fromTimeout ? 'Nadie votó a tiempo' : 'Sin votos registrados'
      );
      return;
    }

    // Strict majority required to receive points
    const isCorrect = correctCount > incorrectCount;
    const reason =
      room.teams.length === 1
        ? isCorrect
          ? 'Validado por el Revelador'
          : 'No coincidió según el Revelador'
        : correctCount === incorrectCount
          ? `Empate (${correctCount}-${incorrectCount}) sin mayoría: cuenta como Fallo`
          : `Mayoría de la mesa: ${correctCount} Acierto · ${incorrectCount} Fallo`;

    this.applyVerdict(room, isCorrect ? 'correct' : 'incorrect', reason);
  }

  private applyVerdict(
    room: InternalRoom,
    verdict: 'correct' | 'incorrect',
    reason: string
  ): void {
    if (!room.activeTurn) return;
    const turn = room.activeTurn;
    const team = room.teams.find((t) => t.id === turn.teamId)!;
    const guesser = room.players.get(turn.guesserId);

    const multiplier =
      (turn.isFinalClimax ? 2 : 1) * (turn.doubleDownActive ? 2 : 1);

    let pointsDelta = 0;
    if (verdict === 'correct') {
      pointsDelta = turn.question.dificultad * multiplier;
      team.score += pointsDelta;
      team.hits++;
      team.streak++;
      if (team.streak > team.maxStreak) team.maxStreak = team.streak;
      if (guesser) guesser.personalHits++;
    } else {
      team.misses++;
      team.streak = 0;
      if (room.config.failPenalty === 'minus_one') {
        pointsDelta = -1 * (turn.doubleDownActive ? 2 : 1);
      } else if (room.config.failPenalty === 'minus_difficulty') {
        pointsDelta = -turn.question.dificultad * multiplier;
      } else {
        pointsDelta = 0;
      }
      team.score += pointsDelta;
    }

    const mesaWinners: string[] = [];
    if (room.config.enableMesaBets) {
      for (const [bettorId, betChoice] of Object.entries(turn.mesaBets)) {
        if (betChoice === verdict) {
          const bettor = room.players.get(bettorId);
          if (bettor) {
            bettor.mesaPoints += 1;
            mesaWinners.push(bettor.name);
            if (bettor.teamId) {
              const bettorTeam = room.teams.find((t) => t.id === bettor.teamId);
              if (bettorTeam) bettorTeam.score += 1;
            }
          }
        }
      }
    }

    turn.outcome = {
      verdict,
      pointsDelta,
      reason,
      mesaWinners,
    };

    this.enterTurnResult(room);
  }

  private enterTurnResult(room: InternalRoom): void {
    if (!room.activeTurn) return;
    this.clearTimer(room);
    room.phase = 'TURN_RESULT';
    room.activeTurn.phaseEndsAt = Date.now() + 4500;
    room.activeTurn.pausedRemainingMs = null;

    this.evaluatePauseState(room);
    if (room.pausedForPlayers.length === 0) {
      room.timerHandle = setTimeout(() => {
        this.advanceAfterTurn(room);
      }, 4500);
    }
    this.emitState(room);
  }

  public hostNextTurn(code: string, hostToken: string): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.hostToken !== hostToken) return { ok: false, error: 'No autorizado.' };
    if (room.phase !== 'TURN_RESULT') {
      return { ok: false, error: 'El turno aún no ha terminado.' };
    }
    this.advanceAfterTurn(room);
    return { ok: true };
  }

  private advanceAfterTurn(room: InternalRoom): void {
    if (room.phase !== 'TURN_RESULT') return;
    room.currentTurnCursor++;
    this.startCurrentTurn(room);
  }

  private finishMatch(room: InternalRoom): void {
    this.clearTimer(room);
    this.clearAllPreTimers(room);
    room.activeTurn = null;
    room.pausedForPlayers = [];
    room.phase = 'GAME_OVER';
    room.awards = this.computeNightAwards(room);
    this.emitState(room);
  }

  private computeNightAwards(room: InternalRoom): NightAward[] {
    const awards: NightAward[] = [];
    const sortedTeams = [...room.teams].sort((a, b) => b.score - a.score);
    if (sortedTeams.length > 0 && sortedTeams[0].maxStreak >= 2) {
      const bestStreak = [...room.teams].sort((a, b) => b.maxStreak - a.maxStreak)[0];
      awards.push({
        id: 'streak',
        title: 'Pareja Telepática',
        winnerName: `${bestStreak.emblem} ${bestStreak.name}`,
        detail: `${bestStreak.maxStreak} aciertos seguidos`,
      });
    }

    const playersList = Array.from(room.players.values());
    const fastest = playersList
      .filter((p) => p.fastestGuessMs !== null)
      .sort((a, b) => (a.fastestGuessMs ?? 999999) - (b.fastestGuessMs ?? 999999))[0];
    if (fastest && fastest.fastestGuessMs !== null) {
      awards.push({
        id: 'fastest',
        title: 'Vidente Express',
        winnerName: fastest.name,
        detail: `Adivinó en ${(fastest.fastestGuessMs / 1000).toFixed(1)}s`,
      });
    }

    const oracle = playersList
      .filter((p) => p.mesaPoints > 0)
      .sort((a, b) => b.mesaPoints - a.mesaPoints)[0];
    if (oracle) {
      awards.push({
        id: 'oracle',
        title: 'Oráculo de la Mesa',
        winnerName: oracle.name,
        detail: `${oracle.mesaPoints} apuestas acertadas`,
      });
    }

    const mvp = playersList
      .filter((p) => p.personalHits > 0)
      .sort((a, b) => b.personalHits - a.personalHits)[0];
    if (mvp) {
      awards.push({
        id: 'mvp',
        title: 'Lector de Mentes',
        winnerName: mvp.name,
        detail: `${mvp.personalHits} aciertos personales`,
      });
    }

    return awards;
  }

  public rematch(
    code: string,
    hostToken: string,
    returnToLobby = false
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.hostToken !== hostToken) return { ok: false, error: 'No autorizado.' };

    this.clearTimer(room);
    this.clearAllPreTimers(room);
    for (const t of room.teams) {
      t.score = 0;
      t.streak = 0;
      t.maxStreak = 0;
      t.hits = 0;
      t.misses = 0;
      t.doubleDownAvailable = true;
    }
    for (const p of room.players.values()) {
      p.swapsRemaining = room.config.swapsPerPlayer;
      p.hintsRemaining = room.config.enableHints ? 1 : 0;
      p.personalHits = 0;
      p.mesaPoints = 0;
      p.fastestGuessMs = null;
    }
    room.awards = [];
    room.activeTurn = null;
    room.preAnswers = {};
    room.preTimers = {};
    room.pausedForPlayers = [];
    room.pauseBypassedIds.clear();
    room.currentTurnCursor = 0;

    if (returnToLobby) {
      room.phase = 'LOBBY';
      room.countdownEndsAt = null;
      this.emitState(room);
    } else {
      this.beginMatch(room);
    }
    return { ok: true };
  }

  public getPublicStateForSocket(
    code: string,
    viewer: { role: 'host' } | { role: 'player'; playerId: string }
  ): RoomStatePublic | null {
    const room = this.getRoom(code);
    if (!room) return null;

    const players: PlayerPublic[] = Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      teamId: p.teamId,
      slotIndex: p.slotIndex,
      connected: p.connected,
      swapsRemaining: p.swapsRemaining,
      hintsRemaining: p.hintsRemaining,
      personalHits: p.personalHits,
      mesaPoints: p.mesaPoints,
      fastestGuessMs: p.fastestGuessMs,
    }));

    let preAnswering: PreAnsweringPublic | null = null;
    if (room.phase === 'PRE_ANSWERING') {
      const progress: PreAnswerProgressItem[] = [];
      for (const [pid, entries] of Object.entries(room.preAnswers)) {
        const p = room.players.get(pid);
        if (!p || !p.teamId) continue;
        const answeredCount = entries.filter((e) => e.answer !== null).length;
        progress.push({
          playerId: pid,
          name: p.name,
          teamId: p.teamId,
          answeredCount,
          totalRounds: room.config.rounds,
          done: answeredCount >= room.config.rounds,
        });
      }

      let myCurrentRound: number | null = null;
      let myQuestion: PreAnsweringPublic['myQuestion'] = null;
      let myDone = true;
      let myPhaseEndsAt: number | null = null;
      let myPausedRemainingMs: number | null = null;

      if (viewer.role === 'player') {
        const myEntries = room.preAnswers[viewer.playerId] ?? [];
        const pending = myEntries.find((e) => e.answer === null);
        if (pending) {
          myDone = false;
          myCurrentRound = pending.roundNumber;
          myQuestion = {
            id: pending.question.id,
            texto: pending.question.texto,
            categoria: pending.question.categoria,
            dificultad: pending.question.dificultad,
          };
          const timer = room.preTimers[viewer.playerId];
          myPhaseEndsAt = timer?.endsAt ?? null;
          myPausedRemainingMs = timer?.pausedRemainingMs ?? null;
        }
      }

      preAnswering = {
        totalRounds: room.config.rounds,
        progress,
        myCurrentRound,
        myQuestion,
        myDone,
        myPhaseEndsAt,
        myPausedRemainingMs,
      };
    }

    let activeTurn: ActiveTurnPublic | null = null;
    if (room.activeTurn) {
      const t = room.activeTurn;
      const isRevealer =
        viewer.role === 'player' && viewer.playerId === t.revealerId;

      const showQuestionText =
        room.phase === 'GUESSER_ANSWERING' ||
        room.phase === 'REVEAL_STAGE' ||
        room.phase === 'VOTING' ||
        room.phase === 'TURN_RESULT';

      const showGuesserAnswer =
        room.phase === 'REVEAL_STAGE' ||
        room.phase === 'VOTING' ||
        room.phase === 'TURN_RESULT';

      const showRevealerAnswer =
        (room.phase === 'REVEAL_STAGE' && t.revealSubStage === 'both') ||
        room.phase === 'VOTING' ||
        room.phase === 'TURN_RESULT' ||
        (isRevealer && t.revealerAnswer !== null);

      activeTurn = {
        turnNumber: t.turnNumber,
        totalTurns: t.totalTurns,
        roundNumber: t.roundNumber,
        totalRounds: t.totalRounds,
        isFinalClimax: t.isFinalClimax,
        teamId: t.teamId,
        revealerId: t.revealerId,
        guesserId: t.guesserId,
        question: {
          id: t.question.id,
          texto: showQuestionText
            ? t.question.texto
            : 'Pregunta lista — Esperando a que el Adivino dé Listo...',
          categoria: t.question.categoria,
          dificultad: t.question.dificultad,
        },
        guesserReady: t.guesserReady,
        guesserSubmitted: t.guesserAnswer !== null,
        guesserTyping: t.guesserTyping,
        doubleDownActive: t.doubleDownActive,
        hintRequested: t.hintRequested,
        hintText: t.hintText,
        revealedRevealerAnswer: showRevealerAnswer ? t.revealerAnswer : null,
        revealedGuesserAnswer: showGuesserAnswer ? t.guesserAnswer : null,
        revealSubStage: t.revealSubStage,
        votes: { ...t.votes },
        mesaBets: { ...t.mesaBets },
        phaseEndsAt: t.phaseEndsAt,
        pausedRemainingMs: t.pausedRemainingMs,
        outcome: t.outcome,
      };
    }

    const pool = this.getFilteredPool(room);

    return {
      code: room.code,
      phase: room.phase,
      config: room.config,
      hostConnected: room.hostSocketId !== null,
      qrBypassToken: viewer.role === 'host' ? room.qrBypassToken : undefined,
      pausedForPlayers: [...room.pausedForPlayers],
      teams: room.teams.map((t) => ({
        ...t,
        slots: [...t.slots] as [string | null, string | null],
      })),
      players,
      preAnswering,
      activeTurn,
      countdownEndsAt: room.countdownEndsAt,
      awards: room.awards,
      availableQuestionsCount: pool.length,
    };
  }

  public getRoomSockets(code: string): Array<{
    socketId: string;
    viewer: { role: 'host' } | { role: 'player'; playerId: string };
  }> {
    const room = this.getRoom(code);
    if (!room) return [];
    const list: Array<{
      socketId: string;
      viewer: { role: 'host' } | { role: 'player'; playerId: string };
    }> = [];
    if (room.hostSocketId) {
      list.push({ socketId: room.hostSocketId, viewer: { role: 'host' } });
    }
    for (const p of room.players.values()) {
      if (p.socketId && p.connected) {
        list.push({
          socketId: p.socketId,
          viewer: { role: 'player', playerId: p.id },
        });
      }
    }
    return list;
  }
}
