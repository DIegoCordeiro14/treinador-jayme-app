# Auditoria de qualidade da base `foods`

Gerado em 2026-12-08T14:33:32.145Z por `scripts/nutrition/audit-foods-quality.ts` (só leitura). 446 registros.

## Por fonte

| fonte | registros | high | medium | low | serving_size ≠ 100 |
|---|---|---|---|---|---|
| edn_base | 249 | 249 | 0 | 0 | 81 |
| taco | 197 | 197 | 0 | 0 | 0 |

## Bandeiras

| flag | registros |
|---|---|

## Registros marcados (0)

| fonte | nome | unid | kcal/100 | P | C | G | flags |
|---|---|---|---|---|---|---|---|

## Como ler

- `atwater_mismatch` em fonte oficial (TACO/edn_base) não é erro: álcool, fibra, polióis e arredondamento de tabela não cabem em 4/4/9 — o motor preserva a kcal e mostra a flag.
- `low` só é bloqueante para cache do Open Food Facts; registros próprios marcados `low` devem ser revisados manualmente (e, com a migração 01, receber `quality_flags`).
- `serving_size ≠ 100`: a rota/UI devem exibir "por {serving_size} {unidade}", nunca "por 100".
