# 25 — Auditoria de segurança (nutrição)

Escopo: RLS, permissões do catálogo, storage, credenciais, retenção, logs, isolamento. Fontes: `pg_policies`, `storage.buckets`, código em `64dab82`.

## Achados

| # | Severidade | Achado | Evidência | Correção proposta |
|---|---|---|---|---|
| S1 | **Alta** | Catálogo compartilhado gravável por qualquer usuário autenticado | `foods_insert_off_cache`: check só em `source`, `serving_size`, unidade, faixa de kcal. Nome, marca, macros, `search_terms` livres. Linha aparece para **todos** (`Authenticated read foods`) | `sql/PROPOSAL_nv3_01_foods_quality.sql`: `DROP POLICY`, RPC `cache_off_food` SECURITY DEFINER com validação, código de barras obrigatório, limite 60/dia/usuário, `verified=false`, `uid` no rastro. UI marca "não verificado"; `pickBest` prefere verificado |
| S2 | Média | Sem `UPDATE`/`DELETE` policy em `foods` para usuários (bom), mas também sem `updated_at` → cache nunca expira | esquema | coluna `updated_at`/`source_date`; job de revalidação por código de barras a cada 180 d |
| S3 | Média | Proveniência perdida no `food_logs` (fonte nutricional, método da quantidade) | esquema de `food_logs` | migração 02 |
| S4 | Média | `nutrition_vision_events` sem `model`/`prompt_version` → impossível auditar que versão produziu que erro | esquema | migração 02 |
| S5 | Baixa | Edição em `today-meals.tsx` escala macros no cliente sem validação servidor | código | trigger/RPC que recalcula a partir de `food_id` quando existir |
| S6 | Baixa | Fotos órfãs ao excluir item; `delete-account` lista só 1 000 objetos | código | remover `photo_path` no delete; paginar `list()` |
| S7 | Info | Chaves de IA só no servidor (`process.env.ANTHROPIC_API_KEY`), nenhuma no cliente; `.env.local` local só tem `NEXT_PUBLIC_*` | grep | manter; OCR/barcode on-device não precisam de chave |
| S8 | Info | Imagem base64 ≤ 7 MB validada por zod; conteúdo da imagem nunca é logado | `validate.ts` | manter; **texto de rótulo/OCR deve ser passado ao modelo dentro de bloco de dados, nunca como instrução** (BLOCO 15) |
| S9 | Info | Bucket `meal-photos` privado, policies próprias (read/insert/delete por dono) | `storage.buckets`, `pg_policies` | manter; URLs assinadas com TTL curto se histórico exibir fotos |
| S10 | Info | Consentimento antes da 1ª foto, opção de não guardar | `meal-logger.tsx` CONSENT_KEY | manter; adicionar "apagar todas as fotos" na conta |

## Isolamento entre usuários
- `food_logs`, `nutrition_vision_events`, `user_food_preferences`, `user_meal_templates`: `ALL` com `auth.uid() = user_id` ✔.
- Tabelas novas propostas (`user_utensils`, `user_recipes`, `food_portion_corrections`) já vêm com RLS própria na migração 03.
- Único dado cruzado entre usuários: `public.foods` — por isso S1 é a prioridade.

## Fotos e privacidade (BLOCO 50/68)
- Nenhuma foto é usada para treinamento externo; chamada à API Anthropic com dados de cliente não treina modelos por padrão (confirmar no contrato/termos vigentes; registrar em `06`).
- Não registrar imagens ou nomes de alimentos em logs de servidor; `nutrition_vision_events` guarda só contagens, latência e versões.
- Retenção: proposta de política "fotos apagadas após 180 d" opcional pelo atleta.

## Testes de segurança propostos (`23-REGRESSION-TESTS.md`, cenários 33–35)
- Tentar `insert into foods` como usuário autenticado após a migração → deve falhar.
- `cache_off_food` sem código de barras → erro; com kcal 2 000 → erro; 61ª chamada no dia → erro.
- Estimativa IA nunca gera linha em `foods` (verificar contagem antes/depois).
- Ler `food_logs` de outro usuário → 0 linhas.
