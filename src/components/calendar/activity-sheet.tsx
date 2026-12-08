'use client';

/**
 * ActivitySheet — a folha única "Registrar atividade" da Onda 4 (13 §4.3, C-03 / CW-04).
 * Usada pelo Calendário, pelo Cardio e pelo "+" do app. Contrato: `{ open, onOpenChange, onSaved?, initialDate? }`.
 * - Catálogo único (78 modalidades) com busca e recentes; data/hora com passado permitido; `performed_at` SEMPRE gravado.
 * - Só modalidade e duração (> 0) são obrigatórias; os detalhes ficam no Nível 2 ("Mais detalhes") e variam por família.
 * - Grava em `cardio_sessions` pelo mesmo caminho de antes: `insertOrQueue` (fila offline) → `POST /api/activities`
 *   (reconciliação com a planejada do horário) → evento `athlete-event`. Nenhum motor é alterado.
 */
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { createClient } from '@/lib/supabase/client';
import { MODALITIES, candidatesInFamily, familyOf, getModality, labelOf, matchKeyword, type Category, type ModalityId } from '@/lib/sports/catalog';
import { fromProviderString } from '@/lib/sports/normalize';
import { legacySportTypeOf } from '@/lib/sports/legacy-map';
import { newId, insertOrQueue, flushQueue } from '@/lib/offline-queue';
import { probeMultisportSchema } from '@/lib/sports/persist';
import { FAMILY_LABEL_PT, familyColor, familyIcon, pushRecentModality, readRecentModalities } from './activity-ui';

export interface ActivitySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Chamado depois de gravar (enviado ou guardado na fila). Recebe o id da linha e o instante gravado. */
  onSaved?: (info: { id: string; performedAt: string; modalityId: ModalityId; queued: boolean }) => void;
  /** Data sugerida (ex.: o dia selecionado no calendário). Padrão: agora. */
  initialDate?: Date | null;
}

const FAMILIES: Category[] = ['cardio', 'strength', 'functional', 'aquatic', 'combat', 'team', 'racket', 'mobility', 'other'];
const RPE_HINT: Record<number, string> = { 1: 'muito leve', 2: 'muito leve', 3: 'leve', 4: 'leve', 5: 'moderado', 6: 'moderado', 7: 'forte', 8: 'forte', 9: 'muito forte', 10: 'máximo' };
const INTENSITIES: { id: string; label: string }[] = [{ id: 'leve', label: 'Leve' }, { id: 'moderada', label: 'Moderada' }, { id: 'alta', label: 'Forte' }, { id: 'muito alta', label: 'Muito forte' }];

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const input = 'mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 min-h-[44px] focus:outline-none focus:ring-2 focus:ring-edn-primary';

function Chip({ on, onClick, children, color }: { on: boolean; onClick: () => void; children: React.ReactNode; color?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cn('inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-sm', on ? 'border-edn-primary bg-edn-primary font-semibold text-edn-on-primary' : 'border-zinc-700 text-zinc-200 hover:border-zinc-500')}>
      {color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden />}{children}
    </button>
  );
}

