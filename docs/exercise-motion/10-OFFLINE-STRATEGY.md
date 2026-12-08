# 10 — Estratégia offline para a mídia de exercícios

> Desenho. Baseado em `public/sw.js` (v5: `coach-edn-v5`, cache-first só para `/_next/static/`, `/icons/`, `manifest.json`;
> `/api/*` network-only; nada de `/app/*` no cache) e em `src/lib/offline-queue.ts` (fila de escrita).
> Princípio herdado do SW atual: dados do atleta não ficam no aparelho; **mídia de exercício não é dado do atleta** e pode ficar — desde que a licença permita.

---

## 1. Onde a mídia fica

- **Cache Storage** com um cache próprio: `coach-edn-motion-v1`, separado de `coach-edn-v5` (assets do app). Motivos: ciclo de vida diferente (o SW apaga caches antigos no `activate` — o cache de mídia não pode ser apagado a cada deploy), limite próprio e limpeza pelo usuário sem tocar no shell do app.
- O SW de hoje ignora requisições cross-origin (`url.origin !== self.location.origin`). As URLs do bucket são `https://<proj>.supabase.co/...`, portanto **é preciso adicionar uma rota explícita** no `fetch` para `https://<proj>.supabase.co/storage/v1/object/public/exercise-media/` com estratégia **cache-first** (os objetos são imutáveis). Esboço da mudança (para a fase de implementação, não agora):

```js
// public/sw.js — ESBOÇO (não aplicado)
const MOTION_CACHE = 'coach-edn-motion-v1';
const MOTION_PREFIX = '/storage/v1/object/public/exercise-media/';

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== MOTION_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const isMotion = url.hostname.endsWith('.supabase.co') && url.pathname.startsWith(MOTION_PREFIX);
  if (event.request.method === 'GET' && isMotion) {
    // cache-first; NÃO grava no cache aqui — quem grava é o gerenciador (só Wi-Fi, só offline_allowed)
    event.respondWith(caches.open(MOTION_CACHE).then((c) => c.match(event.request, { ignoreVary: true })).then((hit) => hit || fetch(event.request)));
    return;
  }
  // …resto igual ao v5
});
```

- **Range requests**: `<video>` no Chrome/WebView costuma pedir `Range: bytes=0-`. `cache.match` ignora cabeçalhos de range e devolve o corpo inteiro com 200; Chromium aceita isso para arquivos pequenos (< 1 MB) e faz o seek em memória. Para robustez, o gerenciador grava a resposta completa (sem `Range`) e, no `fetch`, se a requisição tiver `Range`, o SW fatia o `ArrayBuffer` e responde `206` — padrão conhecido, ~25 linhas.
- **Android (Capacitor)**: o WebView carrega a web da Vercel, então o SW e o Cache Storage funcionam como no Chrome. Não há cópia em arquivo nativo nesta fase (evita duplicar mídia e simplifica o "limpar").

---

## 2. O que baixar e em que ordem (lista priorizada)

O gerenciador (`src/lib/motion-cache.ts`, proposto) monta um **manifesto** a partir da view aprovada e das telas do atleta, e processa na ordem:

| Prioridade | Conjunto | Fonte | Tamanho típico |
|---|---|---|---|
| P0 | **Treino de hoje** (todos os exercícios do dia ativo, ângulo padrão, mp4 + poster + thumb) | plano ativo + dia de hoje | 8 ex × ~300 KB ≈ 2,5 MB |
| P1 | **Semana** (demais dias do plano ativo) | plano ativo | 4 dias × 2,5 MB ≈ 10 MB |
| P2 | **Favoritos** | `favorite_exercises` do perfil | variável |
| P3 | **Recentes** (últimos 30 dias de séries registradas) | histórico | variável |
| P4 | **Planejados** (calendário próximos 14 dias fora do plano ativo) | planejamento | variável |
| — | Ângulos secundários, WebP animado | só sob demanda (toque em "baixar ângulos") | |

Regras:
- Só entram mídias com `offline_allowed = true`. As demais nunca são gravadas, nem por toque manual.
- Download acontece em **fila sequencial** (1 por vez) com `AbortController`; pausa quando a sessão de treino está ativa com GPS (não competir com rede/bateria do Multisport) e quando a fila offline de escrita (`offline-queue.ts`) está descarregando (`flushQueue`) — a escrita do atleta tem prioridade.
- Re-avaliação do manifesto: ao abrir o app, ao trocar plano ativo e 1× por dia.

---

## 3. Limite de armazenamento

