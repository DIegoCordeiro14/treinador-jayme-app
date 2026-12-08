# -*- coding: utf-8 -*-
"""Gera o seed SQL da Tabela TACO (NEPA/UNICAMP, 4a ed.) para public.foods.
Uso: python -I scripts/nutrition/gen-taco-seed.py --in <TACO_formatted.json> --out docs/nutrition/migrations/PROPOSAL_foods_taco_seed.sql
Fonte dos dados: TACO (reproducao permitida com citacao da fonte); JSON formatado por github.com/isaquetdiniz/taco-api (MIT).
Valores por 100 g (bebidas: 100 ml). 'Tr' (traco) vira 0; 'NA'/vazio vira NULL. Nada e inventado."""
import argparse, json, re, unicodedata

ap = argparse.ArgumentParser(); ap.add_argument('--in', dest='inp', required=True); ap.add_argument('--out', required=True)
a = ap.parse_args()
rows = json.load(open(a.inp, encoding='utf-8'))

def num(v):
    if v is None: return None
    if isinstance(v, (int, float)): return float(v)
    s = str(v).strip()
    if s in ('', 'NA', '*'): return None
    if s == 'Tr': return 0.0
    try: return float(s.replace(',', '.'))
    except ValueError: return None

def strip_acc(s): return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')
def q(s): return "'" + s.replace("'", "''") + "'"
def n(v, nd=1): return 'NULL' if v is None else str(round(v, nd))

LIQUID_CAT = 'Bebidas'
out = ["-- PROPOSAL_foods_taco_seed.sql — amplia public.foods com a Tabela TACO (NEPA/UNICAMP, 4a ed. rev. e ampl., 2011).",
       "-- Fonte: TACO (reproducao permitida com citacao da fonte); JSON formatado por github.com/isaquetdiniz/taco-api (MIT).",
       "-- Gerado por scripts/nutrition/gen-taco-seed.py. Idempotente: ON CONFLICT na chave (lower(name), lower(coalesce(brand,'')), source)",
       "-- exige o indice unico criado em PROPOSAL_foods_online.sql — rode aquele ANTES deste.",
       "-- %d alimentos, por 100 g (bebidas por 100 ml). source = 'taco'. Nada e inventado: valor ausente fica NULL." % len(rows), "",
       "insert into public.foods (name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat, source, search_terms) values"]
vals = []
seen = set()
for r in rows:
    desc = str(r.get('description') or '').strip()
    kcal = num(r.get('energy_kcal'))
    if not desc or kcal is None: continue
    cat = str(r.get('category') or '')
    # "Arroz, integral, cozido" -> nome legivel "Arroz integral cozido"; termos de busca sem acento + categoria
    name = re.sub(r'\s*,\s*', ' ', desc).strip()
    name = name[0].upper() + name[1:]
    key = name.lower()
    if key in seen: continue
    seen.add(key)
    unit = 'ml' if cat.startswith(LIQUID_CAT) else 'g'
    terms = ' '.join(dict.fromkeys((strip_acc(name).lower() + ' ' + strip_acc(cat).lower() + ' taco').split()))
    vals.append("(%s, NULL, 100, %s, %s, %s, %s, %s, %s, %s, NULL, %s, 'taco', %s)" % (
        q(name), q(unit), n(kcal, 0), n(num(r.get('protein_g'))), n(num(r.get('carbohydrate_g'))), n(num(r.get('lipid_g'))),
        n(num(r.get('fiber_g'))), n(num(r.get('sodium_mg'))), n(num(r.get('saturated_g'))), q(terms[:200])))
out.append(',\n'.join(vals))
out.append("on conflict (lower(name), lower(coalesce(brand, '')), source) do nothing;")
out.append("")
out.append("-- conferencia: select source, count(*) from public.foods group by source;")
open(a.out, 'w', encoding='utf-8', newline='\n').write('\n'.join(out))
print('ok', len(vals), 'alimentos ->', a.out)
