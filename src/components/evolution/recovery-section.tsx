'use client';

// UX Onda 6 (16 E-05/E-06): seção "Recuperação" em linguagem simples + "Registrar como me sinto".
// Estado e nota vêm dos motores (evolution-intelligence / recovery-engine); as frases "por quê" e
// "hoje" são regras determinísticas sobre o que já foi calculado — nada de IA aqui.
// O registro grava recovery_logs via /api/recovery (upsert por dia) e o motor passa a usá-lo.
import { useCallback, useEffect, useState } from 'react';
import { HeartPulse, ChevronDown, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';

export interface RecoveryInput {
  /** 0–100 do motor; null = sem dado. */
  score: number | null;
  label: 'boa' | 'moderada' | 'baixa' | null;
  /** De onde veio o número: autorrelato · registro (relógio) · perfil (substituto). */
  source: 'autorrelato' | 'registro' | 'perfil' | null;
  selfReport?: { logDate: string; ageDays: number; sleepQuality: number | null; soreness: number | null; energy: number | null; sleepHours: number | null } | null;
  daysSinceLastWorkout?: number | null;
}

interface RecoveryLog { log_date: string; recovery_score: number | null; sleep_hours: number | null; soreness: number | null; energy: number | null; sleep_quality: number | null; source: string | null }

const SLEEP = ['péssimo', 'ruim', 'ok', 'bom', 'ótimo'];
const SORE = ['nenhuma', 'leve', 'moderada', 'forte', 'muito forte'];
const ENERGY = ['sem energia', 'baixa', 'normal', 'boa', 'alta'];

/** Regras determinísticas → frases. Exportado para teste. */
export function recoveryPhrases(r: RecoveryInput): { why: string[]; today: string } {
  const why: string[] = [];
  const sr = r.selfReport;
  if (sr && sr.ageDays <= 1) {
    if (sr.sleepQuality != null) why.push(`sono ${SLEEP[sr.sleepQuality - 1] ?? '—'}${sr.sleepHours != null ? ` (${sr.sleepHours.toLocaleString('pt-BR')} h)` : ''}`);
    if (sr.soreness != null) why.push(`dor muscular ${SORE[sr.soreness - 1] ?? '—'}`);
    if (sr.energy != null) why.push(`energia ${ENERGY[sr.energy - 1] ?? '—'}`);
  } else if (r.source === 'perfil') {
    why.push('estimada pelo sono e estresse do seu perfil — você ainda não registrou como se sente');
  } else if (r.source === 'registro') {
    why.push('pelos registros de sono e frequência cardíaca');
  }
  if (r.daysSinceLastWorkout != null && r.daysSinceLastWorkout < 900) {
    why.push(r.daysSinceLastWorkout === 0 ? 'treinou hoje' : r.daysSinceLastWorkout === 1 ? 'treinou ontem' : `treinou há ${r.daysSinceLastWorkout} dias`);
  }
  let today = 'Registre como se sente para o app dizer como treinar hoje.';
  if (r.label === 'boa') today = 'Hoje dá para treinar forte. Se sentir cansaço no aquecimento, tire 1 série por exercício.';
  else if (r.label === 'moderada') today = 'Treine normal, sem tentar recorde. Pare com 2 repetições sobrando nas séries pesadas.';
  else if (r.label === 'baixa') today = 'Dia de treino leve: menos 20 % de séries e nada de carga máxima. Priorize sono hoje.';
  return { why, today };
}

function Scale5({ label, value, onChange, words }: { label: string; value: number | null; onChange: (v: number) => void; words: string[] }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-semibold text-zinc-100">{label}</legend>
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} — ${words[n - 1]}`} onClick={() => onChange(n)}
            className={cn('flex min-h-[48px] flex-col items-center justify-center rounded-lg border text-sm font-bold', value === n ? 'border-edn-primary bg-edn-primary/15 text-edn-primary' : 'border-zinc-700 text-zinc-300 hover:border-zinc-500')}>
            {n}
          </button>
        ))}
      </div>
      <p className="text-xs text-zinc-500">{value ? words[value - 1] : `1 = ${words[0]} · 5 = ${words[4]}`}</p>
    </fieldset>
  );
}

export function RecoverySection({ recovery, onSaved }: { recovery: RecoveryInput | null; onSaved?: () => void }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [logs, setLogs] = useState<RecoveryLog[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [sleepQ, setSleepQ] = useState<number | null>(null);
  const [sore, setSore] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/recovery');
      if (!r.ok) return;
      const d = await r.json();
      setLogs(Array.isArray(d?.logs) ? d.logs : []);
      setMigrationPending(d?.migrationPending === true);
      const t = d?.today;
      if (t) { setSleepQ(t.sleep_quality ?? null); setSore(t.soreness ?? null); setEnergy(t.energy ?? null); }
    } catch { /* offline: mostra o último estado conhecido */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save() {
    if (!sleepQ || !sore || !energy) { toast.error('Responda as três perguntas.'); return; }
    setSaving(true);
    try {
      const now = new Date();
      const logDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const r = await fetch('/api/recovery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sleepQuality: sleepQ, soreness: sore, energy, logDate }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) { toast.error(d?.error ?? 'Não foi possível gravar. Nada mudou.'); return; }
      toast.success(`Registrado. Recuperação de hoje: ${d.recoveryScore}/100 pelo que você relatou.`);
      setOpen(false);
      await load();
      onSaved?.();
    } catch { toast.error('Sem conexão. Nada foi gravado.'); }
    finally { setSaving(false); }
  }

  const r = recovery;
  const { why, today } = recoveryPhrases(r ?? { score: null, label: null, source: null });
  const last7 = logs.slice(-7);
  const badge = r?.label === 'boa' ? 'text-edn-success bg-edn-success/15' : r?.label === 'moderada' ? 'text-edn-warning bg-edn-warning/15' : r?.label === 'baixa' ? 'text-edn-danger bg-edn-danger/15' : 'text-zinc-400 bg-zinc-800';

  return (
    <section aria-labelledby="recuperacao-h" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <HeartPulse className="h-5 w-5 text-edn-primary" aria-hidden="true" />
        <h2 id="recuperacao-h" className="text-base font-extrabold italic text-zinc-100">Recuperação</h2>
        <span className={cn('ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold', badge)}>
          {r?.score != null ? `${r.label ?? ''} ${r.score}/100` : 'sem dado'}
        </span>
      </div>
      {r?.source && <p className="text-xs text-zinc-500">Fonte: {r.source === 'autorrelato' ? 'o que você registrou' : r.source === 'registro' ? 'seus registros (relógio)' : 'estimativa pelo perfil'}</p>}
      <p className="text-sm text-zinc-200 leading-relaxed">{today}</p>
      <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-edn-primary">
        Por quê <ChevronDown className={cn('h-4 w-4 transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
      </button>
      {expanded && (
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
          {why.length ? <p className="text-xs text-zinc-300">Por quê: {why.join(', ')}.</p> : <p className="text-xs text-zinc-400">Ainda não há dados suficientes para explicar o número.</p>}
          {last7.length > 0 && (
            <div>
              <p className="text-[11px] text-zinc-500 mb-1">Últimos 7 dias (recuperação 0–100)</p>
              <div className="flex h-10 items-end gap-1" role="img" aria-label={`Recuperação dos últimos 7 dias: ${last7.map((l) => `${l.log_date.slice(8, 10)}/${l.log_date.slice(5, 7)} ${l.recovery_score ?? 'sem dado'}`).join(', ')}`}>
                {last7.map((l) => (
                  <span key={l.log_date} title={`${l.log_date}: ${l.recovery_score ?? '—'}`} className={cn('flex-1 rounded-sm', l.recovery_score == null ? 'bg-zinc-800' : (l.recovery_score >= 70 ? 'bg-edn-success' : l.recovery_score >= 45 ? 'bg-edn-warning' : 'bg-edn-danger'))} style={{ height: `${Math.max(8, (l.recovery_score ?? 10))}%` }} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      <Button size="sm" variant="outline" className="w-full gap-2" onClick={() => setOpen(true)} disabled={migrationPending}>
        <Check className="h-4 w-4" aria-hidden="true" />{sleepQ && sore && energy ? 'Atualizar como me sinto hoje' : 'Registrar como me sinto'}
      </Button>
      {migrationPending && <p className="text-xs text-zinc-500">O registro de como você se sente ainda não está disponível neste ambiente.</p>}

      <BottomSheet open={open} onOpenChange={setOpen} title="Como você está hoje?" description="Três toques. Entra na sua recuperação de hoje e no histórico." size="sm"
        footer={<Button className="w-full gap-2" onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}{saving ? 'Gravando…' : 'Salvar'}</Button>}>
        <div className="space-y-4 pb-2">
          <Scale5 label="Como foi o sono?" value={sleepQ} onChange={setSleepQ} words={SLEEP} />
          <Scale5 label="Dor muscular agora" value={sore} onChange={setSore} words={SORE} />
          <Scale5 label="Energia para treinar" value={energy} onChange={setEnergy} words={ENERGY} />
        </div>
      </BottomSheet>
    </section>
  );
}
