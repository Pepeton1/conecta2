import { useCallback, useEffect, useState } from 'react';
import type {
  ActionAck,
  ClientJoinAck,
  HostCreateAck,
  RoomStatePublic,
} from './shared/types';
import type { CreateRoomInput } from '../server/gameEngine';
import { getSocket } from './utils/socketClient';
import { soundEngine } from './utils/soundEngine';
import { useWakeLock } from './hooks/useWakeLock';
import { LandingView } from './components/LandingView';
import { HostView } from './components/HostView';
import { PlayerView } from './components/PlayerView';
import { RulesModal } from './components/RulesModal';
import { OfflineIndicator } from './components/PWAWidgets';

interface StoredSession {
  role: 'host' | 'player';
  roomCode: string;
  hostToken?: string;
  playerId?: string;
  sessionToken?: string;
  playerName?: string;
}

const SESSION_STORAGE_KEY = 'conectados_active_session_v2';

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

function saveStoredSession(session: StoredSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors
  }
}

function getInitialUrlJoinParams(): { code: string; qrToken: string } {
  if (typeof window === 'undefined') return { code: '', qrToken: '' };
  const params = new URLSearchParams(window.location.search);
  const code = (params.get('join') ?? params.get('room') ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 4);
  const qrToken = (params.get('k') ?? '').trim();
  return { code, qrToken };
}

