'use client';

/**
 * Folha "Completar atividade" (docs/multisport-intelligence/18: M15 classificação + M08 enriquecimento).
 * - "Veio como <família> — qual?" com chips das candidatas; tipo original e origem sempre visíveis;
 * - toggle "lembrar para este relógio" (preferência em profiles.modality_preferences);
 * - só os campos que a família permite (tipo de sessão, RPE, rounds/tempo/descanso, formato/carga, piscina/estilo);
 * - nada medido é sobrescrito: o que o atleta informa vai para provenance.editedByAthlete / original.
 * A lógica é pura (src/lib/sports/enrich.ts); aqui só UI + persistência tolerante à migração.
 */
import { useMemo, useState } from 'react';
import { X, Loader2, Watch, Check } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { labelOf, familyOf, getModality, type ModalityId } from '@/lib/sports/catalog';
import { applyAthleteEdits, classificationChoices, sessionTypesFor, specificFieldsFor, type EnrichableRow } from '@/lib/sports/enrich';
import { applyMultisportColumns, saveModalityPreference } from '@/lib/sports/persist';
import { sourceLabel } from '@/lib/cardio/activity-fingerprint';

const FAMILY_LABEL: Record<string, string> = {
  combat: 'Luta / arte marcial', functional: 'Funcional', strength: 'Força', aquatic: 'Atividade aquática', cardio: 'Cardio',
  team: 'Esporte coletivo', racket: 'Raquete', mobility: 'Mobilidade', other: 'Outra atividade',
};

export interface EnrichSheetProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  userId: string;
  row: EnrichableRow & { source_provider?: string | null; source_transport?: string | null };
  onClose: () => void;
  onSaved: () => void;
}

