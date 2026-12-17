import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  HelpCircle,
  Home,
  Maximize2,
  Minimize2,
  Monitor,
  QrCode,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import {
  PRESET_DEFINITIONS,
  type FailPenaltyMode,
  type GamePresetId,
  type QuestionCategory,
} from '../shared/types';
import type { CreateRoomInput } from '../../server/gameEngine';
import { ConnectionBadge } from './ConnectionBadge';
import { HelpTip } from './HelpTip';
import { PWAInstallButton } from './PWAWidgets';

interface LandingViewProps {
  initialJoinCode?: string;
  initialQrToken?: string;
  socketConnected: boolean;
  serverReady: boolean;
  categoryCounts: Record<string, number>;
  onCreateRoom: (config: CreateRoomInput) => Promise<void>;
  onJoinRoom: (payload: {
    roomCode: string;
    name: string;
    password?: string;
    qrToken?: string;
  }) => Promise<void>;
  onOpenRules: () => void;
  errorMsg: string | null;
  busy: boolean;
}

const ALL_CATEGORIES: QuestionCategory[] = [
  'Rompehielos/Divertidas',
  'Nostálgicas',
  'Profundas/Románticas',
  'Hipotéticas/Imaginativas',
  'Intimas/Picantes',
];

const HOME_BOARD_URL = 'https://pepeton1.github.io/ficha_tablero/';

type LandingScreen = 'home' | 'host_setup' | 'join_manual' | 'qr_join';

