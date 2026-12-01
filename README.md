<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/logo-dark.png">
    <img src=".github/logo-light.png" alt="iPrint" width="329">
  </picture>
</h1>

Gravador de tela e ferramenta de captura de imagem para Windows e Linux. Grava a tela inteira, uma
janela ou uma área, tira prints, edita as imagens e os vídeos e guarda tudo numa galeria.

iprint é um fork do [OpenScreen](https://github.com/getopenscreen/openscreen), de
[Siddharth Vaddem](https://github.com/siddharthvaddem) e
[Etienne Lescot](https://github.com/EtienneLescot), distribuído sob a mesma licença MIT. Não é
afiliado ao projeto original.

## O que faz

- **Gravar vídeo** da tela inteira, de uma janela ou de uma área personalizada, com áudio do
  microfone e do sistema, webcam, contagem regressiva, pausa, reinício e cancelamento.
- **Tirar print** da tela inteira, de uma região ou da região anterior, com lupa, seletor de cor e
  realce da janela sob o cursor.
- **Editar prints**: setas, formas, texto, balões, passos numerados, desfoque, mosaico, recorte,
  bordas e efeitos.
- **Juntar prints** na vertical ou na horizontal.
- **Galeria** com miniaturas, arrastar para fora, conversão de formato e limpeza automática.
- **Botão flutuante** sempre por cima dos outros programas, e ícone na bandeja: fechar a janela
  não encerra o app.
- **Editor de vídeo simples** (cortar e salvar em MP4 e GIF) ou, se escolhido na instalação, o
  **editor completo** herdado do OpenScreen: zoom automático, cursor editável, legendas,
  transcrição, assistente de IA, servidor MCP e CLI.

Interface em português (Brasil), espanhol e inglês.

## Instalação

Os instaladores ficam na página de [Releases](https://github.com/marcosferreirarj/iprint/releases):

- **Windows** (x64 e arm64): `iprint.Setup.<versão>-<arquitetura>.exe`. Na instalação, marque
  "Editor de vídeo completo" para ter o editor completo.
- **Linux** (Mint, Ubuntu, Debian e Zorin): `iprint-Linux-<versão>.deb`, instalado com
  `sudo apt install ./iprint-Linux-<versão>.deb`. O editor completo vem no pacote
  `iprint-editor-completo`.

No Debian com GNOME, o ícone da bandeja só aparece com a extensão AppIndicator.

## Desenvolvimento

Requer Node 22 e npm (não use bun, pnpm nem yarn: o `package-lock.json` é o que o
electron-builder usa para recompilar os módulos nativos).

```bash
npm install
npm run dev
```

Verificações: `npx tsc --noEmit`, `npx tsc -p tsconfig.test.json --noEmit`, `npm run lint` e
`npm run test`. O guia completo para quem mexe no código, pessoa ou agente, está em
[AGENTS.md](AGENTS.md), e a documentação técnica em
[technical-documentation/](technical-documentation/README.md).

O plano do fork está em [docs/screenpresso-parity.md](docs/screenpresso-parity.md).

## Licença

[MIT](LICENSE). O aviso de copyright do OpenScreen é mantido, e as licenças de terceiros estão em
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