export default function ActivityEnrichSheet({ supabase, userId, row, onClose, onSaved }: EnrichSheetProps) {
  const ms = row.ms ?? {};
  const current: ModalityId = (ms.modality_id as ModalityId | undefined) ?? 'other.unknown';
  const choices = useMemo(() => classificationChoices(current), [current]);
  const [modalityId, setModalityId] = useState<ModalityId>(current);
  const [remember, setRemember] = useState(true);
  const [sessionType, setSessionType] = useState<string | null>(ms.session_type ?? null);
  const [rpe, setRpe] = useState<string>(row.perceived_effort ? String(row.perceived_effort) : '');
  const [specific, setSpecific] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<string>(row.notes && !/^importado do rel[oó]gio/i.test(row.notes) ? row.notes : '');
  const [saving, setSaving] = useState(false);

  const def = getModality(modalityId);
  const needsChoice = ms.modality_confirmed !== true && (!!getModality(current)?.needsConfirmation || current === 'other.unknown');
  const sessionTypes = sessionTypesFor(modalityId);
  const fields = specificFieldsFor(modalityId);
  const prov = ms.provenance ?? null;
  const originalType = prov?.sourceTypeRaw ?? null;
  const originalTitle = prov?.sourceTitle ?? ms.source_title ?? null;
  const origin = sourceLabel(row.source_provider ?? prov?.provider ?? null, row.source_transport ?? prov?.transport ?? null);
  const flags: string[] = ms.data_quality?.flags ?? [];
  const missing: string[] = [];
  if (flags.includes('duration_only')) missing.push('só duração');
  if (flags.includes('hr_low_coverage')) missing.push('FC com cobertura baixa');
  if (flags.includes('no_distance')) missing.push('sem distância');
  if (flags.includes('intensity_estimated')) missing.push('intensidade estimada');

  async function save() {
    setSaving(true);
    try {
      const res = applyAthleteEdits(row, {
        modalityId: modalityId !== current || ms.modality_confirmed !== true ? modalityId : undefined,
        sessionType, rpe: rpe ? Number(rpe) : null, specific, notes: notes || null, rememberPreference: remember,
      });
      if (!res.changed.length) { toast('Nada para salvar.'); setSaving(false); return; }
      if (Object.keys(res.legacyPatch).length) {
        const { error } = await supabase.from('cardio_sessions').update(res.legacyPatch).eq('id', row.id);
        if (error) throw error;
      }
      const okMs = await applyMultisportColumns(supabase, 'cardio_sessions', row.id, res.multisportPatch);
      if (res.preference) await saveModalityPreference(supabase, userId, res.preference.key, res.preference.modalityId);
      toast.success(okMs ? 'Atividade atualizada.' : 'Atividade atualizada (classificação detalhada fica pendente da atualização do banco).');
      onSaved(); onClose();
    } catch { toast.error('Não foi possível salvar.'); }
    finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-label="Completar atividade">
      <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-zinc-800">
          <div>
            <p className="font-semibold text-zinc-100">Completar atividade</p>
            <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1"><Watch className="h-3 w-3" />{origin}{prov?.dataOrigin ? ` · ${prov.dataOrigin}` : ''}</p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="p-2.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800"><X className="h-4 w-4" /></button>
        </div>

        <div className="p-4 overflow-y-auto space-y-5">
          {(originalType || originalTitle) && (
            <p className="text-[11px] text-zinc-500">Tipo original: <span className="text-zinc-300">{originalTitle ?? ''}{originalTitle && originalType ? ' · ' : ''}{originalType ?? ''}</span></p>
          )}

          <section>
            <p className="text-sm font-semibold text-zinc-100">
              {needsChoice ? `Veio como ${FAMILY_LABEL[familyOf(current)] ?? 'atividade'} — qual?` : 'Modalidade'}
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {choices.map((m) => (
                <button key={m} type="button" onClick={() => setModalityId(m)}
                  className={cn('px-3 py-1.5 rounded-full text-xs border min-h-[36px]', modalityId === m ? 'bg-edn-primary text-edn-on-primary border-edn-primary font-semibold' : 'border-zinc-700 text-zinc-300 hover:border-zinc-500')}>
                  {labelOf(m)}
                </button>
              ))}
            </div>
            {prov?.normalization?.preferenceKey && !prov.normalization.preferenceKey.startsWith('manual|') && (
              <label className="flex items-center gap-2 mt-3 text-xs text-zinc-400 cursor-pointer">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--edn-primary))]" />
                Lembrar para este relógio (próximas importações iguais vêm pré-classificadas, ainda a confirmar)
              </label>
            )}
            {ms.modality_confirmed === true && modalityId === current && <p className="text-[11px] text-edn-success mt-2 flex items-center gap-1"><Check className="h-3 w-3" />Confirmada por você</p>}
          </section>

          {sessionTypes.length > 0 && (
            <section>
              <p className="text-sm font-semibold text-zinc-100">Tipo de sessão</p>
              <div className="flex flex-wrap gap-2 mt-2">
                {sessionTypes.map((s) => (
                  <button key={s.id} type="button" onClick={() => setSessionType(sessionType === s.id ? null : s.id)}
                    className={cn('px-3 py-1.5 rounded-full text-xs border min-h-[36px]', sessionType === s.id ? 'bg-zinc-100 text-zinc-900 border-zinc-100 font-semibold' : 'border-zinc-700 text-zinc-300 hover:border-zinc-500')}>
                    {s.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section>
            <p className="text-sm font-semibold text-zinc-100">Esforço percebido (1 a 10)</p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((v) => (
                <button key={v} type="button" onClick={() => setRpe(rpe === v ? '' : v)}
                  className={cn('h-9 w-9 rounded-lg text-xs border', rpe === v ? 'bg-edn-primary text-edn-on-primary border-edn-primary font-bold' : 'border-zinc-700 text-zinc-300 hover:border-zinc-500')}>{v}</button>
              ))}
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">Entra como sRPE na carga da sessão. Sem FC, é a única medida de intensidade.</p>
          </section>

          {fields.length > 0 && (
            <section className="space-y-2">
              <p className="text-sm font-semibold text-zinc-100">Detalhes de {def ? labelOf(modalityId) : 'atividade'}</p>
              {fields.map((f) => f.kind === 'choice' ? (
                <div key={f.key}>
                  <p className="text-xs text-zinc-400 mb-1">{f.label}</p>
                  <div className="flex flex-wrap gap-2">
                    {(f.choices ?? []).map((c) => (
                      <button key={c} type="button" onClick={() => setSpecific((s) => ({ ...s, [f.key]: s[f.key] === c ? '' : c }))}
                        className={cn('px-3 py-1.5 rounded-full text-xs border min-h-[36px]', specific[f.key] === c ? 'bg-zinc-100 text-zinc-900 border-zinc-100 font-semibold' : 'border-zinc-700 text-zinc-300')}>{c}</button>
                    ))}
                  </div>
                </div>
              ) : (
                <label key={f.key} className="block">
                  <span className="text-xs text-zinc-400">{f.label}</span>
                  <input type="number" inputMode="numeric" min={0} value={specific[f.key] ?? ''} onChange={(e) => setSpecific((s) => ({ ...s, [f.key]: e.target.value }))}
                    className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" placeholder="—" />
                </label>
              ))}
            </section>
          )}

          <section>
            <p className="text-sm font-semibold text-zinc-100">Observações</p>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Como foi, desconfortos, o que o relógio não captou…"
              className="mt-2 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100" />
          </section>

          {missing.length > 0 && (
            <p className="text-[11px] text-zinc-500">O que o relógio não enviou: {missing.join(' · ')}. Nada disso é inventado; o que você informar aqui fica marcado como informado por você.</p>
          )}
        </div>

        <div className="p-4 border-t border-zinc-800 flex gap-2">
          <Button variant="outline" className="flex-1 border-zinc-700 text-zinc-300" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button className="flex-1 bg-edn-primary hover:bg-edn-primary-strong text-edn-on-primary border-0" onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar'}
          </Button>
        </div>
      </div>
    </div>
  );
}