export function ActivitySheet({ open, onOpenChange, onSaved, initialDate }: ActivitySheetProps) {
  const supabase = useMemo(() => createClient(), []);
  const [modality, setModality] = useState<ModalityId | null>(null);
  const [fam, setFam] = useState<Category>('cardio');
  const [q, setQ] = useState('');
  const [recent, setRecent] = useState<ModalityId[]>([]);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState('');
  const [more, setMore] = useState(false);
  const [distance, setDistance] = useState('');
  const [elevation, setElevation] = useState('');
  const [rounds, setRounds] = useState('');
  const [avgHr, setAvgHr] = useState('');
  const [maxHr, setMaxHr] = useState('');
  const [kcal, setKcal] = useState('');
  const [intensity, setIntensity] = useState('');
  const [rpe, setRpe] = useState('');
  const [place, setPlace] = useState('');
  const [notes, setNotes] = useState('');
  const [discomfort, setDiscomfort] = useState('');
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);

  // a cada abertura: recentes, data/hora sugeridas (agora, ou o dia pedido às 19h se for outro dia) e campos limpos
  useEffect(() => {
    if (!open) return;
    const now = new Date();
    const base = initialDate && ymd(initialDate) !== ymd(now) ? new Date(`${ymd(initialDate)}T19:00:00`) : now;
    setDate(ymd(base)); setTime(hm(base));
    const rec = readRecentModalities(); setRecent(rec);
    setModality(rec[0] ?? null); setFam(rec[0] ? familyOf(rec[0]) : 'cardio'); setQ('');
    setDuration(''); setMore(false); setDistance(''); setElevation(''); setRounds(''); setAvgHr(''); setMaxHr(''); setKcal(''); setIntensity(''); setRpe(''); setPlace(''); setNotes(''); setDiscomfort(''); setTouched(false);
  }, [open, initialDate]);

  const list = useMemo<ModalityId[]>(() => {
    const term = q.trim();
    if (term) {
      const kw = matchKeyword(term);
      const norm = fromProviderString(term, 'manual').modalityId;
      const byText = MODALITIES.filter((m) => m.labelPt.toLowerCase().includes(term.toLowerCase())).map((m) => m.id);
      return [...new Set([kw ?? '', norm !== 'other.unknown' ? norm : '', ...byText].filter(Boolean))].slice(0, 14);
    }
    const c = candidatesInFamily(fam);
    return c.length ? c : MODALITIES.filter((m) => m.category === fam).map((m) => m.id);
  }, [fam, q]);

  const def = getModality(modality);
  const metrics = def?.metricsFamily ?? 'other';
  const showsDistance = metrics === 'running' || metrics === 'cycling' || metrics === 'swim' || def?.usesGps === true;
  const showsElevation = metrics === 'running' || metrics === 'cycling';
  const showsRounds = metrics === 'combat';
  const durN = parseInt(duration, 10);
  const durationInvalid = touched && (!Number.isFinite(durN) || durN <= 0);
  const canSave = !!modality && Number.isFinite(durN) && durN > 0 && !!date && !!time && !saving;
  const whenLabel = (() => {
    if (!date) return '';
    const today = ymd(new Date());
    const yesterday = ymd(new Date(Date.now() - 86400000));
    return date === today ? 'hoje' : date === yesterday ? 'ontem' : `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  })();

  async function save() {
    setTouched(true);
    if (!modality) { toast('Escolha a modalidade.'); return; }
    if (!Number.isFinite(durN) || durN <= 0) { toast('Informe a duração em minutos.'); return; }
    const performed = new Date(`${date}T${time}:00`);
    if (Number.isNaN(performed.getTime())) { toast('Confira a data e a hora.'); return; }
    if (performed.getTime() > Date.now() + 5 * 60000) { toast('A atividade ainda não aconteceu. Para o futuro, use "Agendar".'); return; }
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { toast.error('Sua sessão expirou. Entre de novo para registrar.'); return; }
      const performedAt = performed.toISOString();
      const schemaReady = await probeMultisportSchema(supabase);
      const rpeN = rpe ? parseInt(rpe, 10) : null;
      const intensityVal = intensity || (rpeN != null ? (rpeN >= 8 ? 'alta' : rpeN >= 5 ? 'moderada' : 'leve') : 'moderada');
      const noteParts = [notes.trim(), place.trim() ? `Local: ${place.trim()}` : '', showsRounds && rounds ? `${rounds} rounds` : '', discomfort.trim() ? `Desconforto: ${discomfort.trim()}` : ''].filter(Boolean);
      const distKm = showsDistance && distance ? Number(String(distance).replace(',', '.')) : null;
      const base: Record<string, unknown> = {
        id: newId(), user_id: user.id, performed_at: performedAt, type: labelOf(modality), sport_type: legacySportTypeOf(modality), duration_min: durN,
        intensity: intensityVal, perceived_effort: rpeN,
        distance_km: distKm != null && Number.isFinite(distKm) && distKm > 0 ? distKm : null,
        elevation_gain_m: showsElevation && elevation ? Number(String(elevation).replace(',', '.')) : null,
        avg_heart_rate: avgHr ? parseInt(avgHr, 10) : null, max_heart_rate: maxHr ? parseInt(maxHr, 10) : null,
        calories_burned: kcal ? parseInt(kcal, 10) : null,
        notes: noteParts.join(' · ') || null,
        source_provider: 'manual', source_transport: 'manual',
      };
      const extra = schemaReady ? {
        modality_id: modality, modality_confirmed: true, source_title: labelOf(modality), status: 'completed', rpe_source: rpeN != null ? 'athlete' : null, confidence: 'medium',
        started_at: performedAt, ended_at: new Date(performed.getTime() + durN * 60000).toISOString(),
        data_quality: { completeness: rpeN != null ? 0.5 : 0.3, hrCoveragePct: null, hasDistance: base.distance_km != null, hasRpe: rpeN != null, hasSpecificMetrics: !!(showsRounds && rounds), flags: [...(rpeN == null && !intensity ? ['intensity_estimated'] : []), ...(base.distance_km == null && !avgHr ? ['duration_only'] : []), ...(discomfort.trim() ? ['discomfort_reported'] : [])] },
        provenance: { provider: 'manual', transport: 'manual', dataOrigin: null, device: null, recordingMethod: 'manual', lastModifiedAtSource: null, importedAt: new Date().toISOString(), sourceTypeRaw: null, sourceTitle: labelOf(modality), editedByAthlete: [], normalization: { confidence: 'exact', reason: 'registro manual (folha única)', preferenceKey: `manual|${modality}|` } },
      } : {};
      const result = await insertOrQueue(supabase, [{ table: 'cardio_sessions', rows: [{ ...base, ...extra }] }], 'Atividade');
      if (result === 'error') { toast.error('Não foi possível registrar agora. Tente de novo.'); return; }
      pushRecentModality(modality);
      const queued = result === 'queued';
      if (queued) toast.success(`${labelOf(modality)} guardada no aparelho. Será enviada quando a conexão voltar.`);
      else {
        toast.success(`${labelOf(modality)} registrada ${whenLabel}.`);
        flushQueue(supabase).catch(() => {});
        try { await fetch('/api/activities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activityId: base.id, table: 'cardio_sessions' }) }); } catch { /* reconciliação best-effort */ }
      }
      try { window.dispatchEvent(new CustomEvent('athlete-event', { detail: { type: 'ActivityLogged' } })); } catch { /* */ }
      onSaved?.({ id: String(base.id), performedAt, modalityId: modality, queued });
      onOpenChange(false);
    } finally { setSaving(false); }
  }

  const Icon = familyIcon(def?.category ?? null, modality);

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Registrar atividade" description="Modalidade e duração bastam. O resto é opcional e nada é inventado." size="md" hideClose
      footer={<>
        <Button variant="outline" className="min-h-[44px] flex-1 border-zinc-700 text-zinc-300 sm:flex-none" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
        <Button className="min-h-[44px] flex-1 border-0 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong sm:flex-none sm:px-6" onClick={save} disabled={!canSave}>{saving ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Salvando" /> : 'Registrar'}</Button>
      </>}>
      <div className="space-y-5">
        {/* 1. Modalidade */}
        <section aria-labelledby="as-mod">
          <div className="flex items-center justify-between gap-2">
            <h3 id="as-mod" className="text-sm font-semibold text-zinc-100">Modalidade <span className="text-edn-danger" aria-hidden>*</span></h3>
            {modality && <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300"><Icon className="h-3.5 w-3.5" style={{ color: familyColor(def?.category) }} aria-hidden />{labelOf(modality)}</span>}
          </div>
          {recent.length > 0 && !q && (
            <div className="mt-2">
              <p className="text-xs text-zinc-500">Recentes</p>
              <div className="mt-1 flex flex-wrap gap-1.5">{recent.map((m) => <Chip key={m} on={modality === m} onClick={() => { setModality(m); setFam(familyOf(m)); }} color={familyColor(familyOf(m))}>{labelOf(m)}</Chip>)}</div>
            </div>
          )}
          <label className="mt-2 block">
            <span className="sr-only">Buscar modalidade</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar entre 78 modalidades (jiu, natação, bike…)" className={cn(input, 'mt-0 pl-9')} />
            </div>
          </label>
          {!q && <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Família">{FAMILIES.map((f) => <Chip key={f} on={fam === f} onClick={() => setFam(f)} color={familyColor(f)}>{FAMILY_LABEL_PT[f]}</Chip>)}</div>}
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Modalidades">
            {list.map((m) => <Chip key={m} on={modality === m} onClick={() => setModality(m)}>{labelOf(m)}</Chip>)}
            {list.length === 0 && <p className="text-xs text-zinc-500">Nada com esse nome. Tente outra palavra ou escolha a família.</p>}
          </div>
        </section>

        {/* 2. Quando e duração */}
        <section className="grid grid-cols-2 gap-2" aria-label="Quando e duração">
          <label className="block"><span className="text-xs text-zinc-400">Quando {whenLabel && <span className="text-zinc-500">({whenLabel})</span>}</span><input type="date" value={date} max={ymd(new Date())} onChange={(e) => setDate(e.target.value)} className={input} /></label>
          <label className="block"><span className="text-xs text-zinc-400">Hora</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={input} /></label>
          <label className="col-span-2 block">
            <span className="text-xs text-zinc-400">Duração (min) <span className="text-edn-danger" aria-hidden>*</span></span>
            <input type="number" inputMode="numeric" min={1} placeholder="ex.: 45" value={duration} onBlur={() => setTouched(true)} onChange={(e) => setDuration(e.target.value)} aria-invalid={durationInvalid || undefined} className={cn(input, durationInvalid && 'border-edn-danger')} />
            {durationInvalid && <span className="mt-1 block text-xs text-edn-danger" role="alert">Informe quantos minutos durou.</span>}
          </label>
        </section>

        {/* 3. Mais detalhes */}
        <section>
          <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-zinc-800 px-3 text-sm font-semibold text-zinc-200">
            Mais detalhes <span className="text-xs font-normal text-zinc-500">opcional</span>{more ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
          </button>
          {more && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {showsDistance && <label className="block"><span className="text-xs text-zinc-400">Distância ({metrics === 'swim' ? 'km, ex.: 1,5' : 'km'})</span><input type="text" inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} className={input} /></label>}
                {showsElevation && <label className="block"><span className="text-xs text-zinc-400">Altimetria (m)</span><input type="number" inputMode="numeric" value={elevation} onChange={(e) => setElevation(e.target.value)} className={input} /></label>}
                {showsRounds && <label className="block"><span className="text-xs text-zinc-400">Rounds</span><input type="number" inputMode="numeric" min={0} value={rounds} onChange={(e) => setRounds(e.target.value)} className={input} /></label>}
                <label className="block"><span className="text-xs text-zinc-400">FC média (bpm)</span><input type="number" inputMode="numeric" value={avgHr} onChange={(e) => setAvgHr(e.target.value)} className={input} /></label>
                <label className="block"><span className="text-xs text-zinc-400">FC máxima (bpm)</span><input type="number" inputMode="numeric" value={maxHr} onChange={(e) => setMaxHr(e.target.value)} className={input} /></label>
                <label className="block"><span className="text-xs text-zinc-400">Calorias (kcal)</span><input type="number" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} className={input} /></label>
                <label className="block"><span className="text-xs text-zinc-400">Local</span><input value={place} onChange={(e) => setPlace(e.target.value)} className={input} /></label>
              </div>
              <div>
                <p className="text-xs text-zinc-400">Intensidade</p>
                <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Intensidade">{INTENSITIES.map((i) => <Chip key={i.id} on={intensity === i.id} onClick={() => setIntensity(intensity === i.id ? '' : i.id)}>{i.label}</Chip>)}</div>
              </div>
              <div>
                <p className="text-xs text-zinc-400">Esforço percebido (1 a 10)</p>
                <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Esforço percebido">{Array.from({ length: 10 }, (_, i) => String(i + 1)).map((v) => <button key={v} type="button" aria-pressed={rpe === v} onClick={() => setRpe(rpe === v ? '' : v)} className={cn('h-11 w-11 rounded-lg border text-sm', rpe === v ? 'border-edn-primary bg-edn-primary font-bold text-edn-on-primary' : 'border-zinc-700 text-zinc-300')}>{v}</button>)}</div>
                <p className="mt-1 text-xs text-zinc-500">{rpe ? `${rpe}/10 — ${RPE_HINT[Number(rpe)]}` : 'Sem esforço informado, a carga é estimada só pela duração.'}</p>
              </div>
              <label className="block"><span className="text-xs text-zinc-400">Observações</span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={cn(input, 'py-2')} /></label>
              <label className="block"><span className="text-xs text-zinc-400">Algum desconforto? (região e o que sentiu)</span><input value={discomfort} onChange={(e) => setDiscomfort(e.target.value)} placeholder="ex.: joelho direito, incômodo leve" className={input} /></label>
            </div>
          )}
        </section>
        <p className="text-xs text-zinc-500">Se havia algo agendado nesse horário, a atividade conta como feita. Fora da rede, fica guardada no aparelho e sobe depois.</p>
      </div>
    </BottomSheet>
  );
}

export default ActivitySheet;
