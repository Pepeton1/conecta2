import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Lightbulb,
  LogOut,
  PauseCircle,
  Play,
  RefreshCw,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { TEAM_PALETTE, type RoomStatePublic } from '../shared/types';
import { CountdownRing } from './CountdownRing';
import { ConnectionBadge } from './ConnectionBadge';
import { PWAInstallButton } from './PWAWidgets';

interface PlayerViewProps {
  room: RoomStatePublic;
  playerId: string;
  socketConnected: boolean;
  errorMsg: string | null;
  onDismissError: () => void;
  onSelectSlot: (teamId: string, slotIndex: 0 | 1) => void;
  onCustomizeTeam: (teamId: string, name?: string, paletteIndex?: number) => void;
  onPreTyping: (draft: string) => void;
  onSwapPreQuestion: () => void;
  onSubmitPreAnswer: (answer: string) => void;
  onGuesserReady: () => void;
  onTyping: (draft: string, isTyping: boolean) => void;
  onActivateDoubleDown: () => void;
  onPlaceMesaBet: (bet: 'correct' | 'incorrect') => void;
  onRequestHint: () => void;
  onSendHint: (hint: string) => void;
  onSubmitGuess: (guess: string) => void;
  onSubmitVote: (vote: 'correct' | 'incorrect') => void;
  onLeaveRoom: () => void;
}

