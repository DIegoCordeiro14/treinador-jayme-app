"use client";

import { useEffect, useState, useRef } from "react";
import { scheduleRestEnd, cancelRestEnd } from "@/lib/native/notifications";
import { SkipForward } from "lucide-react";
import { padZero } from "@/lib/utils";

interface RestTimerProps {
  durationSeconds: number;
  onComplete: () => void;
  onSkip: () => void;
  // Rest Timer V2 (Bloco 16) — opcionais, retrocompatíveis.
  reasonCodes?: string[];            // "por que esse descanso"
  onRestRecorded?: (actualSeconds: number) => void; // descanso efetivamente realizado
  nextLabel?: string | null;         // V10 Bloco 19: o que vem a seguir (série ou exercício)
}

export function RestTimer({ durationSeconds, onComplete, onSkip, reasonCodes, onRestRecorded, nextLabel }: RestTimerProps) {
  const [remaining, setRemaining] = useState(durationSeconds);
  const [total, setTotal] = useState(durationSeconds);
  const startedAtRef = useRef<number>(Date.now());
  const recordedRef = useRef(false);
  const reportActual = () => {
    if (recordedRef.current) return; recordedRef.current = true;
    const actual = Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000));
    try { onRestRecorded?.(actual); } catch { /* */ }
  };
  const adjust = (deltaSec: number) => {
    endAtRef.current += deltaSec * 1000;
    setTotal((t) => Math.max(5, t + deltaSec));
    const rem = Math.max(0, Math.round((endAtRef.current - Date.now()) / 1000));
    setRemaining(rem);
  };

  const nextLabelRef = useRef(nextLabel);
  useEffect(() => { nextLabelRef.current = nextLabel; }, [nextLabel]);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  // Fim absoluto (timestamp). Assim o tempo continua correto mesmo se a aba/app
  // for para segundo plano ou a tela apagar — o setInterval é congelado pelo SO,
  // mas ao voltar recalculamos pelo relógio real.
  const endAtRef = useRef<number>(Date.now() + durationSeconds * 1000);
  const doneRef = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const audioCtxRef = useRef<any>(null);
  const prevRemRef = useRef<number>(durationSeconds);

  // Bip curto via Web Audio (sem arquivo). Aviso nos 10s finais.
  function beep(freq: number, durMs: number, volume = 0.18) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durMs / 1000);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + durMs / 1000 + 0.02);
    } catch { /* áudio indisponível — ignora */ }
  }

  useEffect(() => {
    endAtRef.current = Date.now() + durationSeconds * 1000;
    doneRef.current = false;
    prevRemRef.current = durationSeconds;
    startedAtRef.current = Date.now();
    recordedRef.current = false;
    setTotal(durationSeconds);

    const tick = () => {
      const rem = Math.max(0, Math.round((endAtRef.current - Date.now()) / 1000));
      setRemaining(rem);
      // Aviso sonoro na contagem regressiva final
      if (rem !== prevRemRef.current) {
        if (rem === 10) { beep(880, 180); try { navigator.vibrate?.(120); } catch { /* */ } }
        else if (rem === 3 || rem === 2 || rem === 1) beep(700, 120);
        else if (rem === 0) { beep(1040, 450, 0.22); try { navigator.vibrate?.([90, 60, 90]); } catch { /* */ } }
        prevRemRef.current = rem;
      }
      if (rem <= 0 && !doneRef.current) {
        doneRef.current = true;
        reportActual();
        onCompleteRef.current();
      }
    };

    tick();
    const interval = setInterval(tick, 250);
    // Recalcula imediatamente quando o app volta ao primeiro plano.
    // App em segundo plano (Android): agenda a notificação de fim do descanso; ao voltar, cancela
    // (na tela o próprio timer avisa). APEX V14 · M-07.
    const onVisible = () => {
      if (document.visibilityState === "visible") { cancelRestEnd(); tick(); }
      else if (!doneRef.current) scheduleRestEnd(endAtRef.current, nextLabelRef.current);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      cancelRestEnd();
    };
  }, [durationSeconds]);

  const progress = total > 0 ? ((total - remaining) / total) * 100 : 0;
  const R = 96; // anel maior: leitura à distância durante o descanso (V10 Bloco 19)
  const circumference = 2 * Math.PI * R;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;

  // cores do design system (tokens): perigo nos 10 s finais, atenção nos 30 s, laranja no resto
  const urgencyColor = remaining <= 10 ? "rgb(var(--edn-danger))" : remaining <= 30 ? "rgb(var(--edn-warning))" : "rgb(var(--edn-primary))";
  const skip = () => { reportActual(); onSkip(); };

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Descanso"
      className="fixed inset-0 z-50 bg-zinc-950 flex flex-col items-center justify-center gap-6 px-6 animate-in fade-in-0"
      style={{
        paddingTop: "calc(env(safe-area-inset-top, 0px) + 1rem)",
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)",
      }}
    >
      <h2 className="text-center text-lg font-bold uppercase tracking-widest text-zinc-400">Descanso</h2>

      {/* Contagem */}
      <div className="relative flex items-center justify-center" role="timer" aria-label={`${minutes} minutos e ${seconds} segundos restantes`}>
        <svg width={2 * R + 20} height={2 * R + 20} className="-rotate-90" aria-hidden="true">
          <circle cx={R + 10} cy={R + 10} r={R} fill="none" style={{ stroke: "rgb(var(--edn-on-primary))" }} strokeWidth="10" />
          <circle
            cx={R + 10} cy={R + 10} r={R} fill="none" strokeWidth="10" strokeLinecap="round"
            strokeDasharray={circumference} strokeDashoffset={strokeDashoffset}
            style={{ stroke: urgencyColor, transition: "stroke-dashoffset 1s linear, stroke 0.5s ease" }}
          />
        </svg>
        <div className="absolute flex flex-col items-center" aria-hidden="true">
          <span className="text-6xl font-bold font-mono tabular-nums tracking-tight" style={{ color: urgencyColor }}>
            {padZero(minutes)}:{padZero(seconds)}
          </span>
          <span className="text-sm text-zinc-500 mt-1 tabular-nums">
            de {Math.floor(total / 60)}:{padZero(total % 60)}
          </span>
        </div>
      </div>

      {/* Ajuste manual (−15 s / +30 s) */}
      <div className="flex gap-3">
        <button type="button" onClick={() => adjust(-15)} aria-label="Diminuir 15 segundos"
          className="min-h-[48px] min-w-[88px] rounded-xl border border-zinc-700 text-zinc-200 font-semibold tabular-nums hover:bg-zinc-800">−15 s</button>
        <button type="button" onClick={() => adjust(30)} aria-label="Aumentar 30 segundos"
          className="min-h-[48px] min-w-[88px] rounded-xl border border-zinc-700 text-zinc-200 font-semibold tabular-nums hover:bg-zinc-800">+30 s</button>
      </div>

      {/* O que vem a seguir */}
      {nextLabel && (
        <div className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
          <p className="text-xs text-zinc-400">A seguir</p>
          <p className="text-base font-semibold text-zinc-100 mt-0.5">{nextLabel}</p>
        </div>
      )}

      {/* Motivos da recomendação (motor de descanso) */}
      {reasonCodes && reasonCodes.length > 0 && (
        <div className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3">
          <p className="text-xs font-semibold text-zinc-300 mb-1">Motivos</p>
          <ul className="text-xs text-zinc-400 space-y-0.5">
            {reasonCodes.slice(0, 3).map((r, i) => <li key={i}>• {r}</li>)}
          </ul>
        </div>
      )}

      <button type="button" onClick={skip}
        className="w-full max-w-sm min-h-[56px] rounded-xl bg-zinc-800 text-zinc-100 font-bold flex items-center justify-center gap-2 hover:bg-zinc-700">
        <SkipForward className="h-5 w-5" aria-hidden="true" /> Pular descanso
      </button>
    </div>
  );
}
