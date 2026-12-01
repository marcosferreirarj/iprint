# Como contribuir

1. Faça um fork do repositório e clone o seu fork.
2. Crie uma branch a partir de `main`: `git checkout -b fix/descricao-curta`.
3. Faça as mudanças. As regras de código (Biome, TypeScript estrito, testes ao lado do código)
   estão em [AGENTS.md](AGENTS.md).
4. Rode as verificações: `npx tsc --noEmit`, `npx tsc -p tsconfig.test.json --noEmit`,
   `npm run lint`, `npm run i18n:check` e `npm run test`.
5. Abra um pull request contra `main`. O título segue Conventional Commits (`feat:`, `fix:`,
   `chore:`, `docs:`...).

Mudanças nos helpers nativos de captura ou no compositor pedem um teste manual no Windows e no
Linux: veja o [checklist manual](technical-documentation/testing/manual-e2e-checklist.md).

## Binários nativos

`npm run dev` não compila os helpers nativos. Depois de mudar o helper de captura ou o compositor,
rode o build correspondente antes de testar:

- Windows: `npm run build:native:win` (helper WGC) e `npm run build:native:compositor`;
- Linux: `npm run build:native:linux` (helper PipeWire) e `npm run build:native:compositor:linux`.

Uma worktree do git começa sem esses binários, porque eles estão no `.gitignore`.

## Problemas e sugestões

Abra uma [issue](https://github.com/marcosferreirarj/iprint/issues) com o máximo de detalhe:
versão, sistema operacional e passos para reproduzir.

## Licença

Ao contribuir, você concorda que sua contribuição seja licenciada sob a [licença MIT](LICENSE).
