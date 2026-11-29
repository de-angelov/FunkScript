# Package entry point migration

The package exposes one import path per implementation. Update imports and tool
configuration using the following replacements when upgrading from a version
that exposed the redundant paths:

| Removed path                          | Replacement              |
| ------------------------------------- | ------------------------ |
| `funscript/prettier-plugin-funscript` | `funkscript/prettier`    |
| `funscript/interop/zod`               | `funkscript/zod`         |
| `funscript/interop/valibot`           | `funkscript/valibot`     |
| `funscript/plugins/vite`              | `funkscript/vite`        |
| `funscript/plugins/bun`               | `funkscript/bun`         |
| `funscript/plugins/bun-preload`       | `funkscript/bun/preload` |
| `funscript/plugins/esbuild`           | `funkscript/esbuild`     |
| `funscript/testing`                   | `funkscript/test`        |

These are breaking changes to package imports; the exported functionality is
unchanged. The current entry points are listed in the [package reference](reference/api.md).
