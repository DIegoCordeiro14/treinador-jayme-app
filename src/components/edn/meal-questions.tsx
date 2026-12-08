'use client';

// Perguntas da revisão (NV3 · telas 9/15/16): esclarecimento de alto impacto (máx. 2), ingredientes ocultos
// (sim / não / não sei — sem contar duas vezes) e fração consumida da embalagem. Nenhuma resposta é assumida.
import { HelpCircle } from 'lucide-react';

export interface ClarificationQuestion { itemId: string; question: string; options: string[]; impact: 'alto' | 'medio' | 'baixo' }
const IMPACT_ORDER: Record<string, number> = { alto: 0, medio: 1, baixo: 2 };

export function pickQuestions(qs: ClarificationQuestion[] | null | undefined, max = 2): ClarificationQuestion[] {
  return [...(qs ?? [])].sort((a, b) => IMPACT_ORDER[a.impact] - IMPACT_ORDER[b.impact]).slice(0, max);
}

export function ClarificationQuestions({ questions, answered, onAnswer }: { questions: ClarificationQuestion[]; answered: Record<string, string>; onAnswer: (q: ClarificationQuestion, option: string) => void }) {
  const open = questions.filter((q) => !answered[q.itemId + q.question]);
  if (!open.length) return null;
  return (
    <div className="rounded-lg border border-edn-cardio/30 bg-edn-cardio/5 p-2 space-y-2">
      {open.map((q) => (
        <div key={q.itemId + q.question} role="group" aria-label={q.question}>
          <p className="text-[11px] font-semibold text-zinc-100 flex items-center gap-1"><HelpCircle className="h-3.5 w-3.5 text-edn-cardio" aria-hidden="true" /> {q.question} <span className="text-[10px] font-normal text-zinc-500">· impacto {q.impact}</span></p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {q.options.map((o) => <button key={o} type="button" onClick={() => onAnswer(q, o)} className="rounded-full border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-200 min-h-[32px] hover:border-edn-cardio">{o}</button>)}
          </div>
        </div>
      ))}
    </div>
  );
}

const HIDDEN_PT: Record<string, { label: string; query: string; grams: number }> = {
  oleo: { label: 'óleo no preparo', query: 'óleo de soja', grams: 8 }, azeite: { label: 'azeite', query: 'azeite', grams: 8 }, manteiga: { label: 'manteiga', query: 'manteiga', grams: 8 },
  molho: { label: 'molho', query: 'molho', grams: 30 }, maionese: { label: 'maionese', query: 'maionese', grams: 15 }, acucar: { label: 'açúcar', query: 'açúcar', grams: 10 }, mel: { label: 'mel', query: 'mel', grams: 15 },
  queijo: { label: 'queijo ralado/derretido', query: 'queijo', grams: 20 }, creme_de_leite: { label: 'creme de leite', query: 'creme de leite', grams: 30 }, farinha: { label: 'farinha (empanado/espessante)', query: 'farinha de trigo', grams: 15 },
};

/** Pergunta por ingrediente oculto distinto; óleo não aparece quando algum item já é frito/empanado (dupla contagem). */
export function HiddenIngredientQuestions({ hidden, alreadyFried, answered, onAnswer }: { hidden: string[]; alreadyFried: boolean; answered: Record<string, 'sim' | 'nao' | 'naosei'>; onAnswer: (key: string, answer: 'sim' | 'nao' | 'naosei', add?: { query: string; grams: number }) => void }) {
  const keys = Array.from(new Set(hidden)).filter((k) => HIDDEN_PT[k] && !answered[k] && !(alreadyFried && k === 'oleo'));
  if (!keys.length) return null;
  return (
    <div className="rounded-lg border border-edn-warning/30 bg-edn-warning/5 p-2 space-y-2">
      <p className="text-[11px] text-edn-warning font-semibold">Tinha algo que a foto não mostra? Só soma o que você confirmar.</p>
      {keys.map((k) => {
        const h = HIDDEN_PT[k];
        return (
          <div key={k} role="radiogroup" aria-label={`Tinha ${h.label}?`} className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-zinc-200 mr-1">{h.label}?</span>
            <button type="button" role="radio" aria-checked="false" onClick={() => onAnswer(k, 'sim', { query: h.query, grams: h.grams })} className="rounded-full border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-200 min-h-[32px]">✓ sim (~{h.grams} g)</button>
            <button type="button" role="radio" aria-checked="false" onClick={() => onAnswer(k, 'nao')} className="rounded-full border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-200 min-h-[32px]">✗ não</button>
            <button type="button" role="radio" aria-checked="false" onClick={() => onAnswer(k, 'naosei')} className="rounded-full border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-400 min-h-[32px]">? não sei</button>
          </div>
        );
      })}
    </div>
  );
}

/** Fração consumida da embalagem (tela 15): a foto não comprova consumo total. */
export function ConsumptionFraction({ packageQty, unit, value, onChange }: { packageQty: number; unit: string; value: number; onChange: (qty: number) => void }) {
  const opts: [string, number][] = [['inteira', 1], ['metade', 0.5], ['um quarto', 0.25]];
  const current = opts.find(([, f]) => Math.abs(packageQty * f - value) < 0.5)?.[0] ?? 'personalizado';
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Quanto da embalagem você consumiu">
      <span className="text-[10px] text-zinc-500">consumiu:</span>
      {opts.map(([l, f]) => <button key={l} type="button" role="radio" aria-checked={current === l} onClick={() => onChange(Math.round(packageQty * f))} className={`rounded-full border px-2 py-0.5 text-[10px] min-h-[28px] ${current === l ? 'border-edn-primary text-edn-primary' : 'border-zinc-700 text-zinc-300'}`}>{l}</button>)}
      <span className="text-[10px] text-zinc-500">{value} {unit} de {packageQty} {unit}{value > packageQty ? ' · acima da embalagem' : ''}</span>
    </div>
  );
}
