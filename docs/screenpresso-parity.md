# Plano do fork: gravador leve + capturas no estilo Screenpresso

Este repositório vira um fork próprio do OpenScreen, para Windows e Linux. O plano cobre quatro
frentes: o que sai do app, a separação entre editor simples e editor completo, as funcionalidades
de captura de imagem trazidas do Screenpresso e o que muda por ser um fork.

## Estado

As fases 0 a 9 (seção 9) foram implementadas na branch `fork/plano-completo`: fork (nome,
`appId`, feed de atualização, estrela; telemetria desligada, sem token), remoções, fundação
(bandeja ao fechar, mapa de atalhos, opções no HUD, documento de imagem e pastas), as duas versões
(`resources/full/`, página do NSIS, segundo `.deb`, editor simples), captura (overlay, lupa,
realce de janela, tela cheia, região anterior, seletor de cor, botão flutuante, gravação de área),
editor de imagem, galeria e junção, rolagem manual e automática, e os itens decididos em 7.8 (QR,
gerador de documentos, Android e extensão). O código está descrito em
`technical-documentation/architecture/capture.md`.

Testes de unidade cobrem as partes puras. **Falta verificar em máquina real** (checklist manual,
`technical-documentation/testing/manual-e2e-checklist.md`):

- os dois instaladores: a página do NSIS (primeira instalação, reinstalação, atualização
  silenciosa) e os dois `.deb` no Mint, Ubuntu, Debian e Zorin;
- a atualização no Linux com o `iprint-editor-completo` instalado (decisão 10);
- os subcomandos novos do `wgc-capture` (`--list-windows`, `--scroll`), que só existem num helper
  recompilado;
- no Linux: X11 (`xprop`/`xwininfo` para o realce, `xdotool` para a rolagem automática) e Wayland
  (portal de screenshot, botão flutuante sem posição garantida, sem realce de janela);
- `Ctrl+F10` ocupado por outro programa (decisão 6);
- a bandeja no Debian GNOME sem AppIndicator (decisão 8);
- o peso de cada componente de `resources/full/` (3.2), ainda não medido;
- o runner `windows-11-arm` num repositório privado (5.1);
- o WebP no ffmpeg empacotado (7.6).

Fonte das funcionalidades do Screenpresso: o manual oficial (edição de 2026, 76 páginas,
`screenpresso.com/docs/ScreenpressoHelp.pdf`). Os números entre parênteses, como (§7.4), apontam
para as seções do manual.

## 1. O produto em uma página

| # | Funcionalidade | Versão simples | Editor completo |
|---|---|---|---|
| 1 | Gravar vídeo da tela inteira, de uma janela ou de uma **área personalizada** | Sim | Sim |
| 2 | Tirar print da tela inteira ou de uma área personalizada | Sim | Sim |
| 3 | Editar prints (editor de imagem) | Sim | Sim |
| 3 | Editar vídeos | Simples: cortar e salvar em MP4 e GIF | Tudo o que o OpenScreen tem hoje |
| 4 | Juntar vários prints | Sim | Sim |
| 5 | Botão flutuante, acima de todos os programas, para gravar e tirar print | Sim | Sim |
| 6 | Continuar rodando na bandeja ao fechar a janela | Sim | Sim |
| 7 | Windows e Linux (Linux Mint, Ubuntu, Debian e Zorin) | Sim | Sim |

**Gravação, em ambas as versões:**
- áudio do microfone e do sistema;
- webcam gravada à parte, com janela de prévia flutuante (opção do usuário);
- modo de cursor;
- contagem regressiva, pausar, reiniciar e cancelar;
- ocultar ícones da área de trabalho durante a gravação (opção do usuário; só no Windows, veja
  4.4);
- zoom automático nos cliques após gravar (opção do usuário; só tem efeito no editor completo,
  veja 3.3);
- HUD na horizontal ou na vertical, com seletor de idioma.

**Só no editor completo:** toda a edição de vídeo atual, transcrição e legendas, assistente de IA,
efeitos escritos por IA, presets de estilo, servidor MCP e CLI.

**Infraestrutura, em ambas as versões:** atualização automática e aviso de versão nova,
telemetria anônima, pedido de estrela no GitHub, e interface em português (Brasil), espanhol e
inglês.

## 2. Remoções

Tudo o que não está na seção 1 sai do app.

