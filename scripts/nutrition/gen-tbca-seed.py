# -*- coding: utf-8 -*-
"""Gera o seed SQL do subconjunto curado da TBCA (USP/FoRC, versao 7.3) para public.foods.
Uso: python -I scripts/nutrition/gen-tbca-seed.py --in docs/nutrition/data/tbca-subset.json --out docs/nutrition-vision-v3/sql/PROPOSAL_nv3_05_tbca_seed.sql

Fonte: TBCA (https://www.tbca.net.br) — uso NAO comercial com citacao da fonte; subconjunto curado (~260 alimentos e
preparacoes comuns), nao a base inteira. Uso comercial exige autorizacao (tbca.contato@usp.br) — ver docs/nutrition-vision-v3/06.
Valores por 100 g (bebidas e leites fluidos: por 100 ml, densidade ~1). Carboidrato = "carboidrato disponivel" (base do kcal da TBCA);
o total (c/ fibra) fica so no JSON. 'tr' (traco) vira 0; 'NA' vira NULL (NOT NULL em proteina/carbo/gordura/fibra/sodio vira 0).
Nada e inventado: acucar total nao existe na TBCA -> NULL (acucar de adicao fica so no JSON)."""
import argparse, json, re, unicodedata

ap = argparse.ArgumentParser(); ap.add_argument('--in', dest='inp', required=True); ap.add_argument('--out', required=True)
a = ap.parse_args()
_doc = json.load(open(a.inp, encoding='utf-8')); rows = _doc['itens'] if isinstance(_doc, dict) else _doc

def strip_acc(s): return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')
def q(s): return "'" + s.replace("'", "''") + "'"
def n(v, nd=1, zero_if_none=False):
    if v is None: return '0.0' if zero_if_none else 'NULL'
    return str(round(v, nd))
def comp(r, key):
    c = r['components'].get(key); return c['per100'] if isinstance(c, dict) else c

LIQUID_GROUP = ('Bebidas',)
LIQUID_NAME = re.compile(r'^(leite, vaca, (integral|desnatado|semidesnatado), flu|suco|vitamina|coco, agua|agua de coco|bebida)', re.I)

def display_name(desc):
    """'Carne, frango, peito, s/ pele, grelhada, s/ oleo, c/ sal' -> 'Frango peito sem pele grelhado sem óleo com sal'."""
    s = desc
    s = re.sub(r'\s*\((?:media|m[ée]dia)[^)]*\)', '', s)                    # (média de várias amostras)
    s = re.sub(r',?\s*Brasil\s*$', '', s)                                    # sufixo Brasil
    s = re.sub(r'\s*\(dado importado\)', '', s)
    s = re.sub(r'\*+', '', s)
    s = re.sub(r'\bc/\s*', 'com ', s); s = re.sub(r'\bs/\s*', 'sem ', s); s = re.sub(r'\bp/\s*', 'para ', s)
    s = re.sub(r'^Carne, (frango|bovina|su[ií]na), ', lambda m: {'frango': 'Frango, ', 'bovina': 'Carne bovina, ', 'suína': 'Carne suína, ', 'suina': 'Carne suína, '}[m.group(1).lower()], s)
    s = re.sub(r'^Peixe, [áa]gua (salgada|doce), ', '', s)
    s = re.sub(r'^Bebida alco[óo]lica( brasileira)?, ', '', s)
    s = re.sub(r'^Bebida, ', '', s)
    s = re.sub(r'^Ovo, galinha, inteiro, ', 'Ovo ', s)
    s = re.sub(r'^Ovo, galinha, ', 'Ovo ', s)
    s = re.sub(r'\s*\([^)]*\)', lambda m: m.group(0) if re.search(r'bacon|aipim|strogonoff', m.group(0), re.I) else '', s)  # tira parênteses longos, mantém apelidos úteis
    s = re.sub(r'\s*,\s*', ' ', s); s = re.sub(r'\s+', ' ', s).strip(' .')
    s = s[0].upper() + s[1:]
    return s[:120]

