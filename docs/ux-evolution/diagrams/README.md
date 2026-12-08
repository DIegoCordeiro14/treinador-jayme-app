# Diagramas de navegação

Arquivos Mermaid: `navegacao-atual.mmd` e `navegacao-proposta.mmd` (abrem em qualquer visualizador Mermaid; no VS Code, extensão "Markdown Preview Mermaid Support"). Abaixo, a mesma informação em texto.

## Atual (`main@dd873e5`)

```
Celular                                   Web
┌─────────────────────────────┐           ┌──────────────────────────────────┐
│ ☰ Coach EDN (título fixo) 🔔│           │ Sidebar: 9 grupos / 18 itens     │
│ ...                         │           │  Hoje · Treino · Endurance ·     │
│ Início Treinos Coach Evol. ≡│           │  Nutrição · Corpo · Saúde ·      │
└─────────────────────────────┘           │  Coach e dados · Comunidade ·    │
   ☰ e ≡ abrem a MESMA gaveta             │  Conta (inclui "Atualizações")   │
   (18 itens, 2 toques para                └──────────────────────────────────┘
    Calendário, Nutrição, Cardio, Perfil)
Rotas sem menu: /app/treinos/[id], /executar, /importar, /app/debug/health
Peso: Perfil "Atualizar peso" → Evolução (aba Bioimpedância) → "Registrar Bioimpedância"
```

Problemas que o diagrama expõe: duas entradas para o mesmo menu; Nutrição e Calendário (uso diário) a 2 toques; Coach e Evolução (consulta) na barra; "Atualizações" no Web; nenhuma ação de registro global; rota de debug acessível.

## Proposta

```
Celular                                   Web
┌─────────────────────────────┐           ┌──────────────────────────────────┐
│ ‹ Título da tela    ✦   🔔  │           │ [+ Registrar]  ⌕ Buscar  Ctrl+K  │
│ ...                     (+) │           │ PRINCIPAL  Início Treinos        │
│ Início Treinos Calend. Nutr. Mais        │            Calendário Nutrição  │
└─────────────────────────────┘           │ ACOMPANHAMENTO Evolução Cardio   │
   (+) → Peso · Refeição · Atividade ·    │            Histórico Condições   │
         Agendar · Bioimpedância ·        │ INTELIGÊNCIA Coach · Central     │
         Condição/exame · Coach           │ COMUNIDADE Feed Ranking Equipes  │
   ✦ → Coach já no contexto da tela       │            Desafios Conquistas   │
   Mais → Acompanhamento, Inteligência,   │ CONFIGURAÇÕES Perfil ·           │
          Comunidade, Configurações,      │            Dispositivos e sync   │
          Atualizações (só Android)       └──────────────────────────────────┘
Peso: card Peso no Início / (+) / Perfil / Evolução / Coach → folha de 1 campo → Salvar
```

Regras: toda tela tem título; uma entrada por menu; registro a 1 toque de qualquer tela; Coach a 1 toque de qualquer tela; Nível 3 (análises) sempre recolhido, nunca removido.