| O que sai | Onde está | Observações |
|---|---|---|
| **macOS** inteiro | `electron/native/screencapturekit/` (Swift), `macos.entitlements`, `src/lib/nativeMacRecording.ts`, `electron/recording/nativeMacCapture*`, `electron/macSpaces.ts`, `electron/mcp/macNamedTake.ts`, `electron/mcp/mac-update-shutdown.ts`, a janela de permissões (`electron/permissions/`, `src/components/permissions/`), o backend Metal em `crates/compositor/`, os alvos `mac`/`dmg` de `electron-builder.json5`, os jobs de macOS do CI e as seções de macOS do AGENTS.md e do checklist manual. Scripts: `scripts/build-macos-*.mjs`, `build_macos.sh`, `fetch-ffmpeg-macos.mjs`, `mac-update-feed.mjs` (e teste), `macos-floor.mjs`, `check-macos-deployment-target.test.mjs`, `test-macos-audio-timeline.mjs`, `.github/scripts/macos-runner-images.test.mjs`; no `package.json`, `build:mac`, `build:native:mac`, `build:native:compositor:mac`, `fetch:ffmpeg:mac`, `test:swift:mac` e `test:sck-audio-timeline:mac`. Ícone da bandeja do macOS: `build/trayTemplate.svg` e o ramo `isMac` em `electron/main.ts` (~l.209) | 32 arquivos de `src/` e `electron/` citam `darwin` e precisam de revisão um a um. Cada `if (process.platform === "darwin")` some, e o ramo do outro lado fica. Revisar a pasta de permissões antes de apagar, porque parte dela pode servir ao Linux |
| **Notas/teleprompter** | `src/components/launch/Notes*`, `notesTeleprompter.ts`, `electron/notesPlacement.ts`, `createNotesWindow` em `electron/windows.ts`, botão no HUD | — |
| **Pacote da Microsoft Store** | alvo `appx` em `electron-builder.json5`, ramos de Store em `electron/install-channel.ts`, `build/appx/`, `build/appx-extensions.xml`, `scripts/generate-appx-assets.mjs`, `scripts/verify-appx-native.ps1`, scripts `assets:appx` e `build:win:store` do `package.json` | O instalador `.exe` (NSIS) continua e é o único canal no Windows |
| **"Save Diagnostics" e "About"** | itens da bandeja e do menu em `electron/main.ts`, `electron/about.ts`, a parte de pacote de diagnóstico em `electron/diagnostics/` | O arquivo de log do processo principal pode continuar: é infraestrutura, não funcionalidade. A licença MIT exige manter o aviso de copyright, mas o arquivo `LICENSE` no pacote basta |
| **15 idiomas** | `src/i18n/locales/` fica só com `en`, `pt-BR` e `es` | Ajustar a lista de idiomas do seletor do HUD, do `electron/i18n.ts` e do `npm run i18n:check` |
| **Site** | `website/` | Os links do README e do app para `getopenscreen.com/docs` precisam de outro destino ou sair |
| **Pacotes Linux fora do foco** | alvos `rpm`, `pacman` e `AppImage` em `electron-builder.json5`; `scripts/appimage-updates.cjs` (e teste); `nix/`, `flake.nix`, `flake.lock`, `.envrc` (`use flake`); `build/flatpak/` e `build/com.getopenscreen.OpenScreen.metainfo.xml` (nem o `electron-builder.json5` nem os scripts o citam) | Mint, Ubuntu, Debian e Zorin usam `.deb`, que fica como único pacote Linux |
| **Edição de vídeo avançada, transcrição, IA, MCP e CLI na versão simples** | — | Não saem do código: passam a ser instalados só com o editor completo (seção 3) |

**A confirmar:** `workbench/` (medição de desempenho do compositor), `tools/stt-eval` (avaliação
de transcrição) e `plugin/` (skill de agente). Não são funcionalidades do app; são ferramentas de
desenvolvimento do editor completo. Se saírem, levam junto: o `workbench/`, o
`tsconfig.workbench.json`, o `vitest.workbench.config.ts` e os scripts `wb:*` do `package.json`;
o `plugin/`, o `.claude-plugin/marketplace.json`, que o publica em nome do autor original.

### 2.1 Fora do app: arquivos do repositório

Não fazem parte do app nem servem ao fork.

| O que sai | Por quê |
|---|---|
| `.harness/`, `.rusuban/` | Configuração dos agentes do mantenedor original ("The owner is @EtienneLescot") |
| `glama.json` | Cadastro do servidor MCP no diretório Glama, com o mantenedor original |
| `crates/poc-d3d/`, `crates/x.bat` | Prova de conceito que nada liga (comentário em `scripts/before-pack.cjs`); o `x.bat` tem o caminho do Visual Studio Insiders fixo. Tirar `poc-d3d` de `members` e `default-members` em `crates/Cargo.toml` |
| `docs/3d-effects-v2.md` | Especificação de PRs abertos no repositório original |
| `docs/cli.md` | Só aponta para `website/docs/cli.md`, que sai com o site |
| `docs/assets/` (7.5 MB) | GIF e prints do README original |
| `design/` (9.1 MB), menos `design/cursors/` | Maquetes HTML e design system do editor original; nenhum código importa. `design/cursors/` fica: são as matrizes lidas por `scripts/generate-original-cursor-themes.mjs` e `generate-pixel-candy-voxels.mjs` |
| `vite.v4preview.config.ts` e a entrada dele em `.claude/launch.json` | Prévia do editor no navegador para revisão de design. Volta se for usada |
| `ROADMAP.md` | Roadmap do projeto original |

Ficam: `docs/shader-effects.md`, citado pelo código do editor completo
(`electron/mcp/effects-contract.ts`, `FloatingInspector.tsx`), e `.opencode/prompts/` (prompts
de geração de testes Playwright, servem a qualquer fork).

Somando `design/`, `docs/assets/`, `website/` e `workbench/`, o repositório perde uns 25 MB. O
instalador não muda.

## 3. Editor simples e editor completo

### 3.1 Como funciona a escolha

- **Windows:** o instalador `.exe` (NSIS) ganha uma página com a caixa "Editor de vídeo completo".
  O electron-builder não tem componentes opcionais prontos; a página entra por script NSIS
  próprio (`build/installer.nsh`, via `nsis.include` em `electron-builder.json5`). A caixa vem
  desmarcada na primeira instalação (6.7). O instalador sempre extrai `resources/full/`;
  desmarcada, a pasta é apagada logo depois. Para mudar depois, o usuário roda o instalador de
  novo: a página abre com a escolha atual, e a atualização automática (silenciosa) mantém a
  escolha anterior.
- **Linux:** o `apt` não mostra caixas de seleção. A escolha vira dois pacotes: `<nome>` (base) e
  `<nome>-editor-completo`, que depende do base e só acrescenta `resources/full/`. O segundo
  pacote é montado por script próprio (`dpkg-deb`), porque o electron-builder gera um pacote só.
