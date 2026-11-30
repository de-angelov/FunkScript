import * as fs from "node:fs";
import type { Program } from "../../ast/types.js";
import { FunScriptError, isFileNotFoundError } from "../../errors.js";
import { Lexer } from "../../lexer/lexer.js";
import { Parser } from "../../parser/parser.js";
import {
  astBool,
  astChild,
  astChildren,
  astName,
  collectPatternVars,
  getMemberNames,
  asRecord,
  isAstNode,
  type AstInspectNode,
} from "../ast-inspection.js";
import { resolveFunModule } from "../modules/resolution.js";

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
  bindings: Map<string, AstInspectNode>;
  named: Map<string, Ref>;
  namespaces: Map<string, string>;
  imports: ReturnType<typeof effectImportNames>;
};

/** Resolve resource acquisition through inspected FunkScript modules only. */
export function createResourceProviderResolver(options: {
  rootFile: string;
  rootAst: Program;
  rootBindings: Map<string, AstInspectNode>;
  rootImports: ReturnType<typeof effectImportNames>;
  shadowed: ReadonlySet<string>;
  sources: ReadonlyMap<string, string>;
  programs: ReadonlyMap<string, Program>;
}): (expr: AstInspectNode, seen: Set<string>) => boolean {
  const modules = new Map<string, Module>();
  const resolveTarget = (file: string, specifier: string) =>
    resolveFunModule(
      file,
      specifier,
      (name) => options.sources.has(name) || fs.existsSync(name),
      { directories: true },
    );
  const moduleFor = (file: string, ast?: Program): Module | undefined => {
    const cached = modules.get(file);
    if (cached) return cached;
    if (!ast) {
      ast = options.programs.get(file);
      if (!ast) {
        try {
          const source =
            options.sources.get(file) ?? fs.readFileSync(file, "utf8");
          ast = new Parser(
            new Lexer(source, file).tokenize(),
            file,
            source,
          ).parse();
        } catch (error) {
          if (!(error instanceof FunScriptError) && !isFileNotFoundError(error))
            throw error;
          return undefined;
        }
      }
    }
    const root = file === options.rootFile;
    const context: Module = {
      file,
      ast,
      bindings: root ? options.rootBindings : new Map<string, AstInspectNode>(),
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
  ): { expression: AstInspectNode; context: Module } | undefined => {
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
    expr: AstInspectNode | null,
    seen: Set<string>,
    context: Module,
  ): boolean => {
    if (!expr) return false;
    if (expr.kind === "Identifier") {
      const name = astName(expr);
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
      for (const param of astChildren(expr, "params"))
        for (const name of collectPatternVars(astChild(param, "name")))
          nestedSeen.add(name);
      return follows(astChild(expr, "body"), nestedSeen, context);
    }
    if (expr.kind === "BlockStatement")
      return follows(astChild(expr, "finalExpression"), seen, context);
    if (expr.kind === "EffectBlockExpression" && astBool(expr, "unscoped")) {
      const result = astChild(expr, "finalExpression");
      const statements = astChildren(expr, "body");
      const returnedResource = (
        value: AstInspectNode | null,
        hidden: Set<string>,
        visited: Set<string>,
        closure: boolean,
      ): boolean => {
        if (!value) return false;
        if (
          [
            "StringLiteral",
            "TemplateLiteral",
            "NumberLiteral",
            "BooleanLiteral",
          ].includes(value.kind)
        )
          return false;
        if (value.kind === "Identifier") {
          const name = astName(value);
          if (!name || hidden.has(name) || visited.has(name)) return false;
          const binding = statements.find(
            (stmt) =>
              (stmt.kind === "EffectBindStatement" ||
                stmt.kind === "BindingDeclaration") &&
              astName(astChild(stmt, "id")) === name,
          );
          if (binding?.kind === "EffectBindStatement")
            return follows(astChild(binding, "effect"), seen, context);
          return returnedResource(
            astChild(binding, "init"),
            hidden,
            new Set([...visited, name]),
            closure,
          );
        }
        if (
          value.kind === "MemberExpression" ||
          value.kind === "IndexExpression"
        )
          return (
            closure &&
            returnedResource(astChild(value, "object"), hidden, visited, true)
          );
        if (value.kind === "FunctionExpression") {
          const nested = new Set(hidden);
          for (const param of astChildren(value, "params"))
            for (const name of collectPatternVars(astChild(param, "name")))
              nested.add(name);
          return returnedResource(
            astChild(value, "body"),
            nested,
            visited,
            true,
          );
        }
        if (value.kind === "FieldEntry" || value.kind === "DotPathEntry")
          return returnedResource(
            astChild(value, "value"),
            hidden,
            visited,
            closure,
          );
        if (value.kind === "ShorthandEntry")
          return returnedResource(
            astChild(value, "key"),
            hidden,
            visited,
            closure,
          );
        for (const [key, child] of Object.entries(asRecord(value))) {
          if (key === "span" || key === "typeAnnotation") continue;
          for (const item of Array.isArray(child) ? child : [child]) {
            if (
              isAstNode(item) &&
              returnedResource(item, hidden, visited, closure)
            )
              return true;
          }
        }
        return false;
      };
      return returnedResource(result, new Set(), new Set(), false);
    }
    if (expr.kind === "CallExpression") {
      const callee = astChild(expr, "callee");
      const member = getMemberNames(callee);
      const name = astName(callee);
      if (
        (member?.object &&
          !seen.has(member.object) &&
          context.imports.effect.has(member.object) &&
          !!member.property &&
          scopedEffectProviders.has(member.property)) ||
        (callee?.kind === "Identifier" &&
          name &&
          !seen.has(name) &&
          context.imports.acquire.has(name))
      )
        return true;
      if (callee?.kind === "Identifier") return follows(callee, seen, context);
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
