# 31 — Plano de reversão

**Princípio.** Cada onda é reversível de forma independente em menos de uma hora, sem perda de dados. Como a reformulação é majoritariamente de apresentação, a reversão principal é de código (deploy anterior na Vercel). Onde há mudança de dados ou contrato (ondas 3–7, só com aprovação), a estratégia é **aditiva e reversível**: novas colunas/tabelas, nunca remoção; leitura com fallback; escrita dupla quando necessário.

## 1. Mecanismos

| Mecanismo | Uso | Tempo |
|---|---|---|
| **Feature flags por onda** (`NEXT_PUBLIC_UX_WAVE_n=0/1`, lidas em `nav-config`, Início, treino-dia, Nutrição, Calendário) | desligar a onda sem redeploy de código antigo; a UI antiga continua no repositório até a onda seguinte estabilizar | minutos |
| **Redeploy da versão anterior na Vercel** (`vercel rollback` / promover deploy anterior) | qualquer regressão de UI | minutos |
| **Reverter PR** (git revert) | quando a flag não cobre | < 1 h |
| **Migrações aditivas com script de reversão** | ondas 4–7 | documentado por migração |
| **APK**: manter a release anterior publicada; OTA aponta para a tag anterior | só na onda 7 | < 1 h |

## 2. Por onda

| Onda | O que muda | Como reverter | Dados em risco |
|---|---|---|---|
| QW | correções pontuais | revert do PR específico | nenhum |
| 1 | componentes e tokens | flag `UX_WAVE_1`; revert | nenhum |
| 2 | navegação, "+", Início, folha de peso | flag `UX_WAVE_2` restaura `nav-config`/barra/Início antigos; folha de peso grava na mesma tabela de hoje | nenhum (peso vai para `body_weight_logs` como hoje) |
| 3 | edição inline, excluir sessão, execução | flag `UX_WAVE_3` esconde edição/⋯/excluir sessão; versões de plano continuam em `workout_plan_versions` | **excluir sessão é destrutivo**: implementar como soft delete (`deleted_at`) com restauração por 30 dias, como a lixeira do cardio; só então hard delete por rotina |
| 4 | folha única de atividade, Dispositivos, Strava fora do modal, edição de série | flag `UX_WAVE_4`; `performed_at` novo campo obrigatório só na UI nova (banco aceita como hoje); desconectar Strava apaga só o token (reconectável) | nenhum |
| 5 | regras de peso, metas editáveis, retroativo, edição de refeições | flags separadas: `UX_WEIGHT_PRECEDENCE`, `UX_TARGET_EDIT`, `UX_MEAL_EDIT`; precedência nova é função pura com fallback para a atual; validade da bio desligável; edição de meta grava `calorie_target` com histórico em tabela de auditoria; refeições editadas guardam versão anterior | **meta**: guardar valor anterior para restaurar; **peso**: se mudar `log_date` para timestamp, migrar aditivamente (nova coluna `measured_at`, preencher, ler com `coalesce`) |
| 6 | Coach contextual, novos tipos de ação, persistência de propostas, Evolução | flag `UX_WAVE_6`; tipos novos de ação podem ser removidos do `sanitizeActions` (propostas antigas ficam "não aplicáveis"); roteador religado é um `if` | nenhum (ações só executam com confirmação) |
| 7 | onboarding, offline, OAuth, APK | flag `UX_WAVE_7`; OAuth callback é rota nova (remover não quebra e-mail/senha); fila por usuário migra a fila antiga uma vez; APK anterior mantido | fila: migração copia itens antigos para a chave nova sem apagar a antiga até confirmar |

## 3. Gatilhos de reversão

| Sinal | Ação |
|---|---|
| Qualquer INV do `27` falha em produção | desligar a flag da onda; investigar |
| Conclusão de uma tarefa crítica (T02, T05, T06) cai abaixo do R0 na R2 | reverter a tela; nova rodada de protótipo |
| Erro 5xx acima do normal em rota tocada pela onda | redeploy anterior |
| Reclamação de dado errado (ex.: peso) após onda 5 | desligar `UX_WEIGHT_PRECEDENCE` (volta à regra atual) e comparar com a fixture 89 × 85 |
| APK com falha em aparelho | OTA aponta para a tag anterior; banner avisa |

## 4. Ordem de reversão em cascata

Se for preciso voltar tudo: 7 → 6 → 5 → 4 → 3 → 2 → 1 (flags), depois redeploy do commit anterior a `28` QW. As quick wins não são revertidas em cascata (são correções independentes).

## 5. O que nunca é revertido por reversão de código

- Registros feitos pelo usuário durante a onda (pesos, refeições, sessões, agendamentos): ficam no banco e continuam lidos pela UI antiga porque gravam nas tabelas atuais ou em colunas aditivas.
- Soft deletes: restauráveis.
- Histórico de metas: auditável.

## 6. Responsáveis e comunicação

Decisão de reverter: dono do produto. Execução: quem fez o deploy. Aviso aos alunos só se a reversão mudar algo visível que eles já usaram (texto curto no app, sem jargão).