- **No app:** o editor completo está ativo quando `resources/full/manifest.json` existe. A decisão
  depende do que está instalado, não de quem é o usuário, o que respeita a regra do AGENTS.md
  contra recursos bloqueados.
- **O download do Windows não fica menor:** o instalador carrega as duas versões. O que diminui é
  o espaço em disco e a memória em uso. Se o tamanho do download importar, a alternativa é baixar
  o editor completo só quando a caixa for marcada.

### 3.2 O que vai em `resources/full/`

A pasta repete o layout de `resources/` (`full/electron/native/bin/<tag>/`, `full/mediapipe/`),
então quem já procura em `<resources>` só precisa de `<resources>/full` como mais uma base. A
divisão está nos dois filtros de `extraResources` por plataforma em `electron-builder.json5`, e
`scripts/before-pack.test.mjs` confere que um é o complemento do outro.

| Componente | Arquivos | Por que só no completo |
|---|---|---|
| Compositor Rust (`crates/compositor`, addon `compositor-view-napi`) | `compositor_view.node`; no Linux também as cópias `libav*`/`libsw*` com símbolos renomeados para `osff_*`, que só ele usa | Renderiza a prévia e a exportação do editor completo. O editor simples não usa |
| Transcrição (`electron/native/whisper-stt`) | `whisper-stt-server`, `ggml*`, `whisper`, `parakeet` (e `libgomp.so.1` no Linux) | Transcrição e legendas. O modelo já é baixado na primeira vez, fora do pacote |
| Segmentação da webcam | `onnxruntime.dll` / `libonnxruntime.so` e o modelo `public/mediapipe` | Recorte de fundo da webcam, usado só na composição |
| `full/manifest.json` | Versão e lista de componentes, escrito por `scripts/before-pack.cjs` | É o que `electron/edition.ts` procura para saber que o completo está instalado |
| Código JS do editor completo, do agente e dos provedores de IA | — | Carregado com `import()` dinâmico só quando o editor completo está instalado e é aberto. O código fica no `app.asar` mesmo na versão simples (poucos MB); o que pesa é o nativo |
| Servidor MCP e CLI | — | Pedido: só no completo. O MCP já pode ser ligado e desligado e **já vem desligado** (`electron/mcp/mcp-settings-store.ts`). Continua assim |

Fica na base:

- **O ffmpeg de linha de comando e as bibliotecas dele** (`resolveFfmpeg`), que o editor simples,
  a conversão de formatos de imagem e o GIF usam. No Windows o executável que o app chama é o
  `ffmpeg-shared.exe`, ligado ao **mesmo conjunto de `av*.dll`** que o compositor carrega; por isso
  as DLLs do ffmpeg ficam na base, e o compositor, em `full/`, as encontra pela pasta da base que
  `ensureFfmpegSharedDllsOnPath` põe no `PATH` (o instalador NSIS respeita o `PATH`). No Linux o
  executável usa as bibliotecas de `helper-ffmpeg/`, que também ficam na base.
- **Os helpers de captura** (`wgc-capture` e `cursor-sampler` no Windows, `pipewire-capture` no
  Linux), porque a gravação existe nas duas versões.
- **As fontes** (`public/fonts`): o seletor de fontes do renderer também as usa.
- **As DLLs do Visual C++** (`vcomp140`, `msvcp140*`, `vcruntime140*`) vão para os dois lados
  (~2 MB): o `ggml` procura o `vcomp140` na própria pasta, e o `onnxruntime.dll` acha o CRT pela
  pasta da base no `PATH`.

No Linux o pacote base é refeito sem `full/` por `scripts/build-deb-full.mjs`
(`electron-builder --prepackaged`, para o `latest-linux.yml` ter o hash do pacote certo), e o
`iprint-editor-completo_<versão>_amd64.deb` é montado com `dpkg-deb` em `/opt/iprint/resources/full`.

**Não medi o peso de cada componente:** os binários nativos não estão compilados nesta máquina
(`electron/native/bin/` não existe). Medir no primeiro build é a primeira tarefa da fase 3.

### 3.3 Editor simples

Uma janela nova e leve, sem compositor:

- **Prévia** com o `<video>` do próprio Chromium.
- **Cortar:** marcar início e fim, e também apagar trechos do meio.
- **Salvar em MP4 e GIF** com o ffmpeg. O MP4 é recodificado só se houver corte que exija; o GIF
  usa paleta (`palettegen`/`paletteuse`).
- **Áudio:** microfone e sistema misturados no ffmpeg (`amix`).
- **Webcam:** quando gravada, entra como quadro no canto, em posição e tamanho fixos, pelo filtro
  `overlay` do ffmpeg. Proposta; o editor completo continua com os layouts todos.

O que o editor simples não faz, e o que isso causa na gravação:

- **Zoom automático:** a gravação registra os cliques, mas só o compositor desenha os zooms. Na
  versão simples a opção fica escondida.
- **Modo de cursor editável:** grava o vídeo **sem** o cursor, para ele ser desenhado depois pelo
  compositor. Na versão simples o vídeo sairia sem cursor. Por isso, na versão simples o modo de
  cursor fica fixo em "cursor do sistema", com o cursor gravado direto no vídeo.

### 3.4 Opções que hoje ficam no modo Record

"Zoom automático" e "Ocultar ícones" já são opções liga/desliga (`autoZoomEnabled` e
`hideDesktopIcons` em `electron/app-settings.ts`). Mas a tela delas é o modo Record do editor
(`src/components/ai-edition/v4/RecStage.tsx`), que só existe no editor completo. Elas passam para
as configurações do HUD (a engrenagem, `HudDeviceSettings.tsx`), junto com a nova opção "Mostrar
prévia da webcam". Assim ficam disponíveis nas duas versões.

