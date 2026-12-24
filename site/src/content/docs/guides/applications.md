---
title: Build an application
description: Choose a Node.js CLI, Bun server or Vite starter and learn from running applications.
---

To practice with a local service, [load an article page](../article-page/).
Validate an ID, fetch two independent values and render the title without a database.

## Node.js

Start with the [command-line tutorial](../overview/). The
[CLI example](../../reference/examples/) demonstrates [pipelines](../pipelines/)
with a local list.

For a server, follow the setup instructions in the
[Node.js login example](https://github.com/de-angelov/FunkScript-user-login/tree/main/node).
Trace one login from the form submission to the session cookie.
Try a wrong password and check that no session is created.

## Bun

With Bun installed, scaffold a server and start it locally.

```sh
npx --yes funkscript@latest init my-server --template bun-server
cd my-server
bun install
bun run dev
```

Run `curl -i http://localhost:3000/`. Expect HTTP 200 and
`Hello from FunkScript on Bun!`. To check the [handler function](../syntax/#functions),
temporarily change the expected status in `tests/server.test.fun` from 200
to 404. Run `bun run test` and look for the actual status of 200. Restore
the expectation and run the test again. The test only checks status, so use
`curl` to verify the response body as well.

Compare the [Bun login example](https://github.com/de-angelov/FunkScript-user-login/tree/main/bun)
with the Node.js version. Look at how each starts its server, then compare the
session and PostgreSQL code. Both render `.funx` pages.

## React and Vite

```sh
npx --yes funkscript@latest init my-web --template vite-react
cd my-web
npm install
npm run dev
```

Open the URL Vite prints. Click **Count** once and check that 0 becomes 1.
In the [JSX component](../syntax/#jsx-in-funx) in `src/App.funx`, change
`count + 1` to `count - 1`. Reload and click once to reproduce a broken
increment. Restore `count + 1` and repeat the check.
For Solid, use `--template vite-solid` when creating the app.

In [Country Rank 2](https://github.com/de-angelov/country-rank2), follow the data
from a React Router loader in `.fun` to a searchable ranking in `.funx`.
Keep server credentials in server-only modules.

## Validate request data

At the server boundary, [choose a schema](../schemas/) for the request body.
Send one valid request and one with an invalid field. Check that the invalid
request reports the field and leaves the database unchanged.

## Test a change

Run `npx funkscript check src` before testing the behavior you changed.
Use `npm test` in the Node.js and Vite starters. For Bun projects, run
`bunx funkscript test --engine bun`. Test a boundary case as well as a
successful request, such as a search with no results.

See [tooling](../tooling/) for build and test commands and
[examples](../../reference/examples/) for individual programs.