def state_of(nm):
    t = strip_acc(nm).lower()
    for k, v in (('grelhad', 'grelhado'), ('assad', 'assado'), ('frit', 'frito'), ('cozid', 'cozido'), ('refogad', 'cozido'), ('ensopad', 'cozido'), ('in natura', 'cru'), (' cru', 'cru')):
        if k in t: return v
    return None

out = ["-- PROPOSAL_nv3_05_tbca_seed.sql — PROPOSTA (colar no SQL Editor; o codigo tolera ausencia). Idempotente.",
       "-- Subconjunto CURADO da TBCA — Tabela Brasileira de Composicao de Alimentos, USP/FoRC, versao 7.3 (https://www.tbca.net.br).",
       "-- Licenca: uso NAO comercial com citacao da fonte. O app nao e comercial nesta fase; uso comercial exige autorizacao escrita",
       "-- (tbca.contato@usp.br) — ver docs/nutrition-vision-v3/06-FOOD-SOURCE-STRATEGY.md. Nao e a base inteira: ~%d preparacoes e" % len(rows),
       "-- alimentos comuns do prato brasileiro, escolhidos por scripts/nutrition (curadoria) e gerados por scripts/nutrition/gen-tbca-seed.py.",
       "-- Valores por 100 g (bebidas/leites fluidos: 100 ml). Carboidrato = disponivel (base do kcal TBCA). 'tr' = 0; ausente = NULL",
       "-- (proteina/carbo/gordura/fibra/sodio sao NOT NULL em foods -> 0). source = 'tbca', external_source_id = codigo TBCA, verified = true.",
       "-- Exige: indice unico (lower(name), lower(coalesce(brand,'')), source) e colunas da migracao nv3_01 (external_source_id, state, verified).", "",
       "insert into public.foods (name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat, source, search_terms, external_source_id, country, verified, state) values"]
vals = []; seen = set(); skipped = []
for r in rows:
    kcal = comp(r, 'Energia_kcal')
    if kcal is None: skipped.append(r['codigo']); continue
    name = display_name(r['nome_tbca'])
    key = name.lower()
    if key in seen: skipped.append(r['codigo'] + ' (nome duplicado)'); continue
    seen.add(key)
    unit = 'ml' if (r['grupo'] in LIQUID_GROUP or LIQUID_NAME.search(strip_acc(r['nome_tbca']))) else 'g'
    carbs = comp(r, 'Carboidrato disponível')
    if carbs is None: carbs = comp(r, 'Carboidrato total')
    terms = ' '.join(dict.fromkeys((strip_acc(name).lower() + ' ' + strip_acc(r.get('rotulo_curadoria') or '').lower() + ' ' + strip_acc(r['grupo']).lower() + ' tbca ' + r['codigo'].lower()).split()))
    state = state_of(name)
    vals.append("(%s, NULL, 100, %s, %s, %s, %s, %s, %s, %s, NULL, %s, 'tbca', %s, %s, 'br', true, %s)" % (
        q(name), q(unit), n(kcal, 0), n(comp(r, 'Proteína'), 1, True), n(carbs, 1, True), n(comp(r, 'Lipídios'), 1, True),
        n(comp(r, 'Fibra alimentar'), 1, True), n(comp(r, 'Sódio'), 1, True), n(comp(r, 'Ácidos graxos saturados')), q(terms[:200]), q(r['codigo']), q(state) if state else 'NULL'))
out.append(',\n'.join(vals))
out.append("on conflict (lower(name), lower(coalesce(brand, '')), source) do nothing;")
out.append("")
out.append("-- conferencia: select source, verified, count(*) from public.foods group by 1,2 order by 1;")
out.append("-- rollback: delete from public.foods where source = 'tbca';")
open(a.out, 'w', encoding='utf-8', newline='\n').write('\n'.join(out))
print('ok', len(vals), 'alimentos ->', a.out, '| pulados:', skipped)