## 4. Linux: Mint, Ubuntu, Debian e Zorin

### 4.1 X11 e Wayland

O Linux Mint (Cinnamon) usa X11. Ubuntu e Debian com GNOME usam Wayland por padrão. No Zorin,
qual dos dois é o padrão ainda precisa ser confirmado. Os dois caminhos que o app já tem
continuam: captura direta no X11 e portal + PipeWire no Wayland.

### 4.2 Limites do Wayland

Valem para Ubuntu e Debian, que usam Wayland por padrão:

- **Print sem diálogo:** a tela congelada para selecionar área precisa de uma captura da tela
  inteira. No Wayland ela passa pelo portal de screenshot, que pode pedir permissão. No GNOME
  recente, a permissão é dada uma vez por app. A verificar em cada distro alvo.
- **Atalho global:** o app já detecta quando a sessão não dá atalho global
  (`sessionGrantsGlobalShortcuts`). Nesse caso a captura fica na bandeja e no botão flutuante.
- **Botão flutuante:** no Wayland a janela não escolhe onde fica nem garante que fica por cima.
- **Detecção de janela sob o cursor:** impossível no Wayland.

### 4.3 Bandeja

O GNOME do Debian não mostra ícones de bandeja sem a extensão AppIndicator. O Ubuntu e o Zorin
trazem essa extensão; o Mint (Cinnamon) mostra a bandeja nativamente. Veja a decisão 6.8.

### 4.4 Ocultar ícones da área de trabalho

Não existe no Linux hoje: a gravação passa pelo portal, que não oferece isso (comentário em
`RecStage.tsx`). Fazer funcionar exigiria tratar cada ambiente de área de trabalho (Nemo no Mint,
DING no Ubuntu e no Zorin). Proposta: a opção aparece só no Windows, como hoje.

## 5. Fork: o que muda por não ser mais o projeto original

Fazer antes de qualquer build distribuído (fase 0):

| Ponto | Hoje | Problema | O que fazer |
|---|---|---|---|
| **Atualização automática** | `publish` em `electron-builder.json5` aponta para `getopenscreen/openscreen`; `electron/update-checker.ts` também | O fork se "atualizaria" para a versão original e perderia todas as mudanças | Apontar para o repositório do fork |
| **Telemetria** | `electron/usage-ping.ts` envia para o projeto PostHog do OpenScreen original (`POSTHOG_TOKEN`, `eu.i.posthog.com`) | Os dados de uso do fork iriam para o projeto de outra pessoa | Trocar pelo token de um projeto PostHog seu, ou deixar desligada até ter um |
| **Pedido de estrela** | `REPO_URL` em `electron/star-prompt.ts` aponta para o repositório original | Pediria estrela para o projeto original | Apontar para o fork |
| **Identidade do app** | `appId` `com.etiennelescot.openscreen`, `productName` `Openscreen`, `maintainer` do `.deb` com nome e e-mail do autor original | Com o mesmo `appId`, o fork e o original instalados juntos dividem configurações e a trava de instância única, e um fecha o outro | Nome, `appId`, ícone e `maintainer` próprios |
| **Licença** | MIT | — | Manter `LICENSE` com o copyright original e `THIRD-PARTY-NOTICES.md` |
| **README e documentos da comunidade** | `README.md` é o do original (badges, Discord, Sponsor, macOS, skill `npx skills add getopenscreen/...`); `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` e `SECURITY.md` também | Apontam para o projeto e os contatos de outra pessoa | Reescrever para o fork. O README mantém a nota de que é um fork do OpenScreen |
| **Correções do projeto original** | — | Com tantas remoções, trazer correções novas do original vira trabalho manual | Aceitar; trazer só correções pontuais, quando valer a pena |
| **Build e release no GitHub Actions** | Os workflows assumem o repositório `getopenscreen/openscreen` e os secrets dele | O build não publica neste repositório | Seção 5.1 |

### 5.1 Build no GitHub Actions

O build de distribuição continua sendo o [build.yml](../.github/workflows/build.yml), adaptado
para rodar neste repositório. Hoje o `.github/` não está commitado, então nenhum workflow roda
até ele subir.

**Gatilho: só manual.**
- `on:` fica só com `workflow_dispatch`. Sai o `push: tags: v*` (e a exclusão `!v0.0.0-*`).
- Sai o input `arch`, que só escolhia a arquitetura do macOS.
- Fica o input `release_tag`. Vazio: o run só gera artifacts. Preenchido (`v2.5.0`): cria ou
  atualiza o release no GitHub com os instaladores. O job `publish-release` já confere que a
  versão do `package.json` bate com a tag. Por isso a versão é ajustada num commit antes de rodar.

**Alvos: Windows x64, Windows arm64 e Linux.**

| Job | Fica ou sai |
|---|---|
| `build-windows` (matriz x64 e arm64, instalador NSIS) | Fica |
| `build-linux` | Fica, só com `.deb` (seção 2): `build:linux` no `package.json` passa a ser `electron-builder --linux deb`, e a lista de formatos exigidos no job acompanha |
| `build-macos` | Sai, com os secrets `MAC_*` e `APPLE_*` |
| `build-windows-store` e `publish-msstore` | Saem, com os secrets do Partner Center |
| `publish-release` | Fica. `needs` passa a ser só `build-windows` e `build-linux`. Saem a junção do `latest-mac.yml` e o passo que atualiza a página de download do site (`docs.yml`), porque o site sai |

