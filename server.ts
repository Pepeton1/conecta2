import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { Server as SocketIOServer } from 'socket.io';
import { getCategoryCounts, loadQuestionsFromCsv } from './server/questions.ts';
import { GameEngine, type CreateRoomInput } from './server/gameEngine.ts';
import type {
  ActionAck,
  ClientJoinAck,
  HostCreateAck,
} from './src/shared/types.ts';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);
const isProduction = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: true,
      credentials: true,
    },
    pingInterval: 15000,
    pingTimeout: 45000,
  });

  const questions = loadQuestionsFromCsv();
  const categoryCounts = getCategoryCounts(questions);
  console.log(`[Conectados] Cargadas ${questions.length} preguntas desde CSV.`);

  const engine = new GameEngine(questions, (roomCode) => {
    const targets = engine.getRoomSockets(roomCode);
    for (const target of targets) {
      const state = engine.getPublicStateForSocket(roomCode, target.viewer);
      if (state) {
        io.to(target.socketId).emit('room:state', state);
      }
    }
  });

  process.on('SIGTERM', () => {
    engine.dispose();
    process.exit(0);
  });
  process.on('SIGINT', () => {
    engine.dispose();
    process.exit(0);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      totalQuestions: questions.length,
      categoryCounts,
    });
  });

  app.get('/api/room/:code/exists', (req, res) => {
    const room = engine.getRoom(req.params.code);
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    res.json({
      exists: true,
      roomName: room.config.roomName,
      hasPassword: room.config.hasPassword,
      phase: room.phase,
    });
  });

  io.on('connection', (socket) => {
    let boundRoomCode: string | null = null;
    let boundRole: 'host' | 'player' | null = null;
    let boundPlayerId: string | null = null;
    let boundHostToken: string | null = null;

    socket.on(
      'host:create_room',
      (input: CreateRoomInput, ack?: (res: HostCreateAck) => void) => {
        try {
          if (boundRoomCode) socket.leave(boundRoomCode);
          const { room, hostToken } = engine.createRoom(socket.id, input ?? {});
          boundRoomCode = room.code;
          boundRole = 'host';
          boundPlayerId = null;
          boundHostToken = hostToken;
          socket.join(room.code);
          const state = engine.getPublicStateForSocket(room.code, { role: 'host' });
          if (state) socket.emit('room:state', state);
          ack?.({ ok: true, roomCode: room.code, hostToken });
        } catch (err) {
          ack?.({
            ok: false,
            error: err instanceof Error ? err.message : 'Error al crear sala.',
          });
        }
      }
    );

    socket.on(
      'host:reconnect',
      (
        payload: { roomCode: string; hostToken: string },
        ack?: (res: ActionAck) => void
      ) => {
        const res = engine.reconnectHost(
          payload.roomCode,
          payload.hostToken,
          socket.id
        );
        if (res.ok) {
          boundRoomCode = payload.roomCode.toUpperCase().trim();
          boundRole = 'host';
          boundHostToken = payload.hostToken;
          socket.join(boundRoomCode);
        }
        ack?.(res);
      }
    );

    socket.on('host:close_room', (ack?: (res: ActionAck) => void) => {
      if (!boundRoomCode || boundRole !== 'host' || !boundHostToken) {
        ack?.({ ok: false, error: 'No autorizado.' });
        return;
      }
      const code = boundRoomCode;
      const res = engine.closeRoomByHost(code, boundHostToken);
      if (res.ok) {
        io.to(code).emit('room:closed');
        io.in(code).socketsLeave(code);
        boundRoomCode = null;
        boundRole = null;
        boundHostToken = null;
      }
      ack?.(res);
    });

    socket.on('host:resume_paused', (ack?: (res: ActionAck) => void) => {
      if (!boundRoomCode || boundRole !== 'host' || !boundHostToken) {
        ack?.({ ok: false, error: 'No autorizado.' });
        return;
      }
      ack?.(engine.hostResumePaused(boundRoomCode, boundHostToken));
    });

    socket.on(
      'player:join_room',
      (
        payload: {
          roomCode: string;
          name: string;
          password?: string;
          sessionToken?: string;
          qrToken?: string;
        },
        ack?: (res: ClientJoinAck) => void
      ) => {
        const res = engine.joinPlayer(
          payload.roomCode,
          socket.id,
          payload.name,
          payload.password,
          payload.sessionToken,
          payload.qrToken
        );
        if (!res.ok || !res.player || !res.roomCode) {
          ack?.({ ok: false, error: res.error ?? 'No se pudo unir.' });
          return;
        }
        boundRoomCode = res.roomCode;
        boundRole = 'player';
        boundPlayerId = res.player.id;
        socket.join(res.roomCode);

        const state = engine.getPublicStateForSocket(res.roomCode, {
          role: 'player',
          playerId: res.player.id,
        });
        if (state) socket.emit('room:state', state);

        ack?.({
          ok: true,
          playerId: res.player.id,
          sessionToken: res.player.sessionToken,
          roomCode: res.roomCode,
        });
      }
    );

    socket.on('player:leave_room', (ack?: (res: ActionAck) => void) => {
      if (boundRoomCode && boundRole === 'player' && boundPlayerId) {
        engine.leavePlayer(boundRoomCode, boundPlayerId);
        socket.leave(boundRoomCode);
        boundRoomCode = null;
        boundRole = null;
        boundPlayerId = null;
      }
      ack?.({ ok: true });
    });

    socket.on(
      'player:select_slot',
      (
        payload: { teamId: string; slotIndex: 0 | 1 },
        ack?: (res: ActionAck) => void
      ) => {
        if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
          ack?.({ ok: false, error: 'Sesión no válida.' });
          return;
        }
        ack?.(
          engine.selectTeamSlot(
            boundRoomCode,
            boundPlayerId,
            payload.teamId,
            payload.slotIndex
          )
        );
      }
    );

    socket.on(
      'team:customize',
      (
        payload: { teamId: string; name?: string; paletteIndex?: number },
        ack?: (res: ActionAck) => void
      ) => {
        if (!boundRoomCode) {
          ack?.({ ok: false, error: 'Sin sala activa.' });
          return;
        }
        const actor =
          boundRole === 'host' ? 'HOST' : boundPlayerId ?? 'UNKNOWN';
        ack?.(
          engine.customizeTeam(
            boundRoomCode,
            actor,
            payload.teamId,
            payload.name,
            payload.paletteIndex
          )
        );
      }
    );

    socket.on(
      'host:update_config',
      (partial: Partial<CreateRoomInput>, ack?: (res: ActionAck) => void) => {
        if (!boundRoomCode || boundRole !== 'host' || !boundHostToken) {
          ack?.({ ok: false, error: 'Solo el anfitrión puede editar la sala.' });
          return;
        }
        ack?.(engine.updateLobbyConfig(boundRoomCode, boundHostToken, partial));
      }
    );

    socket.on(
      'host:kick_player',
      (payload: { playerId: string }, ack?: (res: ActionAck) => void) => {
        if (!boundRoomCode || boundRole !== 'host' || !boundHostToken) {
          ack?.({ ok: false, error: 'No autorizado.' });
          return;
        }
        ack?.(engine.kickPlayer(boundRoomCode, boundHostToken, payload.playerId));
      }
    );

    socket.on('host:start_match', (ack?: (res: ActionAck) => void) => {
      if (!boundRoomCode || boundRole !== 'host' || !boundHostToken) {
        ack?.({ ok: false, error: 'No autorizado.' });
        return;
      }
      ack?.(engine.hostStartMatch(boundRoomCode, boundHostToken));
    });

    socket.on(
      'pre:typing',
      (payload: { draft: string }) => {
        if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) return;
        engine.setPreTypingState(boundRoomCode, boundPlayerId, payload?.draft ?? '');
      }
    );

    socket.on('pre:swap_question', (ack?: (res: ActionAck) => void) => {
      if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
        ack?.({ ok: false, error: 'No autorizado.' });
        return;
      }
      ack?.(engine.swapPreQuestion(boundRoomCode, boundPlayerId));
    });

    socket.on(
      'pre:submit_answer',
      (payload: { answer: string }, ack?: (res: ActionAck) => void) => {
        if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
          ack?.({ ok: false, error: 'No autorizado.' });
          return;
        }
        ack?.(
          engine.submitPreAnswer(boundRoomCode, boundPlayerId, payload?.answer ?? '')
        );
      }
    );

    socket.on('turn:guesser_ready', (ack?: (res: ActionAck) => void) => {
      if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
        ack?.({ ok: false, error: 'No autorizado.' });
        return;
      }
      ack?.(engine.guesserReady(boundRoomCode, boundPlayerId));
    });

    socket.on(
      'turn:typing',
      (payload: { draft: string; isTyping: boolean }) => {
        if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) return;
        engine.setTypingState(
          boundRoomCode,
          boundPlayerId,
          payload.draft,
          payload.isTyping
        );
      }
    );

    socket.on('turn:double_down', (ack?: (res: ActionAck) => void) => {
      if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
        ack?.({ ok: false, error: 'No autorizado.' });
        return;
      }
      ack?.(engine.activateDoubleDown(boundRoomCode, boundPlayerId));
    });

    socket.on(
      'turn:mesa_bet',
      (
        payload: { bet: 'correct' | 'incorrect' },
        ack?: (res: ActionAck) => void
      ) => {
        if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
          ack?.({ ok: false, error: 'No autorizado.' });
          return;
        }
        ack?.(engine.placeMesaBet(boundRoomCode, boundPlayerId, payload.bet));
      }
    );

    socket.on('turn:request_hint', (ack?: (res: ActionAck) => void) => {
      if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
        ack?.({ ok: false, error: 'No autorizado.' });
        return;
      }
      ack?.(engine.requestHint(boundRoomCode, boundPlayerId));
    });

    socket.on(
      'turn:send_hint',
      (payload: { hint: string }, ack?: (res: ActionAck) => void) => {
        if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
          ack?.({ ok: false, error: 'No autorizado.' });
          return;
        }
        ack?.(engine.sendHint(boundRoomCode, boundPlayerId, payload.hint));
      }
    );

    socket.on(
      'turn:submit_guess',
      (payload: { guess: string }, ack?: (res: ActionAck) => void) => {
        if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
          ack?.({ ok: false, error: 'No autorizado.' });
          return;
        }
        ack?.(engine.submitGuess(boundRoomCode, boundPlayerId, payload.guess));
      }
    );

    socket.on(
      'turn:vote',
      (
        payload: { vote: 'correct' | 'incorrect' },
        ack?: (res: ActionAck) => void
      ) => {
        if (!boundRoomCode || boundRole !== 'player' || !boundPlayerId) {
          ack?.({ ok: false, error: 'No autorizado.' });
          return;
        }
        ack?.(engine.submitVote(boundRoomCode, boundPlayerId, payload.vote));
      }
    );

    socket.on(
      'host:resolve_voting',
      (
        payload: { verdict?: 'correct' | 'incorrect' },
        ack?: (res: ActionAck) => void
      ) => {
        if (!boundRoomCode || boundRole !== 'host' || !boundHostToken) {
          ack?.({ ok: false, error: 'No autorizado.' });
          return;
        }
        ack?.(
          engine.hostResolveVoting(boundRoomCode, boundHostToken, payload?.verdict)
        );
      }
    );

    socket.on('host:next_turn', (ack?: (res: ActionAck) => void) => {
      if (!boundRoomCode || boundRole !== 'host' || !boundHostToken) {
        ack?.({ ok: false, error: 'No autorizado.' });
        return;
      }
      ack?.(engine.hostNextTurn(boundRoomCode, boundHostToken));
    });

    socket.on(
      'host:rematch',
      (
        payload: { returnToLobby?: boolean },
        ack?: (res: ActionAck) => void
      ) => {
        if (!boundRoomCode || boundRole !== 'host' || !boundHostToken) {
          ack?.({ ok: false, error: 'No autorizado.' });
          return;
        }
        ack?.(
          engine.rematch(
            boundRoomCode,
            boundHostToken,
            Boolean(payload?.returnToLobby)
          )
        );
      }
    );

    socket.on('disconnect', () => {
      engine.handleDisconnect(socket.id);
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Conectados] Servidor activo en http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Conectados] Error fatal al iniciar:', err);
  process.exit(1);
});
