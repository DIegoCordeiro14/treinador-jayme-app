// Fontes dos dados nutricionais — créditos exigidos pelas licenças (TACO: reprodução com citação; TBCA: uso não comercial
// com citação, subconjunto curado; Open Food Facts: ODbL)
// e explicação, em PT-BR direto, do que é verificado e do que é estimativa. Referência: docs/nutrition-vision-v3/06-FOOD-SOURCE-STRATEGY.md
import { Database, ShieldCheck, Globe, Sparkles } from 'lucide-react';

export const NUTRITION_SOURCES = [
  { key: 'taco', icon: ShieldCheck, title: 'TACO — Tabela Brasileira de Composição de Alimentos', badge: 'verificado',
    text: 'NEPA/UNICAMP, 4ª edição (2011). Alimentos brasileiros analisados em laboratório. Reprodução permitida com citação da fonte.', url: 'https://www.nepa.unicamp.br/taco' },
  { key: 'tbca', icon: ShieldCheck, title: 'TBCA — Tabela Brasileira de Composição de Alimentos', badge: 'verificado',
    text: 'USP/FoRC, versão 7.3. Preparações brasileiras como se come em casa (arroz com óleo e sal, feijão com tempero, frango grelhado). Subconjunto curado, uso não comercial com citação da fonte.', url: 'https://www.tbca.net.br' },
  { key: 'edn_base', icon: Database, title: 'Base própria Coach EDN', badge: 'verificado',
    text: 'Entradas curadas pela equipe (pratos e preparos comuns, água, café, chá). Valores por 100 g/ml ou por porção indicada.' },
  { key: 'off', icon: Globe, title: 'Open Food Facts', badge: 'não verificado',
    text: 'Base colaborativa de produtos com código de barras, licença ODbL. Rótulos digitados por voluntários: o app checa consistência antes de usar e marca o que não bate.', url: 'https://br.openfoodfacts.org' },
  { key: 'ai_estimate', icon: Sparkles, title: 'Estimativa por IA', badge: 'estimativa',
    text: 'Só quando nenhuma base tem o alimento. Valores típicos, rotulados como estimativa, nunca gravados na base. Confira antes de confirmar.' },
] as const;

export function sourceBadge(origin?: string | null, qualityLevel?: 'high' | 'medium' | 'low' | null): { label: string; tone: 'ok' | 'warn' | 'info' } {
  if (origin === 'ai_estimate') return { label: 'estimativa', tone: 'warn' };
  if (origin === 'off') return qualityLevel === 'low' ? { label: 'rótulo inconsistente', tone: 'warn' } : { label: 'não verificado · OFF', tone: 'info' };
  if (origin === 'taco') return { label: 'TACO', tone: 'ok' };
  if (origin === 'tbca') return { label: 'TBCA', tone: 'ok' };
  return { label: 'verificado', tone: 'ok' };
}

export function NutritionSources({ compact = false }: { compact?: boolean }) {
  return (
    <section aria-label="Fontes dos dados nutricionais" className="space-y-3">
      {!compact && <p className="text-xs text-zinc-400">De onde vêm os números: a IA identifica o alimento e estima a porção; as calorias e macros vêm sempre destas bases, calculadas pelo app.</p>}
      <ul className="space-y-2">
        {NUTRITION_SOURCES.map((s) => {
          const Icon = s.icon;
          const tone = s.badge === 'verificado' ? 'text-edn-success border-edn-success/40' : s.badge === 'estimativa' ? 'text-amber-300 border-amber-300/40' : 'text-sky-300 border-sky-300/40';
          return (
            <li key={s.key} className="flex gap-3 rounded-xl border border-zinc-800 bg-black/20 p-3">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-zinc-100">{s.title} <span className={`ml-1 rounded-full border px-1.5 py-0.5 text-[10px] ${tone}`}>{s.badge}</span></p>
                {!compact && <p className="mt-0.5 text-xs text-zinc-400">{s.text}</p>}
                {'url' in s && s.url && <a href={s.url} target="_blank" rel="noreferrer" className="text-[11px] text-sky-300 underline-offset-2 hover:underline">{s.url}</a>}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-zinc-500">Dados do Open Food Facts © colaboradores, licença Open Database License (ODbL). TACO © NEPA/UNICAMP, citada conforme a licença da tabela. TBCA © USP/FoRC (tbca.net.br), subconjunto usado sem fins comerciais, com citação.</p>
    </section>
  );
}