**O que muda para rodar neste repositório.**
- **Token:** `publish-release` usa `secrets.OPENSCREEN_RELEASE_TOKEN`, que não existe aqui. Trocar
  por `secrets.GITHUB_TOKEN`, que já tem `contents: write` no workflow. O token pessoal só era
  necessário para o release disparar outros workflows (AUR, winget, Homebrew, site), e todos saem.
- **Feed de atualização:** `publish.owner`/`publish.repo` em `electron-builder.json5` passam a
  apontar para `marcosferreirarj/iprint`, o mesmo repositório onde o release é publicado. Sem isso,
  o `latest.yml` e o `app-update.yml` embutido mandam o app buscar versões no original.
- **Verificação do AppImage** (`build.yml`, ~l.813): compara a informação de atualização com
  `getopenscreen|openscreen` e falharia no fork. Sai junto com o AppImage.
- **Transcrição (whisper-stt):** os dois jobs de build rodam `scripts/stage-whisper-stt.sh`, que
  baixa os binários de um run do [build-whisper-stt.yml](../.github/workflows/build-whisper-stt.yml)
  **neste repositório** (`GITHUB_REPOSITORY`) e no mesmo ref. Esse workflow fica, sem o macOS na
  matriz, e precisa ter rodado antes do primeiro build. Quando a transcrição for para
  `resources/full/` (seção 3.2), o passo vai junto.
- **Environment `release`:** `publish-release` declara `environment: release`. O GitHub cria o
  environment sozinho na primeira execução, sem regras de proteção. Criar à mão só se quiser
  exigir aprovação antes de publicar.
- **Repositório privado na fase de testes.** Decidido: o repositório fica privado por enquanto.
  Enquanto for privado:
  - **A atualização automática não funciona.** O provedor `github` do electron-updater lê os
    releases sem token e recebe 404 num repositório privado. Embutir um token no app não é opção.
    Instalar cada versão nova à mão. Verificar que a checagem de atualização falha em silêncio,
    sem mostrar erro ao usuário. Volta a funcionar sozinha quando o repositório ficar público, sem
    mudar código.
  - **Os instaladores só baixam com login** no GitHub, pelos artifacts do run ou pelo release.
  - **Minutos do Actions são contados.** Repositório privado tem cota mensal gratuita, e runner
    Windows consome mais que Linux. Um build completo roda três jobs Windows/Linux pesados (Rust,
    ffmpeg, electron-builder), mais o `build-whisper-stt.yml` quando precisar.
  - **Verificar o runner Windows arm64.** O job arm64 roda em `windows-11-arm`. Esse runner nasceu
    gratuito só para repositórios públicos; num privado ele pode não estar disponível ou exigir
    plano pago. Se o job ficar na fila sem rodar, tirar o arm64 da matriz até o repositório ficar
    público.

**Outros workflows.**

| Workflow | Destino | Por quê |
|---|---|---|
| `ci.yml` | Fica, sem os jobs de macOS | Testes, lint e compilação do compositor no Windows e no Linux |
| `diagnostic-artifact.yml` | Fica, sem o job de macOS | Helper nativo para diagnóstico |
| `build-whisper-stt.yml` | Fica, sem o macOS | O build depende dele (acima) |
| `prerelease.yml`, `promote.yml` | Saem por enquanto | Dependem de `OPENSCREEN_RELEASE_TOKEN` e do fluxo de branch `release/vX.Y.Z` com RC. O release passa a ser: commit da versão, depois rodar o `build.yml` com `release_tag`. Voltam se esse fluxo for adotado |
| `publish-msstore.yml`, `publish-winget.yml`, `update-homebrew-cask.yml`, `aur-publish.yml` | Saem | Canais de distribuição fora do plano |
| `build-onnxruntime-macos.yml` | Sai | Só macOS |
| `nix-build.yml`, `nix-check.yml`, `flatpak-spike.yml` | Saem | Nix sai (seção 2); Flatpak não está no plano |
| `docs.yml` | Sai | O site sai |
| `announce-release.yml`, `discord-pr-notify.yml`, `discord-roadmap-sync.yml`, `discord-weekly-leaderboard.yml` | Saem | Discord do projeto original |
| `auto-approve-linux.yml` | Sai | Aprova automaticamente PRs de um colaborador do projeto original |
| `merged-pr-bookkeeping.yml` | Fica | Só mexe em issues do próprio repositório |
| `plugin-mirror.yml` | A confirmar, junto com `plugin/` (seção 2) | Publica em `getopenscreen/openscreen-plugin`; o passo de push já se pula fora do original |

Junto com isso: `.github/scripts/` perde os scripts dos workflows removidos (Discord, milestones de
release, Nix), e `technical-documentation/engineering/release-and-secrets.md` e
`ci-workflows.md` passam a descrever o fluxo novo.

## 6. Decisões

1. **macOS sai do app.**
2. **Janelas novas** para galeria, editor de imagem, gerador de documentos e editor simples.
   Nenhuma depende do editor completo.
3. **(Sem efeito: o OCR ficou fora, decisão 9.)** **OCR com `tesseract.js`**, com dados de idioma empacotados (`por`, `eng` e `spa`, modelos
   "fast") ou baixados só quando o usuário pedir. Por padrão o `tesseract.js` baixa de um CDN, o
   que seria uma chamada externa escondida.
4. **Nada de nuvem:** sem Screenpresso Cloud, sem envio para Dropbox, Drive, OneDrive, Imgur ou
   e-mail, sem sincronização por API. A publicação é local: salvar, copiar e arrastar.
