import React, { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  HelpCircle,
  Home,
  LogOut,
  Maximize2,
  Minimize2,
  PauseCircle,
  Play,
  RotateCcw,
  Trophy,
  UserX,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  PRESET_DEFINITIONS,
  type GamePresetId,
  type RoomStatePublic,
} from '../shared/types';
import type { CreateRoomInput } from '../../server/gameEngine';
import { soundEngine } from '../utils/soundEngine';
import { CountdownRing } from './CountdownRing';
import { ConnectionBadge } from './ConnectionBadge';
import { HelpTip } from './HelpTip';
import { PWAInstallButton } from './PWAWidgets';

interface HostViewProps {
  room: RoomStatePublic;
  socketConnected: boolean;
  errorMsg: string | null;
  onDismissError: () => void;
  onUpdateConfig: (partial: Partial<CreateRoomInput>) => void;
  onKickPlayer: (playerId: string) => void;
  onStartMatch: () => void;
  onResumePaused: () => void;
  onResolveVoting: (verdict?: 'correct' | 'incorrect') => void;
  onNextTurn: () => void;
  onRematch: (returnToLobby?: boolean) => void;
  onOpenRules: () => void;
  onCloseRoom: () => void;
}

export const HostView: React.FC<HostViewProps> = ({
  room,
  socketConnected,
  errorMsg,
  onDismissError,
  onUpdateConfig,
  onKickPlayer,
  onStartMatch,
  onResumePaused,
  onResolveVoting,
  onNextTurn,
  onRematch,
  onOpenRules,
  onCloseRoom,
}) => {
  const [muted, setMuted] = useState<boolean>(soundEngine.isMuted());
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [activeHelpId, setActiveHelpId] = useState<string | null>(null);

  const prevPlayersCountRef = useRef<number>(room.players.length);
  const prevPhaseRef = useRef<string>(room.phase);
  const prevTurnNumRef = useRef<number>(room.activeTurn?.turnNumber ?? 0);

  const joinUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const tokenParam = room.qrBypassToken
      ? `&k=${encodeURIComponent(room.qrBypassToken)}`
      : '';
    return `${window.location.origin}/?join=${room.code}${tokenParam}`;
  }, [room.code, room.qrBypassToken]);

  const playerMap = useMemo(() => {
    const map = new Map<string, (typeof room.players)[number]>();
    for (const p of room.players) map.set(p.id, p);
    return map;
  }, [room.players]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    soundEngine.unlock();
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore unsupported browsers
    }
  };

  const toggleMute = () => {
    soundEngine.unlock();
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  useEffect(() => {
    if (room.players.length > prevPlayersCountRef.current) {
      soundEngine.playPlayerJoin();
    }
    prevPlayersCountRef.current = room.players.length;
  }, [room.players.length]);

  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const nextPhase = room.phase;
    const turnNum = room.activeTurn?.turnNumber ?? 0;

    if (nextPhase !== prevPhase || turnNum !== prevTurnNumRef.current) {
      if (nextPhase === 'PRE_ANSWERING' || nextPhase === 'GUESSER_READY') {
        soundEngine.playTurnIntro();
      } else if (nextPhase === 'GUESSER_ANSWERING') {
        soundEngine.playLockIn();
      } else if (nextPhase === 'REVEAL_STAGE' || nextPhase === 'VOTING') {
        soundEngine.playRevealFlip();
      } else if (nextPhase === 'TURN_RESULT' && room.activeTurn?.outcome) {
        if (room.activeTurn.outcome.verdict === 'correct') {
          soundEngine.playCorrect();
          if (room.activeTurn.doubleDownActive || room.activeTurn.isFinalClimax) {
            void confetti({
              particleCount: 65,
              spread: 60,
              origin: { y: 0.65 },
            });
          }
        } else {
          soundEngine.playIncorrect();
        }
      } else if (nextPhase === 'GAME_OVER') {
        soundEngine.playVictory();
        void confetti({
          particleCount: 130,
          spread: 90,
          origin: { y: 0.55 },
        });
      }
    }

    prevPhaseRef.current = nextPhase;
    prevTurnNumRef.current = turnNum;
  }, [room.phase, room.activeTurn]);

  const copyJoinLink = async () => {
    soundEngine.unlock();
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  const stepSeconds = (current: number, dir: -1 | 1): number => {
    if (dir === 1) {
      if (current === 0) return 15;
      return Math.min(90, current + 15);
    }
    if (current <= 15) return 0;
    return current - 15;
  };

  const fullTeamsCount = room.teams.filter((t) => t.slots[0] && t.slots[1]).length;
  const unassignedPlayers = room.players.filter((p) => !p.teamId);

  const renderTopBar = () => (
    <header className="h-14 shrink-0 w-full border-b border-white/15 bg-black/10 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 h-full flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/images/logo-conectados.png"
            alt="Conectados"
            className="w-8 h-8 rounded-lg object-cover border border-white/30 shrink-0"
          />
          <span className="font-display text-lg sm:text-xl font-extrabold text-white whitespace-nowrap shrink-0">
            Conectados
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-white/80 hidden md:inline">Sala</span>
          <span className="font-mono-num text-base sm:text-lg font-bold tracking-[0.2em] text-slate-900 px-3 py-1 rounded-xl bg-white shadow-sm">
            {room.code}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={toggleMute}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
            title={muted ? 'Activar sonido' : 'Silenciar sonido'}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-red-200" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
            title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            aria-label="Pantalla completa"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
            title="Cómo jugar"
            aria-label="Cómo jugar"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {/* "Cerrar partida" button on top right of all screens EXCEPT Lobby and GAME_OVER */}
          {room.phase !== 'LOBBY' &&
            room.phase !== 'STARTING_COUNTDOWN' &&
            room.phase !== 'GAME_OVER' && (
              <button
                type="button"
                onClick={() => setConfirmExit(true)}
                className="min-h-[38px] px-3 rounded-xl bg-red-500/85 text-white hover:bg-red-500 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shadow-sm cursor-pointer"
                title="Cerrar partida para todos y volver al inicio"
                aria-label="Cerrar partida"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar partida</span>
              </button>
            )}

          <ConnectionBadge connected={socketConnected} variant="tv" />
        </div>
      </div>
    </header>
  );

  const renderErrorBanner = () =>
    errorMsg ? (
      <div
        role="alert"
        className="shrink-0 bg-red-50 border-b border-red-200 px-4 sm:px-8 py-2 text-xs sm:text-sm font-semibold text-red-700"
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="p-1 text-red-500 hover:text-red-800 cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    ) : null;

  const renderExitConfirmModal = () =>
    confirmExit ? (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
        <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-slate-800 shadow-2xl animate-card-reveal">
          <h3 className="font-display text-lg font-bold text-slate-900">
            ¿Cerrar partida?
          </h3>
          <p className="text-sm text-slate-600 mt-1.5">
            Todos los jugadores saldrán de la sala y volverán a la pantalla inicial en sus
            dispositivos.
          </p>
          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={() => setConfirmExit(false)}
              className="flex-1 min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Seguir jugando
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmExit(false);
                onCloseRoom();
              }}
              className="flex-1 min-h-[42px] rounded-xl bg-[#F25C54] text-sm font-bold text-white hover:bg-[#e14b43] cursor-pointer"
            >
              Cerrar partida
            </button>
          </div>
        </div>
      </div>
    ) : null;

  // LOBBY & AUTO-START COUNTDOWN
  if (room.phase === 'LOBBY' || room.phase === 'STARTING_COUNTDOWN') {
    const gridCols =
      room.teams.length <= 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : room.teams.length <= 4
          ? 'grid-cols-2'
          : 'grid-cols-2 xl:grid-cols-4';

    return (
      <div
        className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-slate-800"
        onClick={() => soundEngine.unlock()}
      >
        {renderTopBar()}
        {renderErrorBanner()}
        {renderExitConfirmModal()}

        <main className="flex-1 min-h-0 max-w-7xl w-full mx-auto px-4 sm:px-8 py-4 sm:py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch overflow-hidden">
          {/* Left Panel: Direct QR + Quick Settings */}
          <section className="lg:col-span-4 rounded-3xl bg-white/95 p-4 sm:p-5 shadow-2xl flex flex-col justify-between min-h-0">
            <div className="text-center space-y-1.5">
              <div className="text-xs font-bold text-indigo-700">
                Escanea con tu celular para entrar directo
              </div>
              <div className="inline-flex p-2 rounded-2xl bg-white border border-slate-200 shadow-sm">
                <QRCodeSVG value={joinUrl || room.code} size={132} />
              </div>
              <div>
                <div className="text-[11px] text-slate-500">
                  O ingresa manualmente el código
                </div>
                <div className="font-mono-num text-2xl sm:text-3xl font-extrabold tracking-[0.22em] text-slate-900">
                  {room.code}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 my-1.5">
              <button
                type="button"
                onClick={() => void copyJoinLink()}
                className="w-full min-h-[36px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Enlace copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    Copiar enlace directo
                  </>
                )}
              </button>

              <a
                href={`/?join=${room.code}&k=${encodeURIComponent(room.qrBypassToken ?? '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[34px] rounded-xl border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 transition-colors flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir mando de prueba en nueva pestaña
              </a>
            </div>

            <div className="pt-2.5 border-t border-slate-200 space-y-1.5 text-xs">
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-600 inline-flex items-center gap-1">
                    Parejas
                    <HelpTip
                      id="lobby-teams"
                      label="Parejas (1 a 8)"
                      explanation="Equipos de 2 jugadores. Con 1 pareja juegan en Modo Dúo; con 2+ vota la mesa."
                      activeId={activeHelpId}
                      onActiveChange={setActiveHelpId}
                      align="left"
                    />
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({ numTeams: Math.max(1, room.config.numTeams - 1) })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-mono-num font-bold w-4 text-center text-slate-900">
                      {room.config.numTeams}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({ numTeams: Math.min(8, room.config.numTeams + 1) })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-600 inline-flex items-center gap-1">
                    Rondas
                    <HelpTip
                      id="lobby-rounds"
                      label="Rondas (1 a 6)"
                      explanation="En cada ronda todos responden y adivinan una vez (2 turnos por pareja)."
                      activeId={activeHelpId}
                      onActiveChange={setActiveHelpId}
                      align="right"
                    />
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({ rounds: Math.max(1, room.config.rounds - 1) })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-mono-num font-bold w-4 text-center text-slate-900">
                      {room.config.rounds}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({ rounds: Math.min(6, room.config.rounds + 1) })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-600 inline-flex items-center gap-1">
                    Descartes
                    <HelpTip
                      id="lobby-swaps"
                      label="Descartes"
                      explanation="Preguntas que cada jugador puede cambiar al responder en secreto (0 a 5)."
                      activeId={activeHelpId}
                      onActiveChange={setActiveHelpId}
                      align="left"
                    />
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          swapsPerPlayer: Math.max(0, room.config.swapsPerPlayer - 1),
                        })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-mono-num font-bold w-4 text-center text-slate-900">
                      {room.config.swapsPerPlayer}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          swapsPerPlayer: Math.min(5, room.config.swapsPerPlayer + 1),
                        })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-600 inline-flex items-center gap-1">
                    T. Resp
                    <HelpTip
                      id="lobby-rev"
                      label="Tiempo de respuesta"
                      explanation="Segundos para responder en secreto al inicio. Con ∞ (0) no hay reloj."
                      activeId={activeHelpId}
                      onActiveChange={setActiveHelpId}
                      align="right"
                    />
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          revealerSeconds: stepSeconds(room.config.revealerSeconds, -1),
                        })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-mono-num font-bold w-6 text-center text-slate-900">
                      {room.config.revealerSeconds === 0
                        ? '∞'
                        : `${room.config.revealerSeconds}s`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          revealerSeconds: stepSeconds(room.config.revealerSeconds, 1),
                        })
                      }
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="font-semibold text-slate-600 inline-flex items-center gap-1">
                  T. Adivinar
                  <HelpTip
                    id="lobby-guess"
                    label="Tiempo para adivinar"
                    explanation="Segundos para adivinar la respuesta de tu pareja. Con ∞ (0) juegan sin límite."
                    activeId={activeHelpId}
                    onActiveChange={setActiveHelpId}
                    align="left"
                  />
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        guesserSeconds: stepSeconds(room.config.guesserSeconds, -1),
                      })
                    }
                    className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="font-mono-num font-bold w-8 text-center text-slate-900">
                    {room.config.guesserSeconds === 0
                      ? '∞'
                      : `${room.config.guesserSeconds}s`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        guesserSeconds: stepSeconds(room.config.guesserSeconds, 1),
                      })
                    }
                    className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 font-bold hover:bg-slate-100 cursor-pointer"
                  >
                    +
                  </button>
                </div>

                <select
                  aria-label="Mazo de preguntas"
                  value={room.config.preset}
                  onChange={(e) =>
                    onUpdateConfig({ preset: e.target.value as GamePresetId })
                  }
                  className="max-w-[140px] min-h-[32px] rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-800"
                >
                  {(Object.keys(PRESET_DEFINITIONS) as GamePresetId[]).map((id) => (
                    <option key={id} value={id}>
                      {PRESET_DEFINITIONS[id].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Right Panel: Teams Grid */}
          <section className="lg:col-span-8 rounded-3xl bg-white/95 p-5 sm:p-6 shadow-2xl flex flex-col min-h-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 shrink-0">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  Sala de espera
                </h1>
                <p className="text-xs sm:text-sm text-slate-500">
                  {room.phase === 'STARTING_COUNTDOWN'
                    ? '¡Equipos completos! Iniciando partida...'
                    : fullTeamsCount > 0 && fullTeamsCount < room.teams.length
                      ? `${fullTeamsCount} de ${room.teams.length} parejas completas · Ya puedes iniciar con las completas`
                      : `${fullTeamsCount} de ${room.teams.length} parejas completas`}
                </p>
              </div>

              <button
                type="button"
                disabled={fullTeamsCount === 0}
                onClick={() => {
                  soundEngine.unlock();
                  onStartMatch();
                }}
                className="min-h-[44px] rounded-xl bg-[#F25C54] px-5 py-2 text-sm font-bold text-white hover:bg-[#e14b43] disabled:opacity-40 transition-colors flex items-center gap-2 whitespace-nowrap shadow-md cursor-pointer"
              >
                <Play className="w-4 h-4" />
                {room.phase === 'STARTING_COUNTDOWN' ? 'Iniciar ya' : 'Iniciar partida'}
              </button>
            </div>

            {room.phase === 'STARTING_COUNTDOWN' && (
              <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-center justify-between gap-4 shrink-0 animate-card-reveal">
                <div>
                  <div className="font-display text-base font-bold text-amber-900">
                    ¡Todos conectados!
                  </div>
                  <div className="text-xs text-amber-800">
                    Preparen sus celulares, empezamos en segundos...
                  </div>
                </div>
                <CountdownRing
                  phaseEndsAt={room.countdownEndsAt}
                  totalSeconds={4}
                  size="sm"
                />
              </div>
            )}

            <div className={`flex-1 min-h-0 grid ${gridCols} gap-3 content-start`}>
              {room.teams.map((team) => {
                const p1 = team.slots[0] ? playerMap.get(team.slots[0]) : null;
                const p2 = team.slots[1] ? playerMap.get(team.slots[1]) : null;
                const ready = Boolean(p1 && p2);

                return (
                  <div
                    key={team.id}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between transition-colors ${
                      ready
                        ? 'border-emerald-300 bg-emerald-50/40'
                        : 'border-slate-200 bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base shrink-0">{team.emblem}</span>
                        <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 truncate">
                          {team.name}
                        </h3>
                      </div>
                      <span
                        className={`text-[11px] font-bold whitespace-nowrap ${
                          ready ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {ready ? 'Lista' : 'Esperando'}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {[p1, p2].map((player, slotIdx) => (
                        <div
                          key={slotIdx}
                          className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 flex items-center justify-between gap-2"
                        >
                          {player ? (
                            <>
                              <span className="font-semibold text-xs sm:text-sm text-slate-800 truncate">
                                {player.name}
                                {!player.connected && (
                                  <span className="text-amber-600 ml-1">(reconectando)</span>
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={() => onKickPlayer(player.id)}
                                className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                                title={`Quitar a ${player.name}`}
                              >
                                <UserX className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Jugador {slotIdx + 1} · Libre
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {unassignedPlayers.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-slate-200 text-xs text-slate-600 shrink-0 truncate">
                <strong>Sin equipo aún: </strong>
                {unassignedPlayers.map((p) => p.name).join(', ')}
              </div>
            )}
          </section>
        </main>
      </div>
    );
  }

  // PRE-ANSWERING PHASE (All players answering their round questions simultaneously on their phones)
  if (room.phase === 'PRE_ANSWERING' && room.preAnswering) {
    const progressByPlayer = new Map<string, (typeof room.preAnswering.progress)[number]>();
    for (const item of room.preAnswering.progress) {
      progressByPlayer.set(item.playerId, item);
    }
    const donePlayers = room.preAnswering.progress.filter((p) => p.done).length;
    const totalPlayers = room.preAnswering.progress.length;

    const gridCols =
      room.teams.length <= 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : room.teams.length <= 4
          ? 'grid-cols-2'
          : 'grid-cols-2 xl:grid-cols-4';

    return (
      <div className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-slate-800">
        {renderTopBar()}
        {renderErrorBanner()}
        {renderExitConfirmModal()}

        {room.pausedForPlayers.length > 0 && (
          <div className="shrink-0 bg-amber-100 border-b border-amber-300 px-4 sm:px-8 py-2">
            <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-amber-950 text-xs sm:text-sm">
              <div className="flex items-center gap-2 font-semibold">
                <PauseCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Esperando reconexión de{' '}
                  <strong>{room.pausedForPlayers.join(', ')}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={onResumePaused}
                className="rounded-lg bg-amber-900/10 hover:bg-amber-900/20 px-3 py-1 text-xs font-bold text-amber-950 cursor-pointer"
              >
                Continuar sin esperar
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 min-h-0 max-w-6xl w-full mx-auto px-4 sm:px-8 py-5 flex flex-col justify-center overflow-hidden">
          <div className="w-full h-full max-h-[640px] rounded-3xl bg-white/95 p-6 sm:p-8 shadow-2xl flex flex-col justify-between gap-5 animate-card-reveal overflow-hidden">
            <div className="text-center space-y-1.5 shrink-0">
              <div className="text-xs sm:text-sm font-bold text-indigo-700">
                Fase secreta previa · {room.preAnswering.totalRounds} ronda
                {room.preAnswering.totalRounds > 1 ? 's' : ''}
              </div>
              <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-slate-900">
                Todos responden en sus teléfonos
              </h1>
              <p className="text-xs sm:text-base text-slate-600 max-w-2xl mx-auto">
                Cada jugador responde en secreto las preguntas de sus rondas (y puede usar
                sus descartes). En cuanto todos terminen, arranca el juego.
              </p>
            </div>

            <div className={`flex-1 min-h-0 grid ${gridCols} gap-3.5 content-center`}>
              {room.teams.map((team) => (
                <div
                  key={team.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{team.emblem}</span>
                    <span className="font-display font-bold text-base text-slate-900 truncate">
                      {team.name}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {team.slots.map((pid) => {
                      if (!pid) return null;
                      const prog = progressByPlayer.get(pid);
                      if (!prog) return null;
                      return (
                        <div
                          key={pid}
                          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                            prog.done
                              ? 'border-emerald-300 bg-emerald-50'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {prog.name}
                          </span>
                          {prog.done ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 shrink-0">
                              <CheckCircle2 className="w-4 h-4" />
                              ¡Listo!
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-indigo-700 shrink-0">
                              <Clock className="w-3.5 h-3.5" />
                              {prog.answeredCount}/{prog.totalRounds}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="text-center text-xs sm:text-sm font-semibold text-slate-500 shrink-0">
              Progreso del grupo:{' '}
              <span className="font-mono-num text-slate-900 font-bold">
                {donePlayers} / {totalPlayers}
              </span>{' '}
              jugadores listos
            </div>
          </div>
        </main>
      </div>
    );
  }

  // GAME OVER PODIUM & AWARDS (includes Home button; no Cerrar sesión button in header)
  if (room.phase === 'GAME_OVER') {
    const sortedTeams = [...room.teams].sort((a, b) => b.score - a.score);
    const topScore = sortedTeams[0]?.score ?? 0;
    const winners = sortedTeams.filter((t) => t.score === topScore);

    return (
      <div className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-slate-800">
        {renderTopBar()}

        <main className="flex-1 min-h-0 max-w-6xl w-full mx-auto px-4 sm:px-8 py-4 sm:py-6 flex flex-col justify-between gap-4 overflow-hidden animate-card-reveal">
          <div className="text-center text-white space-y-1 shrink-0">
            <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-200">
              <Trophy className="w-4 h-4" />
              <span>¡Juego terminado!</span>
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold">
              {winners.length > 1
                ? `Empate: ${winners.map((w) => w.name).join(' & ')}`
                : `¡Gana ${winners[0]?.emblem ?? ''} ${winners[0]?.name ?? ''}!`}
            </h1>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <section className="lg:col-span-7 rounded-3xl bg-white/95 p-5 shadow-2xl flex flex-col min-h-0">
              <h2 className="font-display text-lg font-bold text-slate-900 mb-3 shrink-0">
                Puntuaciones finales
              </h2>
              <div className="flex-1 min-h-0 grid grid-cols-1 gap-2.5 content-start">
                {sortedTeams.slice(0, 6).map((team, idx) => {
                  const p1 = team.slots[0] ? playerMap.get(team.slots[0]) : null;
                  const p2 = team.slots[1] ? playerMap.get(team.slots[1]) : null;
                  return (
                    <div
                      key={team.id}
                      className={`rounded-2xl border px-4 py-2.5 flex items-center justify-between gap-3 ${
                        idx === 0
                          ? 'border-amber-300 bg-amber-50'
                          : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono-num text-base font-bold text-slate-400 w-6">
                          #{idx + 1}
                        </span>
                        <span className="text-xl">{team.emblem}</span>
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm sm:text-base text-slate-900 truncate">
                            {team.name}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {p1?.name ?? '—'} & {p2?.name ?? '—'} · {team.hits} aciertos
                          </div>
                        </div>
                      </div>
                      <div className="font-mono-num text-xl font-extrabold text-indigo-700 shrink-0">
                        {team.score} pts
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="lg:col-span-5 rounded-3xl bg-white/95 p-5 shadow-2xl flex flex-col justify-between min-h-0">
              <div className="min-h-0">
                <h2 className="font-display text-lg font-bold text-slate-900 mb-3">
                  Premios de la noche
                </h2>
                {room.awards.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    ¡Listos para la revancha!
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                    {room.awards.slice(0, 3).map((award) => (
                      <div
                        key={award.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                      >
                        <div className="text-[11px] font-bold text-[#F25C54]">
                          {award.title}
                        </div>
                        <div className="font-display text-base font-bold text-slate-900">
                          {award.winnerName}
                        </div>
                        <div className="text-xs text-slate-500">{award.detail}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onRematch(false)}
                  className="min-h-[44px] rounded-xl bg-[#F25C54] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#e14b43] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Revancha inmediata
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onRematch(true)}
                    className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Ajustar reglas
                  </button>
                  <button
                    type="button"
                    onClick={onCloseRoom}
                    className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Home className="w-3.5 h-3.5" />
                    Volver al inicio
                  </button>
                </div>
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  // ACTIVE TURN ARENA (GUESSER_READY, GUESSER_ANSWERING, REVEAL_STAGE, VOTING, TURN_RESULT)
  const turn = room.activeTurn!;
  const activeTeam = room.teams.find((t) => t.id === turn.teamId)!;
  const revealer = playerMap.get(turn.revealerId);
  const guesser = playerMap.get(turn.guesserId);
  const multiplier =
    (turn.isFinalClimax ? 2 : 1) * (turn.doubleDownActive ? 2 : 1);
  const potentialPts = turn.question.dificultad * multiplier;

  const eligibleVotersCount =
    room.teams.length === 1
      ? 1
      : room.players.filter(
          (p) => p.connected && p.teamId && p.teamId !== turn.teamId
        ).length;
  const votesCastCount = Object.keys(turn.votes).length;
  const correctVotes = Object.values(turn.votes).filter((v) => v === 'correct').length;
  const incorrectVotes = Object.values(turn.votes).filter((v) => v === 'incorrect').length;

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-slate-800">
      {renderTopBar()}
      {renderErrorBanner()}
      {renderExitConfirmModal()}

      {/* Compact Live Scoreboard Strip */}
      <div className="shrink-0 border-b border-white/15 bg-white/10 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-white/95 flex items-center gap-2">
            <span className="font-mono-num font-bold">
              Ronda {turn.roundNumber}/{turn.totalRounds}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              Turno {turn.turnNumber}/{turn.totalTurns}
            </span>
            {turn.isFinalClimax && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-amber-200">
                  Clímax Final (x2)
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {room.teams.map((t) => {
              const isActive = t.id === turn.teamId;
              return (
                <div
                  key={t.id}
                  className={`px-3 py-1 rounded-xl text-xs sm:text-sm flex items-center gap-1.5 transition-colors ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-sm font-bold'
                      : 'bg-white/15 text-white'
                  }`}
                >
                  <span>{t.emblem}</span>
                  <span className="truncate max-w-[100px]">{t.name}</span>
                  <span
                    className={`font-mono-num font-bold ${
                      isActive ? 'text-[#F25C54]' : 'text-amber-200'
                    }`}
                  >
                    {t.score}
                  </span>
                  {t.streak >= 2 && (
                    <span className="inline-flex items-center text-xs text-[#F25C54] font-bold">
                      <Flame className="w-3.5 h-3.5" />
                      {t.streak}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Pause-on-Disconnect Banner */}
      {room.pausedForPlayers.length > 0 && (
        <div className="shrink-0 bg-amber-100 border-b border-amber-300 px-4 sm:px-8 py-2">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-amber-950 text-xs sm:text-sm">
            <div className="flex items-center gap-2 font-semibold">
              <PauseCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Esperando reconexión de{' '}
                <strong>{room.pausedForPlayers.join(', ')}</strong> (el reloj está
                pausado)
              </span>
            </div>
            <button
              type="button"
              onClick={onResumePaused}
              className="rounded-lg bg-amber-900/10 hover:bg-amber-900/20 px-3 py-1 text-xs font-bold text-amber-950 cursor-pointer"
            >
              Continuar sin esperar
            </button>
          </div>
        </div>
      )}

      {/* Main Stage Card */}
      <main className="flex-1 min-h-0 max-w-6xl w-full mx-auto px-4 sm:px-8 py-4 sm:py-6 flex flex-col justify-center overflow-hidden">
        <div className="w-full h-full max-h-[640px] rounded-3xl bg-white/95 p-6 sm:p-8 shadow-2xl flex flex-col justify-between animate-fade-up overflow-hidden">
          {/* Turn Header */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 shrink-0">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-500">
                <span>{activeTeam.emblem}</span>
                <span className="font-bold text-slate-800">{activeTeam.name}</span>
                <span aria-hidden="true">·</span>
                <span>{turn.question.categoria}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num font-bold text-indigo-700">
                  Vale {potentialPts} pt{potentialPts > 1 ? 's' : ''}
                </span>
                {turn.doubleDownActive && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-[#F25C54]">Conexión Total x2</span>
                  </>
                )}
              </div>
              <div className="text-sm sm:text-lg text-slate-700 truncate">
                Respondió: <strong className="text-[#F25C54]">{revealer?.name}</strong>
                <span className="mx-2.5 text-slate-400" aria-hidden="true">
                  →
                </span>
                Adivina: <strong className="text-indigo-700">{guesser?.name}</strong>
              </div>
            </div>

            {room.phase === 'GUESSER_ANSWERING' && room.config.guesserSeconds > 0 && (
              <CountdownRing
                phaseEndsAt={turn.phaseEndsAt}
                pausedRemainingMs={turn.pausedRemainingMs}
                totalSeconds={room.config.guesserSeconds}
                enableAudio
                size="lg"
              />
            )}

            {room.phase === 'GUESSER_ANSWERING' && room.config.guesserSeconds === 0 && (
              <div className="text-xs sm:text-sm font-semibold text-slate-500 shrink-0">
                Sin límite de tiempo
              </div>
            )}
          </div>

          {/* Center Focal Content */}
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center py-4">
            {room.phase === 'GUESSER_READY' && (
              <div className="text-center space-y-4 max-w-2xl animate-card-reveal">
                <div className="text-4xl">{activeTeam.emblem}</div>
                <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-slate-900">
                  Turno de <span className="text-indigo-700">{guesser?.name}</span>
                </h2>
                <p className="text-sm sm:text-lg text-slate-600">
                  Adivinará qué respondió{' '}
                  <strong className="text-[#F25C54]">{revealer?.name}</strong> en esta
                  ronda.
                </p>
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50 px-6 py-4 text-sm sm:text-base font-bold text-indigo-900">
                  Esperando a que {guesser?.name} presione “Listo” en su celular para
                  revelar la pregunta...
                </div>
                {room.config.enableMesaBets && (
                  <div className="text-xs sm:text-sm text-slate-500">
                    Apuestas de la mesa recibidas:{' '}
                    <span className="font-mono-num font-bold text-slate-900">
                      {Object.keys(turn.mesaBets).length}
                    </span>
                  </div>
                )}
              </div>
            )}

            {room.phase === 'GUESSER_ANSWERING' && (
              <div className="text-center space-y-4 w-full animate-card-reveal">
                <h2
                  className="font-display font-extrabold text-slate-900 leading-tight mx-auto max-w-4xl"
                  style={{
                    fontSize: 'clamp(1.5rem, 3.2vw, 2.75rem)',
                    textWrap: 'balance',
                  }}
                >
                  {turn.question.texto}
                </h2>

                {turn.hintText && (
                  <div className="inline-block rounded-2xl border border-amber-300 bg-amber-50 px-5 py-2.5 animate-card-reveal">
                    <span className="text-xs font-bold text-amber-800 block">
                      Pista de {revealer?.name}
                    </span>
                    <span className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                      “{turn.hintText}”
                    </span>
                  </div>
                )}

                <p className="text-sm sm:text-base text-slate-500">
                  {turn.hintRequested && !turn.hintText
                    ? `${guesser?.name} pidió una pista. Esperando a ${revealer?.name}...`
                    : turn.guesserTyping
                      ? `${guesser?.name} está escribiendo su respuesta...`
                      : `${guesser?.name} está adivinando desde su celular.`}
                </p>
              </div>
            )}

            {(room.phase === 'REVEAL_STAGE' || room.phase === 'VOTING') && (
              <div className="w-full space-y-5">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 text-center line-clamp-2">
                  {turn.question.texto}
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 animate-card-reveal">
                    <div className="text-xs font-bold text-indigo-700 mb-1.5">
                      Adivino · {guesser?.name}
                    </div>
                    <div className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 break-words">
                      {turn.revealedGuesserAnswer ?? '—'}
                    </div>
                  </div>

                  <div
                    className={`rounded-2xl border p-5 transition-opacity duration-300 ${
                      turn.revealSubStage === 'both'
                        ? 'border-[#F25C54]/40 bg-[#F25C54]/10 animate-card-reveal opacity-100'
                        : 'border-slate-200 bg-slate-50 opacity-60'
                    }`}
                  >
                    <div className="text-xs font-bold text-[#F25C54] mb-1.5">
                      Respuesta real · {revealer?.name}
                    </div>
                    <div className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 break-words">
                      {turn.revealSubStage === 'both'
                        ? (turn.revealedRevealerAnswer ?? '—')
                        : 'Revelando...'}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {room.phase === 'TURN_RESULT' && turn.outcome && (
              <div className="w-full text-center space-y-4 animate-card-reveal">
                <div
                  className={`font-display text-3xl sm:text-5xl font-extrabold ${
                    turn.outcome.verdict === 'correct'
                      ? 'text-emerald-600'
                      : turn.outcome.verdict === 'timeout'
                        ? 'text-amber-600'
                        : 'text-red-600'
                  }`}
                >
                  {turn.outcome.verdict === 'correct'
                    ? `¡Conexión! +${turn.outcome.pointsDelta} pts`
                    : turn.outcome.verdict === 'timeout'
                      ? 'Tiempo agotado (0 pts)'
                      : `Fallo (${turn.outcome.pointsDelta} pts)`}
                </div>

                <p className="text-sm sm:text-base text-slate-600">{turn.outcome.reason}</p>

                {turn.revealedRevealerAnswer && (
                  <div className="max-w-2xl mx-auto grid grid-cols-2 gap-3 text-left">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <div className="text-xs text-indigo-700 font-bold">
                        {guesser?.name} dijo
                      </div>
                      <div className="text-base font-bold text-slate-900 mt-0.5 truncate">
                        {turn.revealedGuesserAnswer ?? '—'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <div className="text-xs text-[#F25C54] font-bold">
                        {revealer?.name} respondió
                      </div>
                      <div className="text-base font-bold text-slate-900 mt-0.5 truncate">
                        {turn.revealedRevealerAnswer}
                      </div>
                    </div>
                  </div>
                )}

                {turn.outcome.mesaWinners.length > 0 && (
                  <div className="text-xs sm:text-sm text-indigo-700 font-semibold">
                    Apuesta de la mesa (+1 pt): {turn.outcome.mesaWinners.join(', ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Action Footer inside Card */}
          {room.phase === 'VOTING' && (
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs sm:text-sm text-slate-600">
                {room.teams.length === 1 ? (
                  <span>
                    Modo Dúo: <strong>{revealer?.name}</strong> valida desde su celular.
                  </span>
                ) : (
                  <span>
                    Votos (requiere mayoría):{' '}
                    <strong className="font-mono-num text-slate-900">
                      {votesCastCount} / {eligibleVotersCount}
                    </strong>{' '}
                    ({correctVotes} Acierto · {incorrectVotes} Fallo)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onResolveVoting('correct')}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Dar Acierto
                </button>
                <button
                  type="button"
                  onClick={() => onResolveVoting('incorrect')}
                  className="min-h-[38px] px-3.5 rounded-xl bg-red-600 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                >
                  Dar Fallo
                </button>
              </div>
            </div>
          )}

          {room.phase === 'TURN_RESULT' && (
            <div className="pt-3 border-t border-slate-200 flex justify-center shrink-0">
              <button
                type="button"
                onClick={onNextTurn}
                className="min-h-[42px] rounded-xl bg-indigo-600 px-6 py-2 text-sm font-bold text-white hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                Siguiente turno
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