export const PlayerView: React.FC<PlayerViewProps> = ({
  room,
  playerId,
  socketConnected,
  errorMsg,
  onDismissError,
  onSelectSlot,
  onCustomizeTeam,
  onPreTyping,
  onSwapPreQuestion,
  onSubmitPreAnswer,
  onGuesserReady,
  onTyping,
  onActivateDoubleDown,
  onPlaceMesaBet,
  onRequestHint,
  onSendHint,
  onSubmitGuess,
  onSubmitVote,
  onLeaveRoom,
}) => {
  const me = room.players.find((p) => p.id === playerId);
  const myTeam = me?.teamId
    ? room.teams.find((t) => t.id === me.teamId) ?? null
    : null;

  const [teamNameDraft, setTeamNameDraft] = useState(myTeam?.name ?? '');
  const [teamSavedToast, setTeamSavedToast] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [preAnswerInput, setPreAnswerInput] = useState('');
  const [guesserInput, setGuesserInput] = useState('');
  const [hintInput, setHintInput] = useState('');

  const lastTurnRef = useRef<number>(0);
  const lastPreRoundRef = useRef<number>(0);
  const lastPreQuestionIdRef = useRef<number>(0);
  const lastPhaseRef = useRef<string>(room.phase);

  const playerMap = useMemo(() => {
    const m = new Map<string, (typeof room.players)[number]>();
    for (const p of room.players) m.set(p.id, p);
    return m;
  }, [room.players]);

  useEffect(() => {
    if (myTeam) {
      setTeamNameDraft(myTeam.name);
    }
  }, [myTeam?.id, myTeam?.name]);

  // Clear pre-answering input when moving to next round or swapping question
  useEffect(() => {
    const preRound = room.preAnswering?.myCurrentRound ?? 0;
    const preQId = room.preAnswering?.myQuestion?.id ?? 0;
    if (
      preRound !== lastPreRoundRef.current ||
      preQId !== lastPreQuestionIdRef.current
    ) {
      lastPreRoundRef.current = preRound;
      lastPreQuestionIdRef.current = preQId;
      setPreAnswerInput('');
    }
  }, [room.preAnswering?.myCurrentRound, room.preAnswering?.myQuestion?.id]);

  useEffect(() => {
    const turnNum = room.activeTurn?.turnNumber ?? 0;
    if (turnNum !== lastTurnRef.current) {
      lastTurnRef.current = turnNum;
      setGuesserInput('');
      setHintInput('');
    }

    if (room.phase !== lastPhaseRef.current) {
      const isRev = room.activeTurn?.revealerId === playerId;
      const isGuess = room.activeTurn?.guesserId === playerId;
      const shouldVibrate =
        room.phase === 'PRE_ANSWERING' ||
        (room.phase === 'GUESSER_READY' && isGuess) ||
        (room.phase === 'GUESSER_ANSWERING' && isGuess) ||
        (room.phase === 'VOTING' &&
          room.activeTurn &&
          (room.teams.length === 1
            ? isRev
            : myTeam?.id !== room.activeTurn.teamId));
      if (shouldVibrate && typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(60);
      }
    }
    lastPhaseRef.current = room.phase;
  }, [room.phase, room.activeTurn, playerId, myTeam?.id, room.teams.length]);

  const isMatchActive =
    room.phase !== 'LOBBY' &&
    room.phase !== 'STARTING_COUNTDOWN' &&
    room.phase !== 'GAME_OVER';

  const handleExitClick = () => {
    if (isMatchActive) {
      setConfirmLeave(true);
    } else {
      onLeaveRoom();
    }
  };

  const renderHeader = () => (
    <>
      <header className="h-13 shrink-0 border-b border-white/15 bg-black/10 backdrop-blur-md px-3.5 flex items-center justify-between gap-2 text-white">
        <div className="flex items-center gap-2 min-w-0">
          {myTeam ? (
            <span className="text-base shrink-0">{myTeam.emblem}</span>
          ) : (
            <img
              src="/images/logo-conectados.png"
              alt="Conectados"
              className="w-7 h-7 rounded-lg object-cover border border-white/30 shrink-0"
            />
          )}
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold truncate">
              {me?.name ?? 'Jugador'}
            </div>
            {myTeam && (
              <div className="text-[11px] text-white/80 truncate">
                {myTeam.name} ·{' '}
                <span className="font-mono-num font-bold">{myTeam.score} pts</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton compact />
          <ConnectionBadge connected={socketConnected} variant="mobile" />
          <span className="font-mono-num text-xs font-bold tracking-widest text-slate-900 px-2 py-1 rounded-lg bg-white shadow-sm">
            {room.code}
          </span>
          <button
            type="button"
            onClick={handleExitClick}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            aria-label="Salir de la sala"
            title="Salir de la sala"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="shrink-0 bg-red-50 border-b border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700 flex items-center justify-between gap-2"
        >
          <span className="truncate">{errorMsg}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="p-1 text-red-500 hover:text-red-800 shrink-0 cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {confirmLeave && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-xs rounded-2xl bg-white p-5 text-slate-800 shadow-2xl animate-card-reveal">
            <h3 className="font-display text-base font-bold text-slate-900">
              ¿Salir de la partida?
            </h3>
            <p className="text-xs text-slate-600 mt-1.5">
              Si sales ahora, el juego se pausará para el resto mientras te vuelves a conectar.
            </p>
            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="flex-1 min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Quedarme
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLeave(false);
                  onLeaveRoom();
                }}
                className="flex-1 min-h-[40px] rounded-xl bg-[#F25C54] text-xs font-bold text-white cursor-pointer"
              >
                Salir
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // LOBBY & COUNTDOWN
  if (room.phase === 'LOBBY' || room.phase === 'STARTING_COUNTDOWN') {
    const useTwoColumns = room.teams.length > 4;

    return (
      <div className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-slate-800">
        {renderHeader()}

        <main className="flex-1 min-h-0 max-w-xl w-full mx-auto px-3.5 py-3 flex flex-col gap-3 overflow-hidden">
          {room.phase === 'STARTING_COUNTDOWN' && (
            <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0 animate-card-reveal">
              <div>
                <div className="font-display text-sm font-bold text-amber-900">
                  ¡Todos listos!
                </div>
                <div className="text-xs text-amber-800">
                  Comenzamos en segundos...
                </div>
              </div>
              <CountdownRing
                phaseEndsAt={room.countdownEndsAt}
                totalSeconds={4}
                size="sm"
              />
            </div>
          )}

          <div className="text-white shrink-0">
            <h1 className="font-display text-xl font-extrabold">
              {myTeam ? '¡Ya estás en equipo!' : 'Elige tu pareja'}
            </h1>
            <p className="text-xs text-white/85">
              {!myTeam
                ? 'Toca un espacio libre para sentarte con tu compañero.'
                : myTeam.slots[0] && myTeam.slots[1]
                  ? 'Tu pareja está completa. Esperando a que comience la partida...'
                  : 'Esperando a que tu compañero ocupe el otro lugar de tu pareja.'}
            </p>
          </div>

          {myTeam && (
            <section className="rounded-2xl bg-white/95 p-3 shadow-lg space-y-2 shrink-0">
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={22}
                  value={teamNameDraft}
                  onChange={(e) => setTeamNameDraft(e.target.value)}
                  placeholder="Nombre del equipo"
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs sm:text-sm text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => {
                    onCustomizeTeam(myTeam.id, teamNameDraft);
                    setTeamSavedToast(true);
                    setTimeout(() => setTeamSavedToast(false), 1800);
                  }}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold text-white whitespace-nowrap cursor-pointer transition-colors ${
                    teamSavedToast ? 'bg-emerald-600' : 'bg-[#F25C54]'
                  }`}
                >
                  {teamSavedToast ? '✓ Guardado' : 'Guardar'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-1">
                {TEAM_PALETTE.map((pal, idx) => (
                  <button
                    key={pal.name}
                    type="button"
                    onClick={() => onCustomizeTeam(myTeam.id, undefined, idx)}
                    className={`h-8 w-8 rounded-lg border flex items-center justify-center text-sm cursor-pointer shrink-0 ${
                      myTeam.emblem === pal.emblem
                        ? 'border-indigo-500 bg-indigo-50'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                    title={pal.name}
                  >
                    {pal.emblem}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section
            className={`flex-1 min-h-0 grid ${
              useTwoColumns ? 'grid-cols-2 gap-2' : 'grid-cols-1 gap-2.5'
            } content-start overflow-hidden`}
          >
            {room.teams.map((team) => {
              const p1 = team.slots[0] ? playerMap.get(team.slots[0]) : null;
              const p2 = team.slots[1] ? playerMap.get(team.slots[1]) : null;

              return (
                <div
                  key={team.id}
                  className="rounded-2xl bg-white/95 p-3 shadow-md space-y-2"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm">{team.emblem}</span>
                      <span className="font-display font-bold text-xs sm:text-sm text-slate-900 truncate">
                        {team.name}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
                      {(p1 ? 1 : 0) + (p2 ? 1 : 0)}/2
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {([0, 1] as const).map((slotIdx) => {
                      const occ = slotIdx === 0 ? p1 : p2;
                      const isMe = occ?.id === playerId;
                      return (
                        <button
                          key={slotIdx}
                          type="button"
                          disabled={Boolean(occ && !isMe)}
                          onClick={() => onSelectSlot(team.id, slotIdx)}
                          className={`min-h-[42px] rounded-xl border px-2 py-1.5 text-[11px] sm:text-xs font-bold truncate transition-colors cursor-pointer ${
                            isMe
                              ? 'border-[#F25C54] bg-[#F25C54] text-white'
                              : occ
                                ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                                : 'border-dashed border-indigo-300 bg-indigo-50/60 text-indigo-700 hover:bg-indigo-100'
                          }`}
                        >
                          {isMe
                            ? `${occ!.name} (Tú)`
                            : occ
                              ? occ.name
                              : `Unirme J${slotIdx + 1}`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>
        </main>
      </div>
    );
  }

  // PRE-ANSWERING PHASE (Every player answers Round 1 -> Round 2 -> ... with optional discards)
  if (room.phase === 'PRE_ANSWERING' && room.preAnswering) {
    const pre = room.preAnswering;
    const isFinalPreRound = pre.myCurrentRound === pre.totalRounds;
    const pendingPlayers = pre.progress.filter((p) => !p.done);

    return (
      <div className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-slate-800">
        {renderHeader()}

        <main className="flex-1 min-h-0 max-w-lg w-full mx-auto px-3.5 py-3 flex flex-col gap-3 overflow-hidden">
          {!pre.myDone && pre.myQuestion ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!preAnswerInput.trim()) return;
                onSubmitPreAnswer(preAnswerInput);
              }}
              className="flex-1 min-h-0 flex flex-col gap-2.5"
            >
              {/* Banner */}
              <div className="rounded-2xl bg-white/95 px-4 py-2.5 shadow-md flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-500 truncate">
                    Ronda {pre.myCurrentRound}/{pre.totalRounds} · {pre.myQuestion.categoria} ·{' '}
                    <span className="font-mono-num text-indigo-700 font-bold">
                      {pre.myQuestion.dificultad} pt{pre.myQuestion.dificultad > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="font-display font-extrabold text-sm sm:text-base text-slate-900 mt-0.5 truncate">
                    Responde en secreto
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    Responde sobre ti; luego tu pareja intentará adivinarlo
                  </div>
                </div>

                {room.config.revealerSeconds > 0 && (
                  <CountdownRing
                    phaseEndsAt={pre.myPhaseEndsAt}
                    pausedRemainingMs={pre.myPausedRemainingMs}
                    totalSeconds={room.config.revealerSeconds}
                    size="sm"
                  />
                )}
              </div>

              {/* Secret Question Card (prominent, takes main space) + Discard button */}
              <div className="flex-1 min-h-0 rounded-2xl bg-white/95 p-4 sm:p-5 shadow-lg flex flex-col justify-between gap-2 overflow-hidden">
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-bold text-[#F25C54]">
                    Tu pregunta · Ronda {pre.myCurrentRound}
                  </span>
                  {me && me.swapsRemaining > 0 && (
                    <button
                      type="button"
                      onClick={onSwapPreQuestion}
                      className="min-h-[34px] rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100 flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Descartar ({me.swapsRemaining})
                    </button>
                  )}
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto flex items-center justify-center py-1">
                  <p className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug text-center">
                    {pre.myQuestion.texto}
                  </p>
                </div>
              </div>

              <textarea
                id="pre-answer-input"
                maxLength={160}
                rows={2}
                required
                value={preAnswerInput}
                onChange={(e) => {
                  setPreAnswerInput(e.target.value);
                  onPreTyping(e.target.value);
                }}
                placeholder="Escribe tu respuesta corta (en secreto)..."
                className="w-full h-20 shrink-0 rounded-2xl border border-white/60 bg-white/95 p-3 text-base text-slate-900 placeholder:text-slate-400 shadow-lg focus:outline-none resize-none"
              />

              <button
                type="submit"
                disabled={!preAnswerInput.trim()}
                className="w-full min-h-[50px] shrink-0 rounded-2xl bg-[#F25C54] px-5 py-3 text-base font-bold text-white hover:bg-[#e14b43] disabled:opacity-50 flex items-center justify-center gap-2 shadow-xl cursor-pointer"
              >
                <Send className="w-5 h-5" />
                {isFinalPreRound ? 'Finalizar respuestas' : 'Guardar y siguiente pregunta'}
              </button>
            </form>
          ) : (
            <div className="flex-1 rounded-3xl bg-white/95 p-6 shadow-2xl flex flex-col justify-center items-center text-center gap-4 animate-card-reveal">
              <CheckCircle2 className="w-14 h-14 text-emerald-600" />
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-extrabold text-slate-900">
                  ¡Respuestas listas!
                </h2>
                <p className="text-sm text-slate-600">
                  Esperando a que los demás terminen sus preguntas para arrancar el juego.
                </p>
              </div>
              {pendingPlayers.length > 0 && (
                <div className="w-full space-y-1.5 pt-2 border-t border-slate-200 text-left">
                  {pendingPlayers.map((p) => (
                    <div
                      key={p.playerId}
                      className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    >
                      <span className="font-semibold text-slate-800">{p.name}</span>
                      <span className="font-mono-num font-bold text-indigo-700">
                        {p.answeredCount}/{p.totalRounds}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    );
  }

  // GAME OVER
  if (room.phase === 'GAME_OVER') {
    const sorted = [...room.teams].sort((a, b) => b.score - a.score);
    const rank = myTeam ? sorted.findIndex((t) => t.id === myTeam.id) + 1 : null;

    return (
      <div className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-slate-800">
        {renderHeader()}
        <main className="flex-1 min-h-0 max-w-lg w-full mx-auto px-4 py-5 flex flex-col justify-center gap-4 animate-card-reveal">
          <div className="rounded-3xl bg-white/95 p-6 text-center space-y-2.5 shadow-2xl">
            <Trophy className="w-10 h-10 text-amber-500 mx-auto" />
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              {rank === 1 ? '¡Campeones de la noche!' : 'Partida terminada'}
            </h1>
            {myTeam && (
              <p className="text-sm text-slate-600">
                {myTeam.emblem} {myTeam.name} quedó en{' '}
                <strong className="font-mono-num text-indigo-700">#{rank}</strong> con{' '}
                <strong className="font-mono-num text-slate-900">{myTeam.score} pts</strong>.
              </p>
            )}
          </div>

          {me && (
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl bg-white/95 p-3 shadow-md">
                <div className="font-mono-num text-2xl font-extrabold text-emerald-600">
                  {me.personalHits}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">Aciertos</div>
              </div>
              <div className="rounded-2xl bg-white/95 p-3 shadow-md">
                <div className="font-mono-num text-2xl font-extrabold text-amber-600">
                  {me.mesaPoints}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">Pts Mesa</div>
              </div>
              <div className="rounded-2xl bg-white/95 p-3 shadow-md">
                <div className="font-mono-num text-2xl font-extrabold text-indigo-600">
                  {me.fastestGuessMs ? `${(me.fastestGuessMs / 1000).toFixed(1)}s` : '—'}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">Más rápida</div>
              </div>
            </div>
          )}

          <p className="text-center text-xs text-white/90 font-medium">
            El anfitrión puede lanzar una revancha desde la pantalla principal.
          </p>
        </main>
      </div>
    );
  }

  // ACTIVE TURN
  const turn = room.activeTurn!;
  const activeTeam = room.teams.find((t) => t.id === turn.teamId)!;
  const revealer = playerMap.get(turn.revealerId);
  const guesser = playerMap.get(turn.guesserId);
  const isRevealer = turn.revealerId === playerId;
  const isGuesser = turn.guesserId === playerId;
  const isActiveTeam = myTeam?.id === turn.teamId;
  const myMesaBet = turn.mesaBets[playerId];
  const myVote = turn.votes[playerId];

  const canVote =
    room.phase === 'VOTING' &&
    (room.teams.length === 1 ? isRevealer : Boolean(myTeam && !isActiveTeam));

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-slate-800">
      {renderHeader()}

      {room.pausedForPlayers.length > 0 && (
        <div className="shrink-0 bg-amber-100 border-b border-amber-300 px-3.5 py-1.5 text-xs font-semibold text-amber-950 flex items-center gap-1.5 justify-center">
          <PauseCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span className="truncate">
            En pausa · Esperando a {room.pausedForPlayers.join(', ')}
          </span>
        </div>
      )}

      <main className="flex-1 min-h-0 max-w-lg w-full mx-auto px-3.5 py-3 flex flex-col gap-3 overflow-hidden">
        {/* Turn Context Banner */}
        <div className="rounded-2xl bg-white/95 px-4 py-3 shadow-md flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-500 truncate">
              Ronda {turn.roundNumber}/{turn.totalRounds} · {turn.question.categoria} ·{' '}
              <span className="font-mono-num text-indigo-700 font-bold">
                {turn.question.dificultad} pt{turn.question.dificultad > 1 ? 's' : ''}
              </span>
            </div>
            <div className="font-display font-extrabold text-sm sm:text-base text-slate-900 mt-0.5 truncate">
              {isGuesser
                ? 'Tu rol: Adivino'
                : isRevealer
                  ? 'Tu pareja adivina tu respuesta'
                  : `Juega ${activeTeam.emblem} ${activeTeam.name}`}
            </div>
          </div>

          {room.phase === 'GUESSER_ANSWERING' && room.config.guesserSeconds > 0 && (
            <CountdownRing
              phaseEndsAt={turn.phaseEndsAt}
              pausedRemainingMs={turn.pausedRemainingMs}
              totalSeconds={room.config.guesserSeconds}
              size="sm"
            />
          )}
        </div>

        {/* GUESSER_READY SCREEN */}
        {room.phase === 'GUESSER_READY' && isGuesser && (
          <div className="flex-1 flex flex-col justify-between gap-3 animate-card-reveal">
            <div className="rounded-3xl bg-white/95 p-6 shadow-2xl text-center space-y-3 my-auto">
              <div className="text-4xl">{activeTeam.emblem}</div>
              <h2 className="font-display text-2xl font-extrabold text-slate-900">
                ¡Tu turno de adivinar!
              </h2>
              <p className="text-sm text-slate-600">
                ¿Qué respondió <strong className="text-[#F25C54]">{revealer?.name}</strong>?
                Cuando presiones <strong>Listo</strong>, la pregunta aparecerá en la
                pantalla principal
                {room.config.guesserSeconds > 0
                  ? ` y empezará la cuenta de ${room.config.guesserSeconds}s.`
                  : '.'}
              </p>
            </div>

            <div className="space-y-2.5 shrink-0">
              {room.config.enableDoubleDown &&
                myTeam?.doubleDownAvailable &&
                !turn.doubleDownActive && (
                  <button
                    type="button"
                    onClick={onActivateDoubleDown}
                    className="w-full min-h-[48px] rounded-2xl bg-amber-400 px-5 py-2.5 text-slate-950 hover:bg-amber-300 flex flex-col items-center justify-center shadow-lg cursor-pointer"
                  >
                    <span className="text-sm font-extrabold flex items-center gap-1.5">
                      <Zap className="w-4 h-4" />
                      Activar Conexión Total (x2)
                    </span>
                    <span className="text-[11px] font-semibold text-amber-950/80">
                      1 uso por pareja · Duplica puntos del turno antes de ver la pregunta
                    </span>
                  </button>
                )}

              {turn.doubleDownActive && (
                <div className="rounded-2xl bg-amber-100 border border-amber-300 p-3 text-center text-xs font-bold text-amber-950">
                  Ficha Conexión Total x2 activada para este turno
                </div>
              )}

              <button
                type="button"
                onClick={onGuesserReady}
                className="w-full min-h-[56px] rounded-2xl bg-indigo-600 px-5 py-3.5 text-base font-extrabold text-white hover:bg-indigo-700 flex items-center justify-center gap-2 shadow-xl cursor-pointer"
              >
                <Play className="w-5 h-5" />
                ¡Listo! Mostrar pregunta
              </button>
            </div>
          </div>
        )}

        {room.phase === 'GUESSER_READY' && isRevealer && (
          <div className="flex-1 rounded-3xl bg-white/95 p-6 shadow-2xl flex flex-col items-center justify-center text-center space-y-3 animate-card-reveal">
            <div className="text-4xl">{activeTeam.emblem}</div>
            <h2 className="font-display text-2xl font-extrabold text-slate-900">
              ¡Prepárate!
            </h2>
            <p className="text-sm text-slate-600">
              Es el turno de <strong>{guesser?.name}</strong> para adivinar tu respuesta
              de la Ronda {turn.roundNumber}. Esperando a que dé Listo...
            </p>
          </div>
        )}

        {/* GUESSER ANSWERING */}
        {room.phase === 'GUESSER_ANSWERING' && isGuesser && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!guesserInput.trim()) return;
              onSubmitGuess(guesserInput);
            }}
            className="flex-1 min-h-0 flex flex-col gap-2.5"
          >
            <div className="flex-1 min-h-0 rounded-2xl bg-white/95 p-4 sm:p-5 shadow-lg flex flex-col justify-between gap-2 overflow-hidden">
              <div className="text-xs font-bold text-indigo-700 shrink-0">
                ¿Qué respondió {revealer?.name}?
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto flex items-center justify-center py-1">
                <p className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug text-center">
                  {turn.question.texto}
                </p>
              </div>
              {turn.hintText && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs sm:text-sm text-amber-950 shrink-0">
                  Pista de {revealer?.name}: <strong>“{turn.hintText}”</strong>
                </div>
              )}
            </div>

            <textarea
              maxLength={160}
              rows={2}
              required
              autoFocus
              value={guesserInput}
              onChange={(e) => {
                setGuesserInput(e.target.value);
                onTyping(e.target.value, e.target.value.trim().length > 0);
              }}
              placeholder={`Escribe tu respuesta para ${revealer?.name}...`}
              className="w-full h-20 shrink-0 rounded-2xl border border-white/60 bg-white/95 p-3 text-base text-slate-900 placeholder:text-slate-400 shadow-lg focus:outline-none resize-none"
            />

            <div className="space-y-2 shrink-0">
              {room.config.enableHints &&
                me &&
                me.hintsRemaining > 0 &&
                !turn.hintRequested && (
                  <button
                    type="button"
                    onClick={onRequestHint}
                    className="w-full min-h-[42px] rounded-xl bg-white/90 px-4 py-2 text-xs sm:text-sm font-bold text-amber-700 hover:bg-white flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Lightbulb className="w-4 h-4" />
                    {room.config.guesserSeconds > 0
                      ? `Pedir Pista (+10s · ${me.hintsRemaining} disponible)`
                      : `Pedir Pista (${me.hintsRemaining} disponible)`}
                  </button>
                )}

              {turn.hintRequested && !turn.hintText && (
                <div className="text-center text-xs font-semibold text-white">
                  Esperando pista de {revealer?.name}...
                </div>
              )}

              <button
                type="submit"
                disabled={!guesserInput.trim()}
                className="w-full min-h-[50px] rounded-2xl bg-indigo-600 px-5 py-3 text-base font-bold text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2 shadow-xl cursor-pointer"
              >
                <Send className="w-5 h-5" />
                Enviar Respuesta
              </button>
            </div>
          </form>
        )}

        {room.phase === 'GUESSER_ANSWERING' && isRevealer && (
          <div className="flex-1 flex flex-col gap-3">
            <div className="rounded-2xl bg-white/95 p-5 shadow-lg space-y-2">
              <div className="text-xs font-semibold text-slate-500">
                Tu respuesta guardada
              </div>
              <div className="font-display text-xl font-extrabold text-slate-900">
                “{turn.revealedRevealerAnswer ?? '—'}”
              </div>
              <p className="text-xs sm:text-sm text-slate-600">
                {guesser?.name} está intentando adivinarla ahora. ¡Silencio y cara de póker!
              </p>
            </div>

            {turn.hintRequested && !turn.hintText && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSendHint(hintInput);
                }}
                className="rounded-2xl bg-amber-50 border border-amber-300 p-4 shadow-lg space-y-2.5 animate-card-reveal"
              >
                <div className="text-sm font-bold text-amber-900">
                  ¡{guesser?.name} pidió una pista!
                </div>
                <input
                  type="text"
                  maxLength={35}
                  required
                  value={hintInput}
                  onChange={(e) => setHintInput(e.target.value)}
                  placeholder="Envía 1 o 2 palabras..."
                  className="w-full min-h-[44px] rounded-xl border border-amber-300 bg-white px-3 text-sm text-slate-900"
                />
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-amber-500 text-sm font-bold text-slate-950 cursor-pointer"
                >
                  Enviar Pista
                </button>
              </form>
            )}
          </div>
        )}

        {/* SPECTATORS MESA BETTING */}
        {(room.phase === 'GUESSER_READY' || room.phase === 'GUESSER_ANSWERING') &&
          !isActiveTeam && (
            <div className="flex-1 flex flex-col justify-between gap-3">
              <div className="rounded-2xl bg-white/95 p-4 shadow-lg space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">En juego</div>
                <p className="font-display text-base sm:text-lg font-bold text-slate-900">
                  {room.phase === 'GUESSER_ANSWERING'
                    ? turn.question.texto
                    : `Siguiente turno: ${guesser?.name} adivina para ${revealer?.name}`}
                </p>
              </div>

              {room.config.enableMesaBets ? (
                <div className="rounded-2xl bg-white/95 p-4 shadow-lg space-y-2.5 mt-auto">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">
                      Apuesta de la mesa (+1 pt)
                    </span>
                    {myMesaBet && (
                      <span className="text-xs text-emerald-700 font-bold">
                        Listo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    ¿Crees que {guesser?.name} acertará?
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onPlaceMesaBet('correct')}
                      className={`min-h-[50px] rounded-xl border font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        myMesaBet === 'correct'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      <Flame className="w-4 h-4" />
                      Conectan
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlaceMesaBet('incorrect')}
                      className={`min-h-[50px] rounded-xl border font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        myMesaBet === 'incorrect'
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'border-red-200 bg-red-50 text-red-700'
                      }`}
                    >
                      Fallan
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-white/90 p-5 text-center text-sm text-slate-600">
                  Miren la pantalla principal para seguir el turno de {activeTeam.name}.
                </div>
              )}
            </div>
          )}

        {/* REVEAL & VOTING */}
        {(room.phase === 'REVEAL_STAGE' || room.phase === 'VOTING') && (
          <div className="flex-1 min-h-0 flex flex-col gap-3">
            <div className="rounded-2xl bg-white/95 p-4 shadow-lg space-y-2.5">
              <div className="text-sm font-bold text-slate-900 line-clamp-2">
                {turn.question.texto}
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div>
                  <div className="text-[11px] font-bold text-indigo-700">
                    {guesser?.name} (Adivino)
                  </div>
                  <div className="text-base font-extrabold text-slate-900">
                    {turn.revealedGuesserAnswer ?? '—'}
                  </div>
                </div>
                {turn.revealSubStage === 'both' && (
                  <div className="pt-2 border-t border-slate-200 animate-card-reveal">
                    <div className="text-[11px] font-bold text-[#F25C54]">
                      {revealer?.name} (Real)
                    </div>
                    <div className="text-base font-extrabold text-slate-900">
                      {turn.revealedRevealerAnswer ?? '—'}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {canVote ? (
              <div className="mt-auto space-y-2">
                <div className="text-center text-xs sm:text-sm font-bold text-white">
                  {room.teams.length === 1
                    ? '¿Acertó tu pareja?'
                    : '¿Coinciden? La mayoría decide'}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onSubmitVote('correct')}
                    className={`min-h-[58px] rounded-2xl border font-extrabold text-base flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-colors ${
                      myVote === 'correct'
                        ? 'border-emerald-700 bg-emerald-600 text-white'
                        : 'border-white bg-white text-emerald-700'
                    }`}
                  >
                    <ThumbsUp className="w-5 h-5" />
                    Acierto
                  </button>
                  <button
                    type="button"
                    onClick={() => onSubmitVote('incorrect')}
                    className={`min-h-[58px] rounded-2xl border font-extrabold text-base flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-colors ${
                      myVote === 'incorrect'
                        ? 'border-red-700 bg-red-600 text-white'
                        : 'border-white bg-white text-red-600'
                    }`}
                  >
                    <ThumbsDown className="w-5 h-5" />
                    Fallo
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-auto rounded-2xl bg-white/95 p-4 text-center text-sm font-semibold text-slate-700 shadow-md">
                {room.phase === 'REVEAL_STAGE'
                  ? 'Revelando respuestas en pantalla...'
                  : room.teams.length === 1
                    ? `${revealer?.name} está confirmando si acertaste...`
                    : 'Las demás parejas están votando si coincidieron...'}
              </div>
            )}
          </div>
        )}

        {/* TURN RESULT */}
        {room.phase === 'TURN_RESULT' && turn.outcome && (
          <div className="flex-1 rounded-3xl bg-white/95 p-6 shadow-2xl flex flex-col justify-center items-center text-center gap-3 animate-card-reveal">
            <CheckCircle2
              className={`w-12 h-12 ${
                turn.outcome.verdict === 'correct'
                  ? 'text-emerald-600'
                  : 'text-red-500'
              }`}
            />
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              {turn.outcome.verdict === 'correct'
                ? `¡Acierto! +${turn.outcome.pointsDelta} pts`
                : turn.outcome.verdict === 'timeout'
                  ? 'Tiempo agotado'
                  : `Fallo (${turn.outcome.pointsDelta} pts)`}
            </h2>
            <p className="text-sm text-slate-600">{turn.outcome.reason}</p>
            {myMesaBet && (
              <div
                className={`text-sm font-bold ${
                  myMesaBet === turn.outcome.verdict
                    ? 'text-emerald-700'
                    : 'text-slate-500'
                }`}
              >
                {myMesaBet === turn.outcome.verdict
                  ? '¡Ganaste +1 punto por tu apuesta!'
                  : 'Tu apuesta no acertó esta vez.'}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
