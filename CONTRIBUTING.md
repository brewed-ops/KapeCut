# Contributing

Thank you for helping. For a bug, use the [bug form](https://github.com/brewed-ops/KapeCut/issues/new/choose). For a larger change, open an issue
first, so that nobody works for nothing. A security hole goes [here](SECURITY.md), in private.

## Run it

What you need is in the README under [Run from source](README.md#run-from-source).

```sh
npm ci
npm run dev
```

## Test it

```sh
npm run typecheck
npm test
npx electron-vite build && npx playwright test src/e2e/<file>.e2e.ts   # only the files your change can affect
```

A pull request runs all of it on Mac and Windows. A bug fix comes with a test that fails without it.

## The rules

- [CODING_STANDARDS.md](CODING_STANDARDS.md): what a reviewer looks for.
- [GLOSSARY.md](GLOSSARY.md): the words the app and the code use.
- [docs/adr/](docs/adr/): why things are as they are.
- [docs/agents/e2e.md](docs/agents/e2e.md): read it before you write an e2e test.
- Write a plain hyphen, never a long dash. CI checks it.

`npm run hooks` turns on a check of the types before each push, if you want it. Nothing turns it on for you.

## Licence

What you contribute comes under the repo's [LICENSE](LICENSE): MIT with the Commons Clause. KapeCut is free and may not be sold.
Send only what is yours to give.
