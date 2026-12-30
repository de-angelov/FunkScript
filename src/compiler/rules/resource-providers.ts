import { collectBindingNames } from "../../ast/bindings.js";
import type { BlockStatement, Expression, Program } from "../../ast/types.js";
import { FunkScriptError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import { getMemberNames } from "../ast-inspection.js";
import { nodeCompilerFileSystem, type CompilerFileSystem } from "../host.js";
import { resolveFunModule } from "../modules/resolution.js";
import { findResourceEscape } from "./resource-escape.js";

const scopedEffectProviders = new Set([
  "acquireRelease",
  "makeSpanScoped",
  "forkScoped",
]);

export function effectImportNames(program: Program | undefined) {
  const effect = new Set(["Effect"]);
  const scope = new Set(["Scope"]);
  const acquire = new Set(["acquireRelease"]);
  const finalizer = new Set(["addFinalizer"]);
  for (const item of program?.body ?? []) {
    if (item.kind !== "ImportDeclaration" || item.isTypeOnly) continue;
    const source = item.source.parts
      .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
      .join("");
    if (source === "effect") {
      for (const spec of item.specifiers) {
        if (spec.isTypeOnly) continue;
        if (spec.imported.name === "Effect") effect.add(spec.local.name);
        if (spec.imported.name === "Scope") scope.add(spec.local.name);
      }
    }
    if (source === "effect/Effect" || source === "effect/Scope") {
      if (item.namespaceBinding)
        (source === "effect/Effect" ? effect : scope).add(
          item.namespaceBinding.name,
        );
      for (const spec of item.specifiers) {
        if (spec.isTypeOnly) continue;
        if (
          source === "effect/Effect" &&
          scopedEffectProviders.has(spec.imported.name)
        )
          acquire.add(spec.local.name);
        if (spec.imported.name === "addFinalizer")
          finalizer.add(spec.local.name);
      }
    }
  }
  for (const item of program?.body ?? []) {
    const declaration =
      item.kind === "ExportDeclaration" ? item.declaration : item;
    if (
      declaration.kind !== "BindingDeclaration" ||
      declaration.id.kind !== "Identifier"
    )
      continue;
    effect.delete(declaration.id.name);
    scope.delete(declaration.id.name);
    acquire.delete(declaration.id.name);
    finalizer.delete(declaration.id.name);
  }
  return { effect, scope, acquire, finalizer };
}

type Ref = { target: string; name: string };
type Module = {
  file: string;
  ast: Program;
  bindings: Map<string, Expression>;
  named: Map<string, Ref>;
  namespaces: Map<string, string>;
  imports: ReturnType<typeof effectImportNames>;
};

/** Resolve resource acquisition through inspected FunkScript modules only. */
export function createResourceProviderResolver(options: {
  rootFile: string;
  rootAst: Program;
  rootBindings: Map<string, Expression>;
  rootImports: ReturnType<typeof effectImportNames>;
  shadowed: ReadonlySet<string>;
  sources: ReadonlyMap<string, string>;
  programs: ReadonlyMap<string, Program>;
  host?: CompilerFileSystem;
}): (expr: Expression, seen: Set<string>) => boolean {
  const host = options.host ?? nodeCompilerFileSystem;
  const modules = new Map<string, Module>();
  const resolveTarget = (file: string, specifier: string) =>
    resolveFunModule(
      file,
      specifier,
      (name) => options.sources.has(name) || host.fileExists(name),
    );
  const moduleFor = (file: string, ast?: Program): Module | undefined => {
    const cached = modules.get(file);
    if (cached) return cached;
    if (!ast) {
      ast = options.programs.get(file);
      if (!ast) {
        try {
          const source = options.sources.get(file) ?? host.readFile(file);
          if (source === undefined) return undefined;
          ast = new Parser(
            new Lexer(source, file).tokenize(),
            file,
            source,
          ).parse();
        } catch (error) {
          if (!(error instanceof FunkScriptError)) throw error;
          return undefined;
        }
      }
    }
    const root = file === options.rootFile;
    const context: Module = {
      file,
      ast,
      bindings: root ? options.rootBindings : new Map<string, Expression>(),
      imports: root ? options.rootImports : effectImportNames(ast),
      named: new Map(),
      namespaces: new Map(),
    };
    modules.set(file, context);
    for (const entry of ast.body) {
      const binding =
        entry.kind === "ExportDeclaration" ? entry.declaration : entry;
      if (
        !root &&
        binding.kind === "BindingDeclaration" &&
        binding.id.kind === "Identifier"
      )
        context.bindings.set(binding.id.name, binding.init);
      if (entry.kind !== "ImportDeclaration" || entry.isTypeOnly) continue;
      const specifier = entry.source.parts
        .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
        .join("");
      const target = resolveTarget(file, specifier);
      if (!target) continue;
      if (
        entry.namespaceBinding &&
        !(root && options.shadowed.has(entry.namespaceBinding.name))
      )
        context.namespaces.set(entry.namespaceBinding.name, target);
      for (const spec of entry.specifiers) {
        if (
          !spec.isTypeOnly &&
          !(root && options.shadowed.has(spec.local.name))
        )
          context.named.set(spec.local.name, {
            target,
            name: spec.imported.name,
          });
      }
    }
    return context;
  };
  const root = moduleFor(options.rootFile, options.rootAst)!;
  const exported = (
    file: string,
    name: string,
    seen: Set<string>,
  ): { expression: Expression; context: Module } | undefined => {
    const key = `export:${file}:${name}`;
    if (seen.has(key)) return undefined;
    const nextSeen = new Set([...seen, key]);
    const context = moduleFor(file);
    if (!context) return undefined;
    for (const entry of context.ast.body) {
      if (
        entry.kind === "ExportDeclaration" &&
        entry.declaration.kind === "BindingDeclaration" &&
        entry.declaration.id.kind === "Identifier" &&
        entry.declaration.id.name === name
      )
        return { expression: entry.declaration.init, context };
      if (entry.kind === "ExportFromDeclaration" && !entry.isTypeOnly) {
        const spec = entry.specifiers.find(
          (item) => !item.isTypeOnly && item.local.name === name,
        );
        if (!spec) continue;
        const source = entry.source.parts
          .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
          .join("");
        const target = resolveTarget(file, source);
        if (target) return exported(target, spec.imported.name, nextSeen);
      }
    }
    return undefined;
  };
  // Function parameters shadow names only in their own module. Keep graph
  // cycle markers when following an import, but not lexical shadowing names.
  const acrossModule = (seen: Set<string>) =>
    new Set(
      [...seen].filter(
        (key) =>
          key.startsWith("binding:") ||
          key.startsWith("namespace:") ||
          key.startsWith("export:"),
      ),
    );
  const follows = (
    expr: Expression | BlockStatement | null | undefined,
    seen: Set<string>,
    context: Module,
  ): boolean => {
    if (!expr) return false;
    if (expr.kind === "Identifier") {
      const name = expr.name;
      if (!name || seen.has(name)) return false;
      const key = `binding:${context.file}:${name}`;
      if (seen.has(key)) return false;
      const nextSeen = new Set([...seen, key]);
      const local = context.bindings.get(name);
      if (local) return follows(local, nextSeen, context);
      const imported = context.named.get(name);
      const target =
        imported && exported(imported.target, imported.name, nextSeen);
      return target
        ? follows(target.expression, acrossModule(nextSeen), target.context)
        : false;
    }
    if (expr.kind === "FunctionExpression") {
      const nestedSeen = new Set(seen);
      for (const param of expr.params)
        for (const name of collectBindingNames(param.name))
          nestedSeen.add(name);
      return follows(expr.body, nestedSeen, context);
    }
    if (expr.kind === "BlockStatement")
      return follows(expr.finalExpression, seen, context);
    if (expr.kind === "EffectBlockExpression" && expr.unscoped) {
      const result = expr.finalExpression;
      return !!(
        result &&
        findResourceEscape(
          expr,
          result,
          (source, localSeen) =>
            follows(source, new Set([...seen, ...localSeen]), context),
          () => true,
        )
      );
    }
    if (expr.kind === "CallExpression") {
      const callee = expr.callee;
      const member = getMemberNames(callee);
      const name = callee.kind === "Identifier" ? callee.name : undefined;
      if (
        (member?.object &&
          !seen.has(member.object) &&
          context.imports.effect.has(member.object) &&
          !!member.property &&
          scopedEffectProviders.has(member.property)) ||
        (callee.kind === "Identifier" &&
          name &&
          !seen.has(name) &&
          context.imports.acquire.has(name))
      )
        return true;
      if (callee.kind === "Identifier") return follows(callee, seen, context);
      if (
        member?.object &&
        member.property &&
        !seen.has(member.object) &&
        !context.bindings.has(member.object)
      ) {
        const key = `namespace:${context.file}:${member.object}.${member.property}`;
        if (seen.has(key)) return false;
        const nextSeen = new Set([...seen, key]);
        const namespace = context.namespaces.get(member.object);
        const target =
          namespace && exported(namespace, member.property, nextSeen);
        if (target)
          return follows(
            target.expression,
            acrossModule(nextSeen),
            target.context,
          );
      }
    }
    return false;
  };
  return (expr, seen) => follows(expr, seen, root);
}
