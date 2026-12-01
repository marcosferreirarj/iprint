# Extensão iprint: captura de página inteira

Extensão de navegador (Manifest V3) que captura a página inteira da aba atual, rolando de cima a
baixo, ou só a parte visível. Funciona no Chrome e no Edge; no Firefox (128 ou mais novo), também.
Não precisa de build: os arquivos desta pasta são carregados como estão.

## Instalar (sem loja)

**Chrome / Edge**

1. Abra `chrome://extensions` (no Edge, `edge://extensions`).
2. Ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha esta pasta `extension/`.
4. Fixe o ícone do iprint na barra de ferramentas.

O Chrome pode mostrar um aviso sobre a chave `background.scripts` no manifesto. Ela existe só para o
Firefox e pode ser ignorada.

**Firefox**

1. Abra `about:debugging#/runtime/this-firefox`.
2. Clique em **Carregar extensão temporária…** e escolha o arquivo `extension/manifest.json`.

No Firefox, a extensão temporária some ao fechar o navegador.

## Usar

Clique no ícone do iprint e escolha:

- **Capturar a página inteira**: a aba rola até o fim, uma tela por vez, e volta para onde estava.
  Cabeçalhos fixos e barras grudadas aparecem só no topo da imagem.
- **Capturar a parte visível**: um print do que está na tela.

As imagens vão para `Downloads/iprint/`, com nomes como
`iprint_page_www.exemplo.com_2026-01-05_09-07-03.png`. Uma página muito alta é dividida em várias
imagens (`…_1of3.png`, `…_2of3.png`…), porque o navegador não cria imagens com mais de 16384 px de
lado. Durante a captura o ícone mostra `…`; se der erro, mostra `!`, e a mensagem aparece ao passar
o mouse sobre o ícone.

## Permissões

| Permissão | Para quê |
|---|---|
| `activeTab` | Capturar e rolar **só a aba em que você clicou no ícone**, e só nesse momento. A extensão não lê nenhuma outra aba nem roda sozinha. |
| `scripting` | Injetar na aba o código que rola a página, esconde os elementos fixos e depois restaura tudo. |
| `downloads` | Salvar o PNG em `Downloads/iprint/` sem abrir a janela "Salvar como". |

Nada é enviado para a internet: a captura, a junção das imagens e o download acontecem no navegador.

## Limites conhecidos

- Páginas que rolam dentro de um painel interno (e não na janela) saem só com a parte visível.
- Só rola na vertical; a largura capturada é a da janela.
- Páginas do próprio navegador (`chrome://`, loja de extensões) não podem ser capturadas.
- Conteúdo que carrega enquanto se rola, e que muda a altura da página, pode sair cortado.

## Testes

As partes puras (passos de rolagem, montagem das imagens, nome do arquivo) ficam em `lib/` e têm
testes com vitest em `lib/*.test.js`.
