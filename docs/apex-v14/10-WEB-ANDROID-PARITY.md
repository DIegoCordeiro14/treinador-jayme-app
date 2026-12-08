# 10 — Paridade Web × Android

Commit `524ccd3`. O app Android **não é um build próprio da interface**. O CI (`.github/workflows/android-build.yml`) gera um shell Capacitor 8 com `server.url = https://treinador-jayme-app.vercel.app`, ou seja, um WebView que carrega o site publicado. Mudanças de UI chegam sem novo APK. O que muda entre plataformas vem de três fontes:

1. Código que testa `window.Capacitor?.isNativePlatform()` ou usa `Capacitor.Plugins.*`.
2. Plugins instalados no CI e o plugin próprio `CoachEdnHealth` (Kotlin em `native/android`).
3. Diferenças de viewport: celular × desktop, `md:` do Tailwind.

## Matriz de diferenças

| Área | Web (navegador/PWA) | Android (APK) | Evidência |
|---|---|---|---|
| Navegação | Desktop: Sidebar fixa (6 grupos). Celular: Header + BottomNav + menu "Mais" | Igual ao celular. O botão voltar do sistema fecha o menu "Mais" porque o drawer empilha uma entrada de histórico | `src/components/layout/mobile-drawer.tsx` (`pushState({sheet:'menu'})` + `popstate`), `bottom-nav.tsx`, `sidebar.tsx` |
| Modo imersivo da execução | Desktop: a Sidebar continua visível. Celular: sem Header/BottomNav | Sem Header/BottomNav | `src/components/layout/mobile-nav.tsx` (`if (pathname.includes("/executar")) return null`) |
| Voltar na execução | `router.back()` sem confirmação; o progresso fica salvo | Voltar do sistema: fecha o sheet "Adicionar série" se aberto (`pushState({sheet:'addset'})`); senão volta à rota anterior | `executar/page.tsx` (efeito com `popstate`) |
| Voltar na corrida | Não há listener; voltar do navegador fecha o overlay junto com a página | `App.addListener('backButton')`: com corrida ativa (`running`/`acquiring`/`paused`) chama `minimizeApp()`; fora dela fecha o tracker | `src/components/cardio/running-tracker.tsx` |
| GPS | `navigator.geolocation.watchPosition` (alta precisão); para com tela apagada ou aba em segundo plano; wake lock de tela quando suportado | `BackgroundGeolocation.addWatcher` com foreground service e notificação persistente; permissões de localização em segundo plano injetadas no manifesto | `src/native/location/index.ts`; workflow (FOREGROUND_SERVICE_LOCATION, ACCESS_BACKGROUND_LOCATION) |
| Health Connect | Não existe. Importar do relógio mostra o toast "Disponível apenas no app instalado." (`fetchWatchRuns`) | Importar corridas (90 dias, GPS + FC), FC ao vivo a cada 45 s no treino, métricas/FC por série ao salvar, fila de enriquecimento, `autoSync` na nutrição, debug/health | `src/lib/wearables/*`, `src/native/health/*`, `native/android/CoachEdnHealthPlugin.kt` |
| HealthKit / iOS | — | — (só código de referência em `native/ios`; sem build iOS) | `native/ios/*` |
| Permissões de primeiro uso | Não aparece (`isNative()` falso) | Overlay único: localização, notificações, Health Connect, instalar apps; "Agora não" grava `edn_perms_done` e não pergunta de novo | `src/components/edn/first-launch-permissions.tsx` |
| Notificações | Nenhuma (SW sem push) | Pedido de permissão chama `LocalNotifications.requestPermissions`, mas **o plugin não é instalado no CI** (no-op). Única notificação real: a do foreground service do GPS | first-launch-permissions; workflow (lista de `npm install`) |
| OTA | `/app/atualizacoes` mostra que não está disponível; banner não aparece | Banner compara build (`App.getInfo`) com a última Release `apk-vN` do GitHub; central baixa com `Filesystem.downloadFile` e instala com `FileOpener` (exige REQUEST_INSTALL_PACKAGES) | `apk-update-banner.tsx`, `update-manager.tsx`, workflow ("Publish Release") |
| Câmera/arquivos | `<input type=file>`: foto de refeição com `capture="environment"`, bioimpedância, documento médico, ficha de treino (image/*, PDF), avatar | Mesmo input dentro do WebView; depende do file chooser do Capacitor/WebView | `meal-logger.tsx`, `evolucao/page.tsx`, `condicoes/page.tsx`, `ia/page.tsx`, `avatar-uploader.tsx` |
| Voz na refeição | `SpeechRecognition`/`webkitSpeechRecognition` (Chrome desktop/Android) | WebView do Android normalmente não expõe a API; o código mostra "Voz indisponível neste dispositivo — use texto" | `meal-logger.tsx` (`onVoice`) |
| Compartilhar corrida (Story) | Web Share com arquivo (`navigator.canShare`) ou download | Tenta `Filesystem` + `Share`; **`@capacitor/share` não é instalado**, então cai no `FileOpener` ou no Web Share do WebView | `run-detail-modal.tsx` (`saveOrShare`) |
| Timer de descanso | Bipes (WebAudio) e `navigator.vibrate`; cronômetro por timestamp | Igual; não há notificação nativa nem alarme em segundo plano | `rest-timer.tsx` |
| Persistência do treino | `localStorage` + `visibilitychange`/`pagehide` | Igual (WebView) | `executar/page.tsx` |
| Corrida interrompida | Retomável via `active_cardio_sessions` (servidor) | Igual | `running-tracker.tsx` |
| Offline | Fila em `localStorage`, SW com cache de navegação | Fila igual; o WebView carrega o site remoto, então abrir o app sem rede depende do cache do WebView/SW | `offline-queue.ts`, `public/sw.js` |
| Safe areas | `env(safe-area-inset-*)` no RestTimer e no sheet "Adicionar série"; `pt-safe` no Header; `--safe-area-top` no banner offline | `android.adjustMarginsForEdgeToEdge: 'force'` no capacitor.config gerado | `rest-timer.tsx`, `header.tsx`, `offline-queue-flusher.tsx`, workflow |
| Bateria | — | MainActivity gerada no CI pede isenção de otimização de bateria na 1ª execução | workflow ("Pedir isencao de otimizacao de bateria") |
| Sync em segundo plano | — | `HealthBackgroundSyncWorker.kt` é copiado para o build | workflow; `native/android/HealthBackgroundSyncWorker.kt` |
| Login Google | OAuth por redirecionamento | Mesmo fluxo dentro do WebView, com `redirectTo` para o domínio Vercel | `login/page.tsx` |
| Redefinir senha | Link do e-mail abre `/auth/reset-password` no navegador | O link abre o navegador, não o APK (não há App Links configurados no workflow) | `reset-password/page.tsx`; workflow sem intent-filter de deep link |
| PWA | Manifest + SW instaláveis | Não se aplica (já é app) | `public/manifest.json`, `pwa-register.tsx` |

## Funcionalidades só nativas (para marcar no V14)

- Importar corridas do relógio (J-20).
- FC ao vivo e fisiologia por série no treino (J-11, J-13).
- Fila de enriquecimento de FC (J-20).
- `autoSync` de métricas (J-29).
- Diagnóstico Health Connect (J-29).
- Permissões de primeiro uso (J-34).
- OTA (J-35).
- GPS com tela apagada e voltar minimizando (J-18).
- Isenção de bateria e worker de sincronização.

O V13 tem um botão "Android/Web" que só muda a moldura. Não representa nenhuma dessas diferenças e mostra "Health Connect: Demo" e "HealthKit: Demo" em ambos.

## O que não dá para verificar sem aparelho físico

`docs/KNOWN_LIMITATIONS.md` confirma que a validação em aparelho não foi executada.

1. GPS em segundo plano com tela bloqueada: o foreground service mantém a corrida? Precisão em relação a outro app?
2. `minimizeApp()` no voltar durante a corrida e o retorno ao app com a corrida ativa.
3. Health Connect real: concessão das permissões (`CoachEdnHealth.requestHealthPermissions` e `HealthPlugin`), leitura de treinos, rotas e FC; comportamento quando o Health Connect não está instalado.
4. Agendamento e execução efetivos do `HealthBackgroundSyncWorker`.
5. Fluxo OTA completo: download em `EXTERNAL`, "instalar apps desconhecidos", conflito de assinatura (keystore de debug fixo).
6. Pedido de isenção de otimização de bateria.
7. Bipes e vibração do timer de descanso com tela apagada ou app em segundo plano.
8. File chooser e câmera (`capture="environment"`) dentro do WebView para refeição, bioimpedância, documento médico, ficha e avatar.
9. `SpeechRecognition` no WebView.
10. Compartilhamento de vídeo/imagem para Story sem o plugin Share.
11. Login com Google dentro do WebView (o Google pode bloquear OAuth em WebView embutido).
12. Safe areas e edge-to-edge em aparelhos com recorte e barra de gestos.
13. Comportamento offline ao abrir o APK sem rede (site remoto + SW).
14. Se o banner de atualização e a tela de permissões aparecem uma única vez como esperado (`localStorage` do WebView).
