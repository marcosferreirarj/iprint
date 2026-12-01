# Política de segurança

## Versões com suporte

Correções de segurança entram só na versão estável mais recente.

## Como relatar uma vulnerabilidade

**Não abra issue, discussão ou pull request público para um problema de segurança.**

Relate em particular pelo GitHub:
[Report a vulnerability](https://github.com/marcosferreirarj/iprint/security/advisories/new).
Isso abre um aviso privado que só você e o mantenedor veem.

Um bom relato traz:

- a versão do iprint e como foi instalado (instalador `.exe` ou pacote `.deb`);
- o sistema operacional e a versão;
- os passos para reproduzir, ou uma prova de conceito;
- o impacto esperado: o que um atacante ganha, e em que condições.

O iprint é mantido por uma pessoa, então os prazos são de melhor esforço: confirmação em até 7
dias e uma primeira avaliação em até 14. Mantenha os detalhes em sigilo até a correção sair.

## Escopo

Dentro: o app iprint e tudo o que este repositório compila e distribui com ele, incluindo os
helpers nativos de captura, o compositor Rust e a atualização automática.

Fora: vulnerabilidades já públicas em dependências de terceiros (um aviso continua bem-vindo) e
problemas que exigem um atacante que já controla a máquina ou a conta do usuário.

Vulnerabilidades no OpenScreen original vão para o
[repositório original](https://github.com/getopenscreen/openscreen/security).
