import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../utils/soundEngine';

interface CountdownRingProps {
  phaseEndsAt: number | null;
  pausedRemainingMs?: number | null;
  totalSeconds: number;
  enableAudio?: boolean;
  size?: 'sm' | 'lg';
}

export const CountdownRing: React.FC<CountdownRingProps> = ({
  phaseEndsAt,
  pausedRemainingMs = null,
  totalSeconds,
  enableAudio = false,
  size = 'lg',
}) => {
  const [remainingSec, setRemainingSec] = useState<number>(() => {
    if (pausedRemainingMs !== null) {
      return Math.max(0, Math.ceil(pausedRemainingMs / 1000));
    }
    if (!phaseEndsAt) return totalSeconds;
    return Math.max(0, Math.ceil((phaseEndsAt - Date.now()) / 1000));
  });

  const playedCountdownRef = useRef<number | null>(null);
  const playedTimesupRef = useRef<number | null>(null);

  useEffect(() => {
    if (pausedRemainingMs !== null) {
      setRemainingSec(Math.max(0, Math.ceil(pausedRemainingMs / 1000)));
      if (enableAudio) soundEngine.stopCountdown();
      return;
    }
    if (!phaseEndsAt) {
      if (enableAudio) soundEngine.stopCountdown();
      return;
    }

    const update = () => {
      const diffMs = phaseEndsAt - Date.now();
      const secs = Math.max(0, Math.ceil(diffMs / 1000));
      setRemainingSec(secs);

      if (enableAudio) {
        if (secs <= 10 && secs > 0 && playedCountdownRef.current !== phaseEndsAt) {
          playedCountdownRef.current = phaseEndsAt;
          soundEngine.playCountdown();
        }
        if (secs === 0 && playedTimesupRef.current !== phaseEndsAt) {
          playedTimesupRef.current = phaseEndsAt;
          soundEngine.playTimesUp();
        }
      }
    };

    update();
    const id = setInterval(update, 200);
    return () => {
      clearInterval(id);
      if (enableAudio) {
        soundEngine.stopCountdown();
      }
    };
  }, [phaseEndsAt, pausedRemainingMs, enableAudio]);

  const safeTotal = Math.max(1, totalSeconds);
  const ratio = Math.max(0, Math.min(1, remainingSec / safeTotal));
  const isPaused = pausedRemainingMs !== null;
  const strokeColor = isPaused
    ? '#94A3B8'
    : remainingSec <= 5
      ? '#DC2626'
      : remainingSec <= 10
        ? '#F59E0B'
        : '#4F46E5';

  const dim = size === 'lg' ? 104 : 60;
  const radius = size === 'lg' ? 44 : 24;
  const strokeWidth = size === 'lg' ? 7 : 5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: dim, height: dim }}
      aria-label={`Tiempo restante: ${remainingSec} segundos`}
    >
      <svg className="-rotate-90 w-full h-full" viewBox={`0 0 ${dim} ${dim}`}>
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={radius}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 200ms linear, stroke 200ms ease' }}
        />
      </svg>
      <span
        className={`absolute font-mono-num font-bold ${
          size === 'lg' ? 'text-3xl' : 'text-base'
        } ${
          isPaused
            ? 'text-slate-400'
            : remainingSec <= 5
              ? 'text-red-600'
              : remainingSec <= 10
                ? 'text-amber-600'
                : 'text-slate-800'
        }`}
      >
        {remainingSec}
      </span>
    </div>
  );
};