5. **Tudo grátis:** os recursos "PRO" do Screenpresso entram para todos, sem marca d'água.
6. **Atalho de captura `Ctrl+F10`.** Nesta máquina, `globalShortcut.register` falhou para
   `Ctrl+F10` e funcionou para `F10`, `Ctrl+F9`, `Ctrl+F11`, `Alt+F10`, `Ctrl+Shift+F10` e
   `Ctrl+Alt+F10`. A tecla é aceita, mas outro programa aberto já tinha a combinação (não
   identificado; candidatos: Screenpresso e Logi Options+). Na falha, um aviso diz que o atalho
   está ocupado e abre a tela de atalhos. Enquanto o app roda, `Ctrl+F10` deixa de funcionar
   dentro de outros programas (por exemplo, o "Run to Cursor" do Visual Studio).
7. **Editor simples por padrão, completo por escolha na instalação** (seção 3).
8. **Fechar a janela não encerra o app: ele fica na bandeja.** Hoje, fechar a última janela
   encerra o app (`window-all-closed` → `app.quit()`, [electron/main.ts](../electron/main.ts)
   ~l.1231).
   - `window-all-closed` deixa de encerrar. Sair passa a ser pelo "Quit" da bandeja ou do HUD. O
     modo CLI continua encerrando ao terminar.
   - A volta já funciona: a bandeja, abrir o app de novo (`second-instance`) e o atalho chamam
     `showMainWindow`, que recria a janela.
   - Na primeira vez que a última janela fecha, uma notificação avisa que o app continua na
     bandeja.
   - Sem janela aberta, o compositor e a transcrição (editor completo) são descarregados. O
     desligamento da transcrição hoje está preso ao encerramento do app (`sttShutdownPromise`).
   - A regra do #961 (`isOnlyLingeringOverlay`, que fecha a contagem e a prévia da câmera junto com
     a última janela) continua.
   - "Só o clique instala" a atualização continua valendo com o app na bandeja.
   - Linux sem bandeja visível (Debian GNOME sem AppIndicator): a opção "Continuar na bandeja ao
     fechar" (`keepInTrayOnClose`) fica **ligada por padrão no Windows e no Linux**. O Electron não
     detecta com segurança se o ícone apareceu; sem ícone, o app fechado volta ao ser aberto de
     novo (`second-instance`) ou pelos atalhos, e quem preferir desliga a opção.
   - O AGENTS.md e o checklist manual descrevem o comportamento antigo e mudam no mesmo PR.
9. **Itens de 7.8:** o OCR fica fora (e com ele o desfoque automático de e-mails, que depende
   dele). Entram o leitor de QR code e código de barras, o gerador de documentos (HTML, PDF e GIF
   animado, sem DOCX), a captura de Android e a extensão do navegador.
10. **Atualização do editor completo no Linux.** O electron-updater atualiza só o `.deb` base
    (`dpkg -i`, com `apt-get install -f -y` se falhar). O app trata um `resources/full/` cujo
    `manifest.json` tem versão diferente da do app como ausente e volta ao editor simples
    (`electron/edition.ts`), porque um addon de outra versão não serve. O usuário precisa rodar
    `apt install` do `iprint-editor-completo` da mesma versão. Uma correção automática (o app
    baixar e instalar o segundo pacote, ou avisar com o comando pronto) **está a decidir**.
    A verificar: como o pacote completo declara `Depends: iprint (= <versão>)`, o `dpkg -i` do
    base novo pode ser recusado enquanto o completo antigo estiver instalado, e então a
    atualização falharia inteira em vez de cair no editor simples.

## 7. Captura de imagem e vídeo por área

### 7.1 O que já existe e se reaproveita

| Peça existente | Onde | Uso |
|---|---|---|
| Ícone na bandeja com menu | [electron/main.ts](../electron/main.ts) (`new Tray`, ~l.478 e ~l.1116) | Ganha "Capturar região", "Tela cheia", "Região anterior", "Gravar vídeo", "Abrir galeria" e "Mostrar botão de captura" |
| Atalho global | [electron/globalShortcut.ts](../electron/globalShortcut.ts) | Hoje registra um atalho só (Open App, `currentAccelerator`). Vira um mapa ação → atalho |
| Lista de telas e janelas | `desktopCapturer.getSources` em [electron/ipc/handlers.ts](../electron/ipc/handlers.ts) | Com `thumbnailSize` igual à resolução da tela, a miniatura já é a captura, sem código nativo novo (no Wayland passa pelo portal, veja 4.2) |
| Início de gravação pelo app | `startNewRecording` em [electron/ipc/handlers.ts](../electron/ipc/handlers.ts) (~l.2663) | O botão flutuante e a bandeja chamam o mesmo caminho do botão Record |
| Janela sempre por cima | [electron/keepOnTop.ts](../electron/keepOnTop.ts) | Botão flutuante e overlay de seleção |
| Renderizador Canvas 2D de anotações (setas, texto com quebra de linha CJK, mosaico) | [src/lib/exporter/annotationRenderer.ts](../src/lib/exporter/annotationRenderer.ts) | Ninguém o importa hoje. É o ponto de partida do editor de imagem |
| Mosaico e desfoque | [src/lib/blurEffects.ts](../src/lib/blurEffects.ts) | Ferramenta de desfoque |
| Estilo de anotação, fontes, seletor de cor, componentes de formulário | `annotationStyleSchema` em `src/lib/ai-edition/schema/index.ts`, `src/lib/customFonts.ts`, `ColorField.tsx`, `design/components/forms/` | Painel de propriedades do editor de imagem. Cuidado: parte disso está dentro de `ai-edition`, que vai para o editor completo. O que o editor de imagem usar precisa sair de lá |
| ffmpeg empacotado | `resolveFfmpeg` em [electron/media/audioPeaks.ts](../electron/media/audioPeaks.ts) | Editor simples; salvar imagem em BMP, TIFF, GIF e WebP |
| Área de transferência via processo principal | handler `clipboard:write-text` (~l.2096 de `handlers.ts`) | Ganha `clipboard:write-image` e `clipboard:read-image` |

