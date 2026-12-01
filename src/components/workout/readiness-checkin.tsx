'use client';

// Check-in de prontidão (APEX V14 · M-20). Opcional, 10 segundos.
// Fica registrado para o atleta e o Coach; NÃO altera a prescrição do dia (quem ajusta é o motor de prontidão).
import { useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { localDateISO } from '@/lib/ui/local-date';
import { cn } from '@/lib/utils';

const Q: { key: 'sleep_quality' | 'energy' | 'soreness'; label: string; opts: [string, string, string] }[] = [
  { key: 'sleep_quality', label: 'Sono', opts: ['Ruim', 'Ok', 'Bom'] },
  { key: 'energy', label: 'Energia', opts: ['Baixa', 'Normal', 'Alta'] },
  { key: 'soreness', label: 'Dor muscular', opts: ['Forte', 'Leve', 'Nenhuma'] },
];
const REGIONS: [string, string][] = [['', 'Nenhum desconforto'], ['shoulder', 'Ombro'], ['elbow', 'Cotovelo'], ['wrist', 'Punho'], ['spine', 'Lombar / coluna'], ['hip', 'Quadril'], ['knee', 'Joelho'], ['ankle', 'Tornozelo']];

export function ReadinessCheckin() {
  const supabase = createClient();
  const [vals, setVals] = useState<Record<string, number>>({});
  const [region, setRegion] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'unavailable'>('idle');

  async function save() {
    if (state === 'saving') return;
    setState('saving');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setState('idle'); return; }
    const { error } = await supabase.from('readiness_checkins').insert({ user_id: user.id, checkin_date: localDateISO(), ...vals, discomfort_region: region || null });
    if (error) {
      // tabela ainda não criada (migração pendente) → não quebra o treino
      if (error.code === '42P01' || /relation .* does not exist|schema cache/i.test(error.message)) { setState('unavailable'); return; }
      toast.error('Não foi possível salvar o check-in'); setState('idle'); return;
    }
    setState('saved');
  }

  if (state === 'saved') return <p className="flex items-center gap-1.5 rounded-xl border border-edn-success/30 bg-edn-success/5 px-3 py-2 text-xs text-edn-success" role="status"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Check-in salvo. Ele aparece para o Coach nas próximas recomendações.</p>;
  if (state === 'unavailable') return <p className="rounded-xl border border-zinc-800 px-3 py-2 text-xs text-zinc-500" role="status">Check-in rápido em ativação. Siga com o treino normalmente.</p>;

  return (
    <details className="rounded-xl border border-zinc-800 bg-zinc-900 p-0 group">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-zinc-200">
        Como você está hoje? <span className="text-xs font-normal text-zinc-500">opcional · 10 s</span>
      </summary>
      <div className="space-y-3 px-4 pb-4">
        {Q.map((q) => (
          <div key={q.key} role="radiogroup" aria-label={q.label}>
            <p className="mb-1 text-xs font-semibold text-zinc-400">{q.label}</p>
            <div className="grid grid-cols-3 gap-1.5">
              {q.opts.map((o, i) => (
                <button key={o} type="button" role="radio" aria-checked={vals[q.key] === i + 1} onClick={() => setVals((v) => ({ ...v, [q.key]: i + 1 }))}
                  className={cn('min-h-[44px] rounded-lg border text-sm font-semibold', vals[q.key] === i + 1 ? 'border-transparent bg-edn-primary text-edn-on-primary' : 'border-zinc-700 text-zinc-300')}>{o}</button>
              ))}
            </div>
          </div>
        ))}
        <label className="block text-xs font-semibold text-zinc-400" htmlFor="checkin-region">Algum desconforto?</label>
        <select id="checkin-region" value={region} onChange={(e) => setRegion(e.target.value)} className="h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-sm text-zinc-100">
          {REGIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button type="button" disabled={!Object.keys(vals).length || state === 'saving'} onClick={save} className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-zinc-700 text-sm font-semibold text-zinc-100 disabled:opacity-50">
          {state === 'saving' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Salvar check-in
        </button>
        <p className="text-[11px] text-zinc-500">Não muda o treino de hoje: o ajuste do dia vem da prontidão calculada acima.</p>
      </div>
    </details>
  );
}