export default function App() {
  const [roomState, setRoomState] = useState<RoomStatePublic | null>(null);
  const [session, setSession] = useState<StoredSession | null>(() =>
    readStoredSession()
  );
  const [socketConnected, setSocketConnected] = useState<boolean>(() =>
    getSocket().connected
  );
  const [serverReady, setServerReady] = useState(false);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  const { code: initialJoinCode, qrToken: initialQrToken } =
    getInitialUrlJoinParams();

  // Keep mobile/Smart TV screen awake while inside a room
  useWakeLock(Boolean(roomState));

  useEffect(() => {
    let active = true;
    const loadHealth = async () => {
      try {
        const res = await fetch('/api/health');
        if (!res.ok) throw new Error('Health check failed');
        const data = await res.json();
        if (active && data?.ok) {
          setCategoryCounts(data.categoryCounts ?? {});
          setServerReady(true);
        }
      } catch {
        if (active) {
          setTimeout(() => void loadHealth(), 2000);
        }
      }
    };
    void loadHealth();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const socket = getSocket();

    const attemptRejoinStoredSession = () => {
      const current = readStoredSession();
      if (!current) return;

      const { code: urlCode } = getInitialUrlJoinParams();
      if (urlCode && urlCode !== current.roomCode) {
        saveStoredSession(null);
        setSession(null);
        return;
      }

      if (current.role === 'host' && current.hostToken) {
        socket.emit(
          'host:reconnect',
          { roomCode: current.roomCode, hostToken: current.hostToken },
          (ack: ActionAck) => {
            if (!ack?.ok) {
              saveStoredSession(null);
              setSession(null);
              setRoomState(null);
            }
          }
        );
      } else if (current.role === 'player' && current.sessionToken) {
        socket.emit(
          'player:join_room',
          {
            roomCode: current.roomCode,
            name: current.playerName ?? 'Jugador',
            sessionToken: current.sessionToken,
          },
          (ack: ClientJoinAck) => {
            if (!ack?.ok) {
              saveStoredSession(null);
              setSession(null);
              setRoomState(null);
            }
          }
        );
      }
    };

    const handleRoomState = (nextState: RoomStatePublic) => {
      setRoomState(nextState);
      setErrorMsg(null);
    };

    const handleRoomClosed = () => {
      saveStoredSession(null);
      setSession(null);
      setRoomState(null);
      setErrorMsg(null);
      if (window.location.search) {
        window.history.replaceState({}, '', '/');
      }
    };

    const handleConnect = () => {
      setSocketConnected(true);
      setServerReady(true);
      attemptRejoinStoredSession();
    };

    const handleDisconnect = () => {
      setSocketConnected(false);
    };

    // Instant reconnection when mobile screen wakes up or network returns
    const handleWakeUp = () => {
      if (document.visibilityState === 'visible') {
        if (!socket.connected) {
          socket.connect();
        } else {
          attemptRejoinStoredSession();
        }
      }
    };

    socket.on('room:state', handleRoomState);
    socket.on('room:closed', handleRoomClosed);
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    document.addEventListener('visibilitychange', handleWakeUp);
    window.addEventListener('focus', handleWakeUp);
    window.addEventListener('online', handleWakeUp);

    if (socket.connected) {
      handleConnect();
    }

    return () => {
      socket.off('room:state', handleRoomState);
      socket.off('room:closed', handleRoomClosed);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      document.removeEventListener('visibilitychange', handleWakeUp);
      window.removeEventListener('focus', handleWakeUp);
      window.removeEventListener('online', handleWakeUp);
    };
  }, []);

  const handleCreateRoom = useCallback(async (config: CreateRoomInput) => {
    soundEngine.unlock();
    setBusy(true);
    setErrorMsg(null);
    const socket = getSocket();
    socket.emit('host:create_room', config, (ack: HostCreateAck) => {
      setBusy(false);
      if (!ack?.ok || !ack.roomCode || !ack.hostToken) {
        setErrorMsg(ack?.error ?? 'No se pudo crear la sala.');
        return;
      }
      const nextSession: StoredSession = {
        role: 'host',
        roomCode: ack.roomCode,
        hostToken: ack.hostToken,
      };
      saveStoredSession(nextSession);
      setSession(nextSession);
    });
  }, []);

  const handleJoinRoom = useCallback(
    async (payload: {
      roomCode: string;
      name: string;
      password?: string;
      qrToken?: string;
    }) => {
      setBusy(true);
      setErrorMsg(null);
      const socket = getSocket();
      socket.emit('player:join_room', payload, (ack: ClientJoinAck) => {
        setBusy(false);
        if (!ack?.ok || !ack.playerId || !ack.sessionToken || !ack.roomCode) {
          setErrorMsg(ack?.error ?? 'No se pudo entrar a la sala.');
          return;
        }
        const nextSession: StoredSession = {
          role: 'player',
          roomCode: ack.roomCode,
          playerId: ack.playerId,
          sessionToken: ack.sessionToken,
          playerName: payload.name,
        };
        saveStoredSession(nextSession);
        setSession(nextSession);

        if (window.location.search) {
          window.history.replaceState({}, '', '/');
        }
      });
    },
    []
  );

  const handleLeave = useCallback(() => {
    const socket = getSocket();
    socket.emit('player:leave_room', () => {
      saveStoredSession(null);
      setSession(null);
      setRoomState(null);
      setErrorMsg(null);
      if (window.location.search) {
        window.history.replaceState({}, '', '/');
      }
    });
  }, []);

  const handleCloseHostRoom = useCallback(() => {
    const socket = getSocket();
    socket.emit('host:close_room', () => {
      saveStoredSession(null);
      setSession(null);
      setRoomState(null);
      setErrorMsg(null);
    });
  }, []);

  const emitAck = useCallback((event: string, payload?: unknown) => {
    const socket = getSocket();
    if (payload !== undefined) {
      socket.emit(event, payload, (ack: ActionAck) => {
        if (ack && !ack.ok && ack.error) {
          setErrorMsg(ack.error);
        }
      });
    } else {
      socket.emit(event, (ack: ActionAck) => {
        if (ack && !ack.ok && ack.error) {
          setErrorMsg(ack.error);
        }
      });
    }
  }, []);

  return (
    <>
      {roomState && session?.role === 'host' && (
        <HostView
          room={roomState}
          socketConnected={socketConnected}
          errorMsg={errorMsg}
          onDismissError={() => setErrorMsg(null)}
          onUpdateConfig={(partial) => emitAck('host:update_config', partial)}
          onKickPlayer={(playerId) => emitAck('host:kick_player', { playerId })}
          onStartMatch={() => emitAck('host:start_match')}
          onResumePaused={() => emitAck('host:resume_paused')}
          onResolveVoting={(verdict) => emitAck('host:resolve_voting', { verdict })}
          onNextTurn={() => emitAck('host:next_turn')}
          onRematch={(returnToLobby) =>
            emitAck('host:rematch', { returnToLobby })
          }
          onOpenRules={() => setRulesOpen(true)}
          onCloseRoom={handleCloseHostRoom}
        />
      )}

      {roomState && session?.role === 'player' && session.playerId && (
        <PlayerView
          room={roomState}
          playerId={session.playerId}
          socketConnected={socketConnected}
          errorMsg={errorMsg}
          onDismissError={() => setErrorMsg(null)}
          onSelectSlot={(teamId, slotIndex) =>
            emitAck('player:select_slot', { teamId, slotIndex })
          }
          onCustomizeTeam={(teamId, name, paletteIndex) =>
            emitAck('team:customize', { teamId, name, paletteIndex })
          }
          onPreTyping={(draft) =>
            getSocket().emit('pre:typing', { draft })
          }
          onSwapPreQuestion={() => emitAck('pre:swap_question')}
          onSubmitPreAnswer={(answer) =>
            emitAck('pre:submit_answer', { answer })
          }
          onGuesserReady={() => emitAck('turn:guesser_ready')}
          onTyping={(draft, isTyping) =>
            getSocket().emit('turn:typing', { draft, isTyping })
          }
          onActivateDoubleDown={() => emitAck('turn:double_down')}
          onPlaceMesaBet={(bet) => emitAck('turn:mesa_bet', { bet })}
          onRequestHint={() => emitAck('turn:request_hint')}
          onSendHint={(hint) => emitAck('turn:send_hint', { hint })}
          onSubmitGuess={(guess) => emitAck('turn:submit_guess', { guess })}
          onSubmitVote={(vote) => emitAck('turn:vote', { vote })}
          onLeaveRoom={handleLeave}
        />
      )}

      {!roomState && (
        <LandingView
          initialJoinCode={initialJoinCode}
          initialQrToken={initialQrToken}
          socketConnected={socketConnected}
          serverReady={serverReady}
          categoryCounts={categoryCounts}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onOpenRules={() => setRulesOpen(true)}
          errorMsg={errorMsg}
          busy={busy}
        />
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <OfflineIndicator />
    </>
  );
}