O editor de imagem **não** usa o compositor Rust: imagem estática ali vira vídeo com perda,
achatado sobre preto e limitado a 4K (cabeçalho de [electron/media/stillClip.ts](../electron/media/stillClip.ts)).
E o compositor nem existe na versão simples.

### 7.2 Gravar vídeo de área personalizada (novo)

Hoje não existe: grava-se a tela inteira ou uma janela, e o corte é feito depois, no editor
([website/docs/recording.md](../website/docs/recording.md), antes de ser removido).

- **Seleção:** o mesmo overlay de seleção do print (7.3), aberto pelo HUD, pela bandeja ou pelo
  botão flutuante, guarda o retângulo e mostra uma moldura enquanto grava.
- **Primeira versão:** grava a tela inteira e corta o retângulo na hora de salvar: `crop` do
  ffmpeg no editor simples, recorte existente no editor completo. Funciona no Windows e no Linux
  sem código nativo. Custa mais disco e CPU durante a gravação.
- **Depois:** recorte no próprio helper (`CopySubresourceRegion` no `wgc-capture`; recorte do
  quadro no `pipewire-capture`), se o custo da primeira versão incomodar.

### 7.3 Print (§6.5, §7)

| Funcionalidade | Alterações | Tamanho |
|---|---|---|
| Modo tudo-em-um: tela congelada, cursor em cruz, seleção por arrasto (§7.1) | Janela de overlay por tela com o quadro congelado; `src/components/capture/RegionOverlay.tsx` | G |
| Lupa com dimensões e pixel sob o cursor; setas para ajuste fino; `Esc`, `M` (cursor) e `H` (ajuda) (§7.1) | No overlay | M |
| Realce da janela sob o cursor, com clique para capturar (§7.1) | Retângulos das janelas: `EnumWindows` no Windows (subcomando novo no `wgc-capture`), consulta ao X11 no Linux. Não existe no Wayland | N |
| Tela cheia e região anterior (§7.2, §7.3) | IPC, bandeja, atalho; último retângulo em `app-settings` | P |
| Cursor na captura ou não; uma tela só ou várias (§16) | Opções | M |
| Fluxo após a captura: redimensionar, efeitos e marca d'água automáticos, salvar, copiar, abrir a galeria (§7.5) | `electron/capture/postCapture.ts` com etapas opcionais | M |
| Nome do arquivo, formato padrão, só área de transferência (§16) | `electron/app-settings.ts` | P |
| Seletor de cor (§7.6) | Modo do overlay que lê o pixel do quadro congelado | P |

Legenda de tamanho: **P** (até um dia), **M** (alguns dias), **G** (uma semana ou mais), **N**
(código nativo por plataforma).

### 7.4 Juntar prints e captura com rolagem (§7.4, §11.1)

| Funcionalidade | Alterações | Tamanho |
|---|---|---|
| Juntar imagens selecionadas, na vertical ou na horizontal (§11.1) | `src/lib/capture/stitch.ts`, com teste de unidade | P |
| Rolagem manual: o usuário rola e cada soltura do botão captura; o botão direito junta, detectando a sobreposição (§7.4.3) | Captura em série no overlay + busca da faixa sobreposta em `stitch.ts` | G |
| Rolagem automática (§7.4.2) | Injeção de entrada e detecção de barra de rolagem por SO. Frágil | N |
| Página web inteira por extensão do navegador (§7.4.1) | Extensão separada. Por último, se entrar | G |

**Implementado:** a rolagem automática injeta a roda do mouse pelo `wgc-capture --scroll` no
Windows e pelo `xdotool` no X11 (quando instalado), até a imagem parar de mudar ou 40 quadros; no
Wayland só existe o modo manual, com o botão "Adicionar quadro". A extensão está em `extension/`
(Manifest V3, Chrome, Edge e Firefox 128+), carregada sem loja; salva em `Downloads/iprint/` e não
conversa com o app.

### 7.5 Editor de imagem (§12)

Módulo novo `src/components/image-editor/`, em janela própria, nas duas versões. Desenho em
Canvas 2D partindo de `annotationRenderer.ts`. Salva um documento editável (o `.presso` do
Screenpresso, §10.3): JSON versionado com zod contendo o PNG original e os itens vetoriais, em
`Originals/`, ao lado do PNG final.

| Funcionalidade | Tamanho |
|---|---|
| Moldura: nome, dimensões, zoom, anterior/próximo, desfazer/refazer, "Copiar e sair", salvar como, imprimir, copiar (§12.1) | G |
| Seta livre (tipos, cor, opacidade, espessura, sombra); retângulo (preenchimento, raio); elipse; polígono; mão livre; marca-texto (§12.2) | M |
| Texto (negrito, itálico, sublinhado, alinhamento, fonte, cor, tamanho, opacidade, brilho, sombra); caixa de texto e balão de fala (§12.2) | M |
| Passos numerados com conector e numeração automática (§12.2) | M |
| Desfoque e mosaico (§12.2) | P |
| Carimbos e imagens, com os cursores prontos; lupa; colchetes (§12.2) | M |
| Alt para pegar a cor sob o cursor; Ctrl para quadrado e para duplicar; copiar e colar item; alinhamento magnético; presets por ferramenta (§12.2) | M |
| Recortar, girar, recortar o meio ("cut out"), redimensionar, tamanho do canvas (§12.1) | M |
| Bordas e efeitos: borda, cantos arredondados, borda rasgada, reflexo, sombra, tons de cinza, rotação (§12.1) | M |
| Trocar a imagem base mantendo os itens (§12.3); abrir imagens externas (§12.7) | P |

