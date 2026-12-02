# SolidJS todo demo

This browser app uses `.funx` components, Solid signals and memos, and an
immutable FunkScript todo model. From the repository root:

```sh
npm install
npm run build
cd examples/solid-demo
npx vite
```

Open the address printed by Vite. Add, complete, filter, and remove tasks to
see Solid update the page. Check the FunkScript source with:

```sh
node ../../dist/cli/index.js check app.funx --idiomatic
```

The Vite configuration combines the FunkScript and Solid plugins; the local
TypeScript configuration selects Solid's JSX types for FunkScript's checker.