- Teto padrão **150 MB** para `coach-edn-motion-v1` (configurável em "Ajustes → Demonstrações offline": 50 / 150 / 300 MB).
- Antes de gravar: `navigator.storage.estimate()`; se `quota - usage < 2 × tamanho` → não grava e mostra "Espaço do aparelho quase cheio".
- Evicção **LRU por manifesto**: quando o teto é atingido, remove primeiro o que não está em P0–P1 e tem `lastUsed` mais antigo (índice em IndexedDB pequeno: `url, mediaId, size, priority, lastUsed, cachedAt`).
- `navigator.storage.persist()` é pedido uma vez após o primeiro download concluído, para o sistema não limpar o cache sob pressão de disco. Se negado, segue funcionando; o estado "não disponível offline" cobre o caso.

---

## 4. Só por Wi-Fi

Detecção em camadas (a primeira que responder decide):

1. **Capacitor** (Android): `@capacitor/network` → `Network.getStatus()` com `connectionType: 'wifi' | 'cellular' | 'none' | 'unknown'`; ouvir `networkStatusChange`. Fonte mais confiável no app nativo.
2. **Network Information API** (Chrome/WebView): `navigator.connection.type === 'wifi'` quando disponível; `navigator.connection.saveData === true` → trata como "não baixar".
3. **Sem informação** (Safari, Firefox): considera "desconhecido" → **não baixa automaticamente**; só por toque explícito com aviso "Pode usar dados móveis".

Preferências do usuário (em `localStorage` + perfil quando logado): `motionDownload: 'wifi' | 'always' | 'never'` (padrão `wifi`). Download automático também respeita `prefers-reduced-data` quando o navegador expõe.

---

## 5. Gerenciamento (tela "Demonstrações offline")

Mockup em `11-WEB-MOCKUPS.md` / `12-ANDROID-MOCKUPS.md` (tela 10). Funções:

- Uso atual: barra "87 MB de 150 MB" + contagem "42 exercícios disponíveis offline".
- Lista por conjunto (Hoje, Semana, Favoritos, Recentes, Planejados) com tamanho e botão "Baixar agora" / "Remover".
- Preferência de rede (Wi-Fi / sempre / nunca) e teto.
- "Limpar tudo" com `ConfirmDialog` (texto: "As demonstrações serão baixadas de novo quando houver Wi-Fi. Seus treinos e registros não são afetados.").
- Estado por mídia visível no player: ícone de nuvem riscada = não baixado; check = disponível offline; cadeado = licença não permite offline.

---

## 6. Estados explícitos no player

| Situação | O que aparece | Nunca |
|---|---|---|
| Offline, mídia cacheada | Toca normalmente (sem aviso extra) | — |
| Offline, mídia não cacheada, poster cacheado | Poster + faixa "Não disponível offline" + "Baixar quando estiver no Wi-Fi" | Poster sem rótulo (pareceria animação travada) |
| Offline, nada cacheado | Placeholder cinza com ícone + "Não disponível offline" + instruções em texto | — |
| Online, `offline_allowed = false` | Toca normalmente; ícone de cadeado com tooltip "Só com internet (licença)" | Botão de download |
| Economia de dados ativa | Poster + "Tocar (usa dados)" | Autoplay |

Regra fixa do produto: **nunca uma imagem estática fingindo ser animação**. Todo poster exibido fora do estado `loading` leva o rótulo "Imagem estática" ou "Não disponível offline".

---

## 7. Relação com o SW atual

- Mantém `CACHE_NAME = 'coach-edn-v5'` e toda a política de não guardar `/app/*`. A mídia não é página autenticada e não carrega PII.
- Logout: a mídia **pode** permanecer (não identifica ninguém). Mas, por coerência com a regra de dados do atleta, o manifesto (IndexedDB) é apagado no logout; o cache LRU é limpo na próxima abertura se nenhum usuário reclamar as entradas em 30 dias.
- Versão do cache sobe (`motion-v2`) apenas se o formato das entradas mudar; mudar mídia não exige nova versão (URLs versionadas).

---

## 8. Riscos

| Risco | Mitigação |
|---|---|
| Cache Storage apagado pelo sistema | `persist()`; estado explícito; re-download automático em Wi-Fi |
| Download de 10 MB em 3G sem querer | Padrão Wi-Fi; detecção em camadas; "desconhecido" = não baixa |
| `Range` mal atendido em algum WebView | Resposta `206` fatiada no SW; arquivos ≤ 400 KB |
| Quota baixa em aparelho fraco | Teto 50 MB automático quando `quota < 1 GB` |
| Licença revogada depois do download | `offline_allowed` vira false → próxima sincronização do manifesto remove a entrada |