export const LandingView: React.FC<LandingViewProps> = ({
  initialJoinCode = '',
  initialQrToken = '',
  socketConnected,
  serverReady,
  categoryCounts,
  onCreateRoom,
  onJoinRoom,
  onOpenRules,
  errorMsg,
  busy,
}) => {
  const hasQrEntry = Boolean(initialJoinCode.trim());
  const [screen, setScreen] = useState<LandingScreen>(
    hasQrEntry ? 'qr_join' : 'home'
  );
  const [selectedChoice, setSelectedChoice] = useState<'host' | 'join'>('host');
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Join state
  const [roomCode, setRoomCode] = useState(initialJoinCode.toUpperCase());
  const [qrToken] = useState(initialQrToken);
  const [playerName, setPlayerName] = useState('');

  // Host setup state
  const [preset, setPreset] = useState<GamePresetId>('parejas');
  const [categories, setCategories] = useState<QuestionCategory[]>(
    PRESET_DEFINITIONS.parejas.categories
  );
  const [difficulties, setDifficulties] = useState<Array<1 | 2 | 3>>([1, 2, 3]);
  const [numTeams, setNumTeams] = useState(2);
  const [rounds, setRounds] = useState(2);
  const [revealerSeconds, setRevealerSeconds] = useState(45);
  const [guesserSeconds, setGuesserSeconds] = useState(30);
  const [swapsPerPlayer, setSwapsPerPlayer] = useState(3);
  const [failPenalty, setFailPenalty] = useState<FailPenaltyMode>('minus_one');
  const [finalClimaxDouble, setFinalClimaxDouble] = useState(true);
  const [enableMesaBets, setEnableMesaBets] = useState(true);
  const [enableDoubleDown, setEnableDoubleDown] = useState(true);
  const [enableHints, setEnableHints] = useState(true);
  const [autoStartWhenFull, setAutoStartWhenFull] = useState(true);
  const [showAdvancedModal, setShowAdvancedModal] = useState(false);
  const [activeHelpId, setActiveHelpId] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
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

  const handlePresetChange = (nextPreset: GamePresetId) => {
    setPreset(nextPreset);
    if (nextPreset !== 'personalizado') {
      setCategories([...PRESET_DEFINITIONS[nextPreset].categories]);
    }
  };

  const toggleCategory = (cat: QuestionCategory) => {
    setPreset('personalizado');
    setCategories((prev) => {
      if (prev.includes(cat)) {
        return prev.length > 1 ? prev.filter((c) => c !== cat) : prev;
      }
      return [...prev, cat];
    });
  };

  const toggleDifficulty = (d: 1 | 2 | 3) => {
    setDifficulties((prev) => {
      if (prev.includes(d)) {
        return prev.length > 1 ? prev.filter((x) => x !== d) : prev;
      }
      return [...prev, d].sort() as Array<1 | 2 | 3>;
    });
  };

  const handleSecondsInput = (raw: string, setter: (n: number) => void) => {
    if (raw === '') {
      setter(0);
      return;
    }
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return;
    setter(Math.max(0, Math.min(120, parsed)));
  };

  const handleSubmitJoin = (e: React.FormEvent) => {
    e.preventDefault();
    void onJoinRoom({
      roomCode: roomCode.trim().toUpperCase(),
      name: playerName.trim(),
      qrToken: screen === 'qr_join' && qrToken ? qrToken : undefined,
    });
  };

  const handleSubmitHost = (e: React.FormEvent) => {
    e.preventDefault();
    void onCreateRoom({
      preset,
      categories,
      difficulties,
      numTeams,
      rounds,
      revealerSeconds,
      guesserSeconds,
      swapsPerPlayer,
      failPenalty,
      finalClimaxDouble,
      enableMesaBets,
      enableDoubleDown,
      enableHints,
      autoStartWhenFull,
    });
  };

  // Top Bar: Left Home link to pepeton1.github.io/ficha_tablero/, Right "Cómo jugar" (+ install/fullscreen/ws badge)
  // No game title and no mobile/TV buttons in top bar.
  const renderTopBar = () => (
    <header className="h-14 shrink-0 w-full border-b border-white/15 bg-black/10 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 h-full flex items-center justify-between gap-4">
        <a
          href={HOME_BOARD_URL}
          className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          title="Volver al tablero de juegos"
          aria-label="Inicio"
        >
          <Home className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Inicio</span>
        </a>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="hidden sm:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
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
            className="min-h-[40px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span>Cómo jugar</span>
          </button>
          <ConnectionBadge connected={socketConnected} variant="tv" />
        </div>
      </div>
    </header>
  );

  // QR Direct Entry View: ultra-focused player identification ONLY (no Create / Join tabs or extra buttons)
  if (screen === 'qr_join') {
    return (
      <div className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-white">
        {renderTopBar()}

        <main className="flex-1 min-h-0 w-full max-w-md mx-auto px-4 py-6 flex flex-col items-center justify-center overflow-hidden">
          <div className="w-full rounded-3xl bg-white/95 text-slate-800 p-6 shadow-2xl border border-white/60 space-y-5 animate-card-reveal">
            <div className="flex flex-col items-center text-center gap-3">
              {!logoError ? (
                <img
                  src="/images/logo-conectados.png"
                  alt="Logo Conectados"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-20 h-20 rounded-2xl object-cover shadow-lg border border-slate-200"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-2xl font-display font-bold">
                  C2
                </div>
              )}

              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                  <QrCode className="w-4 h-4" />
                  <span>
                    Sala <span className="font-mono-num tracking-widest">{roomCode}</span>
                  </span>
                </div>
                <h1 className="font-display text-2xl font-extrabold text-slate-900">
                  Identifícate para jugar
                </h1>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-red-700"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmitJoin} className="space-y-4">
              <div>
                <label
                  htmlFor="qr-player-name"
                  className="block text-sm font-semibold text-slate-700 mb-1.5"
                >
                  Tu nombre o apodo
                </label>
                <input
                  id="qr-player-name"
                  type="text"
                  maxLength={20}
                  required
                  autoFocus
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Ej: Sofía"
                  className="w-full min-h-[50px] rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#F25C54] focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy || !serverReady}
                className="w-full min-h-[52px] rounded-xl bg-[#F25C54] px-5 py-3 text-base font-bold text-white hover:bg-[#e14b43] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <span>{busy ? 'Entrando...' : 'Entrar a la Sala'}</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden conectados-bg text-white">
      {renderTopBar()}

      <main className="flex-1 min-h-0 max-w-6xl w-full mx-auto px-4 sm:px-8 py-4 sm:py-6 flex flex-col lg:grid lg:grid-cols-12 gap-5 lg:gap-10 items-center justify-center overflow-hidden">
        {/* Left: Logo on top + descriptive texts below */}
        <section className="lg:col-span-5 flex flex-col items-center lg:items-start text-center lg:text-left gap-3 sm:gap-4 shrink-0">
          {!logoError ? (
            <img
              src="/images/logo-conectados.png"
              alt="Logo Conectados"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-20 h-20 sm:w-28 sm:h-28 lg:w-32 lg:h-32 rounded-3xl object-cover shadow-2xl border-2 border-white/40 shrink-0"
            />
          ) : (
            <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-3xl bg-white/20 border border-white/30 flex items-center justify-center text-3xl font-display font-bold">
              C2
            </div>
          )}

          <div className="space-y-1.5 sm:space-y-2.5">
            <div className="text-xs sm:text-sm font-semibold text-white/90">
              El desafío de las parejas
            </div>

            <h1
              className="font-display font-extrabold tracking-tight text-white leading-[1.08]"
              style={{
                fontSize: 'clamp(1.65rem, 3.2vw, 2.85rem)',
                textWrap: 'balance',
              }}
            >
              El juego que revela cuánto se conocen
            </h1>

            <p className="text-sm sm:text-base text-white/90 leading-relaxed max-w-md">
              Juega sin necesidad de registros o cuentas, totalmente gratis.
            </p>
          </div>

          {!serverReady && (
            <div className="rounded-xl bg-white/20 border border-white/30 px-3.5 py-2 text-xs font-medium text-white">
              Conectando con el servidor de juego...
            </div>
          )}
        </section>

        {/* Right Column: Pantalla 1 (Only 2 buttons, 1st preselected) OR Pantalla 2 (Host Setup) OR Manual Join */}
        <section className="lg:col-span-7 w-full max-w-xl lg:max-w-none flex flex-col min-h-0">
          {screen === 'home' && (
            <div className="rounded-3xl bg-white/95 text-slate-800 p-5 sm:p-8 shadow-2xl border border-white/60 flex flex-col gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  ¿Cómo quieres entrar?
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  Elige si estás frente a la pantalla principal o con tu celular en mano.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3.5">
                <button
                  type="button"
                  autoFocus
                  onMouseEnter={() => setSelectedChoice('host')}
                  onFocus={() => setSelectedChoice('host')}
                  onClick={() => {
                    setSelectedChoice('host');
                    setScreen('host_setup');
                  }}
                  className={`w-full min-h-[76px] rounded-2xl border-2 px-5 py-4 text-left transition-all flex items-center justify-between gap-4 cursor-pointer ${
                    selectedChoice === 'host'
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-xl scale-[1.01]'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                        selectedChoice === 'host'
                          ? 'bg-white/20 text-white'
                          : 'bg-indigo-100 text-indigo-700'
                      }`}
                    >
                      <Monitor className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-base sm:text-lg font-extrabold">
                        Crear partida (Smart TV)
                      </div>
                      <div
                        className={`text-xs sm:text-sm ${
                          selectedChoice === 'host' ? 'text-indigo-100' : 'text-slate-500'
                        }`}
                      >
                        Configura las rondas y muestra el código QR en pantalla
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 shrink-0" />
                </button>

                <button
                  type="button"
                  onMouseEnter={() => setSelectedChoice('join')}
                  onFocus={() => setSelectedChoice('join')}
                  onClick={() => {
                    setSelectedChoice('join');
                    setScreen('join_manual');
                  }}
                  className={`w-full min-h-[76px] rounded-2xl border-2 px-5 py-4 text-left transition-all flex items-center justify-between gap-4 cursor-pointer ${
                    selectedChoice === 'join'
                      ? 'border-[#F25C54] bg-[#F25C54] text-white shadow-xl scale-[1.01]'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-[#F25C54]/50'
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                        selectedChoice === 'join'
                          ? 'bg-white/20 text-white'
                          : 'bg-[#F25C54]/15 text-[#F25C54]'
                      }`}
                    >
                      <Smartphone className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-base sm:text-lg font-extrabold">
                        Unirse a Partida (Móvil)
                      </div>
                      <div
                        className={`text-xs sm:text-sm ${
                          selectedChoice === 'join' ? 'text-rose-100' : 'text-slate-500'
                        }`}
                      >
                        Ingresa el código de 4 letras para jugar desde tu teléfono
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 shrink-0" />
                </button>
              </div>
            </div>
          )}

          {screen === 'host_setup' && (
            <div className="rounded-3xl bg-white/95 text-slate-800 p-4 sm:p-6 shadow-2xl border border-white/60 flex flex-col animate-card-reveal">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200">
                <button
                  type="button"
                  onClick={() => setScreen('home')}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Volver</span>
                </button>
                <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                  Configurar partida
                </h2>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs sm:text-sm font-medium text-red-700"
                >
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleSubmitHost} className="space-y-3.5">
                {/* Presets */}
                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <span className="text-xs font-semibold text-slate-700">
                      Modo de preguntas
                    </span>
                    <HelpTip
                      id="setup-preset"
                      label="Modo de preguntas"
                      explanation="Define el estilo de las preguntas (amigos, parejas, sin filtro +18 o personalizado). Puedes cambiarlo luego antes de iniciar."
                      activeId={activeHelpId}
                      onActiveChange={setActiveHelpId}
                      align="left"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(PRESET_DEFINITIONS) as GamePresetId[]).map((id) => {
                      const item = PRESET_DEFINITIONS[id];
                      const active = preset === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handlePresetChange(id)}
                          className={`text-left rounded-xl border px-3 py-2 transition-colors cursor-pointer ${
                            active
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-950'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <div className="text-xs sm:text-sm font-bold">{item.label}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {item.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5 Numeric Parameters: Parejas, Rondas, Seg. Resp, Seg. Adiv, Descartes */}
                <div className="grid grid-cols-5 gap-2">
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label
                        htmlFor="num-teams"
                        className="text-[11px] font-semibold text-slate-600 truncate"
                      >
                        Parejas
                      </label>
                      <HelpTip
                        id="setup-teams"
                        label="Parejas (1 a 8)"
                        explanation="Cantidad de equipos de 2 personas. Con 1 pareja juegan en Modo Dúo (tu pareja valida tus aciertos); con 2 o más vota el resto de la mesa."
                        activeId={activeHelpId}
                        onActiveChange={setActiveHelpId}
                        align="left"
                      />
                    </div>
                    <input
                      id="num-teams"
                      type="number"
                      min={1}
                      max={8}
                      value={numTeams}
                      onChange={(e) =>
                        setNumTeams(Math.max(1, Math.min(8, Number(e.target.value) || 1)))
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-2 font-mono-num text-sm font-bold text-center text-slate-900"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label
                        htmlFor="num-rounds"
                        className="text-[11px] font-semibold text-slate-600 truncate"
                      >
                        Rondas
                      </label>
                      <HelpTip
                        id="setup-rounds"
                        label="Rondas (1 a 6)"
                        explanation="En cada ronda todos responden una pregunta en secreto y luego intentan adivinar la de su pareja. 1 ronda = 2 turnos por pareja."
                        activeId={activeHelpId}
                        onActiveChange={setActiveHelpId}
                        align="left"
                      />
                    </div>
                    <input
                      id="num-rounds"
                      type="number"
                      min={1}
                      max={6}
                      value={rounds}
                      onChange={(e) =>
                        setRounds(Math.max(1, Math.min(6, Number(e.target.value) || 1)))
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-2 font-mono-num text-sm font-bold text-center text-slate-900"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label
                        htmlFor="rev-sec"
                        className="text-[11px] font-semibold text-slate-600 truncate"
                      >
                        Seg. Resp.
                      </label>
                      <HelpTip
                        id="setup-rev-sec"
                        label="Tiempo para responder"
                        explanation="Segundos máximos para responder en secreto al inicio. Si pones 0, juegan sin reloj ni límite de tiempo."
                        activeId={activeHelpId}
                        onActiveChange={setActiveHelpId}
                        align="center"
                      />
                    </div>
                    <input
                      id="rev-sec"
                      type="number"
                      min={0}
                      max={120}
                      step={5}
                      value={revealerSeconds}
                      onChange={(e) =>
                        handleSecondsInput(e.target.value, setRevealerSeconds)
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-2 font-mono-num text-sm font-bold text-center text-slate-900"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label
                        htmlFor="guess-sec"
                        className="text-[11px] font-semibold text-slate-600 truncate"
                      >
                        Seg. Adiv.
                      </label>
                      <HelpTip
                        id="setup-guess-sec"
                        label="Tiempo para adivinar"
                        explanation="Segundos que tiene el Adivino para escribir qué respondió su pareja. Si pones 0, no hay reloj ni contador."
                        activeId={activeHelpId}
                        onActiveChange={setActiveHelpId}
                        align="right"
                      />
                    </div>
                    <input
                      id="guess-sec"
                      type="number"
                      min={0}
                      max={120}
                      step={5}
                      value={guesserSeconds}
                      onChange={(e) =>
                        handleSecondsInput(e.target.value, setGuesserSeconds)
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-2 font-mono-num text-sm font-bold text-center text-slate-900"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label
                        htmlFor="swaps-per-player"
                        className="text-[11px] font-semibold text-slate-600 truncate"
                      >
                        Descartes
                      </label>
                      <HelpTip
                        id="setup-swaps"
                        label="Descartes por jugador"
                        explanation="Preguntas que cada jugador puede cambiar por otra nueva durante la fase secreta si alguna no le convence (0 a 5)."
                        activeId={activeHelpId}
                        onActiveChange={setActiveHelpId}
                        align="right"
                      />
                    </div>
                    <input
                      id="swaps-per-player"
                      type="number"
                      min={0}
                      max={5}
                      value={swapsPerPlayer}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') setSwapsPerPlayer(0);
                        else {
                          const parsed = Number.parseInt(raw, 10);
                          if (!Number.isNaN(parsed)) {
                            setSwapsPerPlayer(Math.max(0, Math.min(5, parsed)));
                          }
                        }
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-2 font-mono-num text-sm font-bold text-center text-slate-900"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono-num">
                    {numTeams * 2} jugadores · {numTeams * 2 * rounds} turnos ·{' '}
                    {swapsPerPlayer} descarte{swapsPerPlayer === 1 ? '' : 's'}
                    {(revealerSeconds === 0 || guesserSeconds === 0) && ' · 0 = Sin reloj'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedModal(true)}
                    className="inline-flex items-center gap-1.5 text-indigo-600 hover:underline font-semibold cursor-pointer py-1"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Reglas y categorías
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={busy || !serverReady}
                  className="w-full min-h-[48px] rounded-xl bg-indigo-600 px-5 py-3 text-sm sm:text-base font-bold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 shadow-md cursor-pointer"
                >
                  <span>{busy ? 'Creando sala...' : 'Crear Sala en Pantalla'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {screen === 'join_manual' && (
            <div className="rounded-3xl bg-white/95 text-slate-800 p-5 sm:p-6 shadow-2xl border border-white/60 flex flex-col animate-card-reveal">
              <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-200">
                <button
                  type="button"
                  onClick={() => setScreen('home')}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Volver</span>
                </button>
                <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                  Unirse a Partida
                </h2>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-red-700"
                >
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleSubmitJoin} className="space-y-4">
                <div>
                  <label
                    htmlFor="join-room-code"
                    className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1"
                  >
                    Código de sala (4 letras)
                  </label>
                  <input
                    id="join-room-code"
                    type="text"
                    maxLength={4}
                    required
                    autoFocus
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="K7MP"
                    className="w-full min-h-[50px] rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 font-mono-num text-2xl font-bold tracking-[0.25em] text-center text-slate-900 uppercase placeholder:text-slate-400 focus:border-[#F25C54] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="join-player-name"
                    className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1"
                  >
                    Tu nombre o apodo
                  </label>
                  <input
                    id="join-player-name"
                    type="text"
                    maxLength={20}
                    required
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Ej: Sofía"
                    className="w-full min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:border-[#F25C54] focus:bg-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy || !serverReady}
                  className="w-full min-h-[50px] rounded-xl bg-[#F25C54] px-5 py-3 text-sm sm:text-base font-bold text-white hover:bg-[#e14b43] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 shadow-md cursor-pointer"
                >
                  <span>{busy ? 'Entrando...' : 'Entrar a la Sala'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}
        </section>
      </main>

      {/* Advanced Settings Modal (keeps home/setup screen zero-scroll!) */}
      {showAdvancedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg max-h-[85dvh] overflow-y-auto rounded-2xl bg-white p-6 text-slate-800 shadow-2xl animate-card-reveal space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Reglas y categorías avanzadas
              </h2>
              <button
                type="button"
                onClick={() => setShowAdvancedModal(false)}
                className="p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Cerrar ajustes"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-600 mb-2">
                Categorías incluidas
              </span>
              <div className="flex flex-wrap gap-2">
                {ALL_CATEGORIES.map((cat) => {
                  const active = categories.includes(cat);
                  const count = categoryCounts[cat] ?? 0;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                        active
                          ? 'border-[#F25C54] bg-[#F25C54]/10 text-[#d64139]'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <span className="text-xs font-semibold text-slate-600">
                    Dificultades
                  </span>
                  <HelpTip
                    id="adv-diff"
                    label="Dificultades (1pt / 2pt / 3pt)"
                    explanation="Cada pregunta otorga 1, 2 o 3 puntos según su profundidad. Desactiva los niveles que no quieras incluir."
                    activeId={activeHelpId}
                    onActiveChange={setActiveHelpId}
                    align="left"
                  />
                </div>
                <div className="flex gap-1.5">
                  {([1, 2, 3] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDifficulty(d)}
                      className={`flex-1 min-h-[38px] rounded-lg border font-mono-num text-xs font-bold cursor-pointer ${
                        difficulties.includes(d)
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 bg-slate-50 text-slate-400'
                      }`}
                    >
                      {d}pt
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <label
                    htmlFor="adv-penalty"
                    className="text-xs font-semibold text-slate-600"
                  >
                    Fallo resta
                  </label>
                  <HelpTip
                    id="adv-penalty"
                    label="Penalización por fallo"
                    explanation="Elige si fallar no resta (0), resta -1 pt fijo (-2 si activan x2), o resta el valor completo de la pregunta."
                    activeId={activeHelpId}
                    onActiveChange={setActiveHelpId}
                    align="right"
                  />
                </div>
                <select
                  id="adv-penalty"
                  value={failPenalty}
                  onChange={(e) =>
                    setFailPenalty(e.target.value as FailPenaltyMode)
                  }
                  className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-semibold"
                >
                  <option value="minus_one">-1 punto</option>
                  <option value="none">0 puntos</option>
                  <option value="minus_difficulty">-Puntos pregunta</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-700">
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={finalClimaxDouble}
                  onChange={(e) => setFinalClimaxDouble(e.target.checked)}
                  className="accent-indigo-600 w-4 h-4"
                />
                <span>Clímax Final (Última ronda vale puntos dobles)</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableDoubleDown}
                  onChange={(e) => setEnableDoubleDown(e.target.checked)}
                  className="accent-indigo-600 w-4 h-4"
                />
                <span>Ficha Conexión Total x2 (1 por equipo)</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableMesaBets}
                  onChange={(e) => setEnableMesaBets(e.target.checked)}
                  className="accent-indigo-600 w-4 h-4"
                />
                <span>Apuestas de la mesa (+1 pt para espectadores)</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableHints}
                  onChange={(e) => setEnableHints(e.target.checked)}
                  className="accent-indigo-600 w-4 h-4"
                />
                <span>Permitir pedir 1 pista</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoStartWhenFull}
                  onChange={(e) => setAutoStartWhenFull(e.target.checked)}
                  className="accent-indigo-600 w-4 h-4"
                />
                <span>Iniciar automáticamente cuando todas las parejas estén llenas</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvancedModal(false)}
              className="w-full min-h-[44px] rounded-xl bg-indigo-600 text-sm font-bold text-white hover:bg-indigo-700 cursor-pointer"
            >
              Guardar configuración
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
