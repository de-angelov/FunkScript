---
title: Build an application
description: Choose a Node.js CLI, Bun server or Vite starter and learn from running applications.
---

## Node.js

Start with the [command-line tutorial](../overview/). To see the same language
in a server, open the [Node.js login example](https://github.com/de-angelov/FunkScript-user-login/tree/main/node).
Follow its setup instructions, then trace one login from the form submission
to the session cookie. Try a wrong password and check that no session is created.

## Bun

With Bun installed, scaffold a server and start it locally.

```sh
npx funkscript init my-server --template bun-server
cd my-server
bun install
bun run dev
```

Open [localhost:3000](http://localhost:3000). Change the greeting in
`src/index.fun` and refresh. Check the HTTP response with `curl -i http://localhost:3000/`.

Compare the [Bun login example](https://github.com/de-angelov/FunkScript-user-login/tree/main/bun)
with the Node.js version. Look at how each starts its server, then compare the
session and PostgreSQL code. Both render `.funx` pages.

## React and Vite

```sh
npx funkscript init my-web --template vite-react
cd my-web
npm install
npm run dev
```

Open the URL Vite prints. Edit the component in `src/App.funx` and save it.
For Solid, use `--template vite-solid` when creating the app.

In [Country Rank 2](https://github.com/de-angelov/country-rank2), follow the data
from a React Router loader in `.fun` to a searchable ranking in `.funx`.
Keep server credentials in server-only modules.

## Test a change

Run `npx funkscript check src` before testing the behavior you changed.
Use `npm test` in the Node.js and Vite starters. For Bun projects, run
`bunx funkscript test --engine bun`. Test a boundary case as well as a
successful request, such as a search with no results.

See [tooling](../tooling/) for build and test commands and
[examples](../../reference/examples/) for individual programs.
