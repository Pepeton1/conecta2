import React from 'react';
import { Wifi, WifiOff } from 'lucide-react';

interface ConnectionBadgeProps {
  connected: boolean;
  variant?: 'tv' | 'mobile';
}

export const ConnectionBadge: React.FC<ConnectionBadgeProps> = ({
  connected,
  variant = 'mobile',
}) => {
  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
        connected
          ? variant === 'tv'
            ? 'bg-white/15 text-white/90'
            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
          : 'bg-amber-100 text-amber-900 border border-amber-300'
      }`}
      title={
        connected
          ? 'Conexión en tiempo real activa'
          : 'Reconectando con la partida...'
      }
      aria-label={
        connected
          ? 'Conexión WebSocket activa'
          : 'Reconectando WebSocket'
      }
    >
      {connected ? (
        <Wifi className="w-3.5 h-3.5 text-emerald-400" />
      ) : (
        <WifiOff className="w-3.5 h-3.5 text-amber-600" />
      )}
      <span className="hidden sm:inline whitespace-nowrap">
        {connected ? 'En línea' : 'Reconectando'}
      </span>
    </div>
  );
};
