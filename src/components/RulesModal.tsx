import React from 'react';
import { X } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[85dvh] overflow-y-auto rounded-2xl bg-white p-6 sm:p-8 shadow-2xl text-slate-700 animate-card-reveal">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <img
              src="/images/logo-conectados.png"
              alt="Logo Conectados"
              className="w-11 h-11 rounded-xl object-cover shadow-sm"
            />
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Reglamento oficial de Conectados
              </h2>
              <p className="text-xs text-slate-500">
                Smart TV como tablero · Celulares como mandos privados
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Cerrar instrucciones"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm leading-relaxed">
          <section>
            <h3 className="font-display text-base font-bold text-indigo-700 mb-1">
              1. Crear sala y formar parejas (1 a 8 equipos)
            </h3>
            <p className="text-slate-600">
              Un anfitrión configura la partida en la pantalla principal (Smart TV o
              laptop) y muestra el código QR y el código de 4 letras. Los jugadores
              escanean el QR o entran desde su teléfono sin necesidad de cuentas ni
              contraseñas, escriben su nombre y eligen un lugar en una pareja. Cuando todas
              las parejas están completas, la partida arranca automáticamente (o el
              anfitrión puede iniciarla antes con las parejas ya completas).
            </p>
          </section>

          <section>
            <h3 className="font-display text-base font-bold text-[#F25C54] mb-1">
              2. Fase secreta: todos responden al mismo tiempo
            </h3>
            <p className="text-slate-600">
              Al empezar, cada jugador recibe en privado las preguntas de todas sus rondas
              (Ronda 1, Ronda 2, etc.) y escribe en secreto sus respuestas sobre sí mismo.
              Si alguna pregunta no te convence, puedes usar tus{' '}
              <strong>Descartes</strong> para cambiarla por otra nueva. Si el tiempo por
              pregunta se configuró en <strong>0</strong>, juegan sin límite de tiempo.
            </p>
          </section>

          <section>
            <h3 className="font-display text-base font-bold text-amber-600 mb-1">
              3. Turnos para adivinar, revelación y votación
            </h3>
            <ul className="space-y-1.5 list-disc list-inside text-slate-600">
              <li>
                <strong>Todos juegan ambos roles:</strong> En cada ronda, cada integrante
                de cada pareja adivina una vez lo que respondió su compañero.
              </li>
              <li>
                <strong>Listo para adivinar:</strong> Antes de revelar la pregunta en la
                pantalla principal, el Adivino presiona <em>«¡Listo! Mostrar pregunta»</em>{' '}
                en su celular (y si quiere, puede activar ahí su ficha{' '}
                <strong>Conexión Total x2</strong>).
              </li>
              <li>
                <strong>Revelación dramática:</strong> Al enviar la respuesta (o vencer el
                reloj), la TV muestra primero lo que escribió el Adivino y luego la
                respuesta real para que todos comparen.
              </li>
              <li>
                <strong>Votación justa:</strong> Con <strong>2 o más parejas</strong>, los
                equipos que observan votan desde sus teléfonos si las respuestas coinciden
                (se requiere <strong>mayoría estricta</strong> para ganar los puntos; un
                empate cuenta como fallo). Con <strong>1 sola pareja (Modo Dúo)</strong>,
                quien respondió originalmente confirma si su pareja acertó. El anfitrión
                también puede resolver empates o decidir desde la TV.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="font-display text-base font-bold text-emerald-700 mb-1">
              4. Puntuación, penalizaciones y extras
            </h3>
            <ul className="space-y-1.5 list-disc list-inside text-slate-600">
              <li>
                <strong>Valor de la pregunta:</strong> Cada pregunta vale{' '}
                <strong>1, 2 o 3 puntos</strong> según su dificultad.
              </li>
              <li>
                <strong>Penalización por fallo:</strong> Depende de la regla elegida al
                crear la sala: <strong>0 puntos</strong> (sin castigo),{' '}
                <strong>-1 punto fijo</strong> (o -2 si activaron x2), o{' '}
                <strong>-Puntos de la pregunta</strong>. Los marcadores pueden bajar de 0.
              </li>
              <li>
                <strong>Clímax Final (x2):</strong> Si hay 2 o más rondas y está activado,
                todas las preguntas de la última ronda valen el doble.
              </li>
              <li>
                <strong>Ficha Conexión Total (x2):</strong> Cada pareja tiene 1 uso por
                partida antes de ver la pregunta para duplicar los puntos ganados (o la
                penalización) de ese turno.
              </li>
              <li>
                <strong>Pedir 1 Pista:</strong> El Adivino puede pedir una pista de 1 o 2
                palabras a su pareja una vez por partida (suma +10s si hay reloj activo).
              </li>
              <li>
                <strong>Apuestas de la mesa (+1 pt):</strong> Mientras una pareja adivina,
                las demás parejas pueden apostar si <em>Conectan</em> o <em>Fallan</em>{' '}
                para sumar +1 punto extra para su equipo.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="font-display text-base font-bold text-slate-800 mb-1">
              5. Reconexión y pausa automática
            </h3>
            <p className="text-slate-600">
              Si a alguien se le bloquea el teléfono o pierde señal momentáneamente, el
              reloj se pausa automáticamente hasta que vuelva a abrir la pestaña (o el
              anfitrión decida continuar sin esperar).
            </p>
          </section>
        </div>

        <div className="mt-6 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-[#F25C54] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#e14b43] transition-colors cursor-pointer"
          >
            ¡Entendido, a jugar!
          </button>
        </div>
      </div>
    </div>
  );
};