Fora: gerador de imagens com IA (§12.1, item 18) e editor de metadados EXIF.

### 7.6 Galeria (§10, §11)

Janela nova `src/components/gallery/`, com IPC de arquivos em `electron/gallery/`. Pastas como as
do Screenpresso (§6.2): uma pasta de trabalho, mais `Originals/` e `Thumbnails/` ocultas.

| Funcionalidade | Tamanho |
|---|---|
| Grade de miniaturas virtualizada, rápida com milhares de arquivos; filtro digitando (§10.1, §10.2) | G |
| Arrastar para fora (`webContents.startDrag`) e para dentro; copiar e colar imagem (§10.3) | M |
| Limpeza automática das mais antigas, sempre para a lixeira (`shell.trashItem`) (§10.4) | P |
| Vários workspaces = várias pastas (§10.5). Sincronizar = escolher uma pasta que o Dropbox ou o Drive já sincroniza | M |
| Salvar como PNG, JPEG, WebP, BMP, TIFF e GIF (`nativeImage` e ffmpeg; confirmar que o ffmpeg do build tem WebP) (§11.1) | M |
| Renomear (mudar a extensão converte), apagar, mover, ordenar, visualização rápida, renumerar, redimensionar em lote (§11.1) | M |

### 7.7 Botão flutuante

| Funcionalidade | Alterações | Tamanho |
|---|---|---|
| Janela de cerca de 48x48, sem moldura, transparente, fora da barra de tarefas, sempre por cima | `createCaptureButtonWindow` em `electron/windows.ts` + `keepOnTop.ts` | M |
| Clicar não tira o foco do programa sendo capturado | `focusable: false` | P |
| Clique abre menu: região, tela cheia, região anterior, gravar vídeo, gravar área, abrir galeria, ocultar botão | `Menu.popup` nativo, traduzido pelo `mainT` | P |
| Arrastar, grudar na borda, lembrar a posição por tela | Arrasto por eventos de ponteiro + `setPosition`; função pura de encaixe com teste | M |
| Não aparece nos prints nem nos vídeos | Esconde antes de capturar; escondido durante a gravação | P |
| Mostrar ou ocultar | Configuração e item da bandeja; ligado por padrão | P |

### 7.8 Decididos

Vieram do Screenpresso no primeiro pedido, mas não aparecem na lista da seção 1. Decisão 9:

- **OCR** (§7.7) e o **desfoque automático de e-mails** que depende dele (§12.4): **fora**. A
  decisão 3 (OCR com `tesseract.js`) fica sem efeito.
- **Leitor de QR code e código de barras** (§7.8): **entra**, nas duas versões. Item da bandeja;
  `zxing-wasm` com o `.wasm` embutido no bundle, sem CDN.
- **Gerador de documentos** (§14): **entra, sem DOCX**: HTML, PDF via `webContents.printToPDF` e
  GIF animado pelo ffmpeg, a partir da galeria.
- **Captura de Android** via `adb` (§9): **entra**. O `adb` não é empacotado: o app o procura no
  `PATH` e no SDK do Android.
- **Extensão do navegador** para a página inteira (7.4): **entra**.

## 8. Transversal

- **i18n:** toda string nova em `en`, `pt-BR` e `es`; `npm run i18n:check`.
- **Testes:** unidade para junção de imagens, documento de imagem, encaixe do botão flutuante, regra
  "quando encerrar", detecção da versão instalada e montagem dos comandos ffmpeg do editor
  simples. Plataforma fixada no teste, como pede o AGENTS.md.
- **E2E manual (computer-use):** seções novas no checklist para overlay, botão flutuante, atalhos,
  bandeja, editor simples e os dois instaladores. No Linux, uma passada por distro alvo, em X11 e
  em Wayland.
- **AGENTS.md e `technical-documentation/`:** tirar o macOS e descrever as duas versões e o
  comportamento da bandeja.

## 9. Ordem

| Fase | Conteúdo | Por quê |
|---|---|---|
| 0. Fork | Seção 5: atualização, telemetria, estrela, nome e `appId`; build manual para Windows x64/arm64 e Linux publicando neste repositório (5.1) | Sem isso, um build distribuído se atualiza para o projeto original, e não há como gerar um |
| 1. Remoções | Seção 2 e 2.1 | Menos código para manter e testar em tudo o que vem depois |
| 2. Fundação | Bandeja ao fechar (6.8), mapa de atalhos, opções no HUD (3.4), área de transferência de imagem, documento de imagem e pastas | Base para o resto |
| 3. Duas versões | Medir os componentes; `resources/full/`; detecção no app; editor simples; página do instalador NSIS; pacote `.deb` extra | Muda o empacotamento e a carga do editor; melhor antes de construir mais em cima |
| 4. Captura | Overlay de seleção, lupa, tela cheia, região anterior, seletor de cor, botão flutuante, gravação de área (7.2) | Primeiro valor visível |
| 5. Editor de imagem (núcleo) | Moldura, seta, retângulo, elipse, texto, desfoque, passos, marca-texto, recorte, "Copiar e sair" | Coração das capturas |
| 6. Galeria e juntar prints | 7.6 e junção de 7.4 | Fecha o ciclo capturar → editar → usar |
| 7. Editor de imagem completo | O resto de 7.5 | — |
| 8. Rolagem | Manual primeiro; automática se valer | Maior risco técnico |
| 9. Itens de 7.8 | Conforme a decisão | — |
