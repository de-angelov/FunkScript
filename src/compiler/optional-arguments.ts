import path from "node:path";
import { nodeCompilerFileSystem, type CompilerFileSystem } from "./host.js";
import * as ts from "typescript71/ast";
import {
  SymbolFlags,
  TypeFlags,
  type Symbol as TypeScriptSymbol,
  type Type,
} from "typescript71/sync";
import type { Expression, Program, Span } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import type { EmitterOptions } from "../emitter/emitter.js";
import { createElaboratedEmitter } from "./elaborate.js";
import { FunkScriptError } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";
import { type TypeScriptCompilationContext } from "./typescript-context.js";
import {
  withTypeScript7Probe,
  type TypeScriptProbeContext,
} from "./typescript7-probe.js";
import { resolveFunModule, sourceFileExists } from "./modules/resolution.js";
import {
  collectNativeCategories,
  needsNativeCategoryProbe,
} from "../type-probes/native-categories.js";

const noForwarding = {
  arguments: new Set<number>(),
  nullArguments: new Set<number>(),
  properties: new Set<number>(),
  nullProperties: new Set<number>(),
};

function couldBeOption(value: Expression): boolean {
  return (
    value.kind !== "RegexLiteral" &&
    value.kind !== "StringLiteral" &&
    value.kind !== "NumberLiteral" &&
    value.kind !== "BooleanLiteral"
  );
}

/** Determine optional argument conversions from types, never from runtime shape. */
export function resolveOptionalArguments(
  ast: Program,
  context: TypeScriptCompilationContext,
  options: EmitterOptions,
  filename: string,
  virtualSources?: ReadonlyMap<string, string>,
  getProbeContext?: TypeScriptProbeContext,
  retainedAuxiliarySources?: ReadonlyMap<string, string>,
  host: CompilerFileSystem = nodeCompilerFileSystem,
): {
  arguments: ReadonlySet<number>;
  nullArguments: ReadonlySet<number>;
  properties: ReadonlySet<number>;
  nullProperties: ReadonlySet<number>;
} {
  const spans = new Map<number, Span>();
  const candidates = new Set<number>();
  const addCandidate = (value: Expression) => {
    if (couldBeOption(value)) candidates.add(value.span.start.offset);
  };
  walkAst(ast, (node) => {
    const span = "span" in node ? node.span : undefined;
    if (span?.start) spans.set(span.start.offset, span);
    if (node.kind === "CallExpression") {
      for (const arg of node.args) {
        spans.set(arg.span.start.offset, arg.span);
        addCandidate(arg);
      }
    } else if (node.kind === "FieldEntry") {
      addCandidate(node.value);
    } else if (node.kind === "ShorthandEntry") {
      addCandidate(node.key);
    } else if (
      node.kind === "JSXAttribute" &&
      node.value?.kind === "JSXExpressionContainer"
    ) {
      addCandidate(node.value.expression);
    }
  });
  // Primitive literals cannot carry the Option brand. Keep their markers in
  // mixed probes so the checker sees the same generic and contextual types.
  if (!candidates.size) return noForwarding;
  const currentSource = context.getCurrentSource();
  const marked = createElaboratedEmitter(ast, undefined, {
    ...options,
    preserveFunImports: false,
    markCallArguments: true,
    allowAmbiguousPipeline: true,
    nativeCategories:
      options.nativeCategories ??
      (currentSource && needsNativeCategoryProbe(ast)
        ? collectNativeCategories(context, currentSource)
        : undefined),
  }).emit();
  if (!marked.includes("__funkscriptCallArgument(")) return noForwarding;
  const auxiliary = new Map(retainedAuxiliarySources ?? []);
  if (!retainedAuxiliarySources) {
    const known = new Map(virtualSources ?? []);
    // Resolve transitive relative imports when compiling a single on-disk file.
    const queue = [filename];
    const visited = new Set<string>([path.resolve(filename)]);
    const importedAsts = new Map<string, Program>();
    while (queue.length > 0) {
      const currentFile = queue.shift()!;
      let currentAst: Program;
      if (path.resolve(currentFile) === path.resolve(filename)) {
        currentAst = ast;
      } else {
        const src = known.get(currentFile);
        if (!src) continue;
        try {
          currentAst = new Parser(
            new Lexer(src, currentFile).tokenize(),
            currentFile,
            src,
          ).parse();
          importedAsts.set(currentFile, currentAst);
        } catch (error) {
          if (!(error instanceof FunkScriptError)) throw error;
          continue;
        }
      }
      for (const item of currentAst.body) {
        if (item.kind !== "ImportDeclaration") continue;
        const firstPart = item.source.parts[0];
        if (
          item.source.parts.length !== 1 ||
          firstPart?.kind !== "StringRawPart"
        )
          continue;
        const specifier = firstPart.value;
        const file = resolveFunModule(
          currentFile,
          specifier,
          (candidate) =>
            known.has(candidate) || sourceFileExists(candidate, host),
        );
        if (file && !visited.has(file)) {
          visited.add(file);
          if (!known.has(file)) {
            const content = host.readFile(file);
            if (content !== undefined) known.set(file, content);
          }
          queue.push(file);
        }
      }
    }
    for (const [file, imported] of importedAsts) {
      try {
        auxiliary.set(
          file.replace(/\.funx?$/, file.endsWith(".funx") ? ".tsx" : ".ts"),
          createElaboratedEmitter(imported, undefined, {
            allowAmbiguousPipeline: true,
          }).emit(),
        );
      } catch (error) {
        /* Unresolvable imports are handled by the regular compiler diagnostics. */
        if (!(error instanceof FunkScriptError)) throw error;
      }
    }
  }
  context.setAuxiliarySources(auxiliary);
  // Use a stable synthetic root in the source directory. Files that import the
  // same modules then share one probe project: only the root contents change,
  // instead of rebuilding a native program for every file in a multi-file pass.
  const generatedFilename = context.getNormalizedFilename();
  const probeSources = {
    getNormalizedFilename: () =>
      path.join(
        path.dirname(generatedFilename),
        generatedFilename.endsWith(".tsx")
          ? "__funkscript_optional_probe__.tsx"
          : "__funkscript_optional_probe__.ts",
      ),
    getAuxiliarySources: () => context.getAuxiliarySources(),
  };
  try {
    const checked = withTypeScript7Probe(
      probeSources,
      marked +
        "\nfunction __funkscriptCallArgument<T>(_offset: number, value: T): T { return value; }\n",
      (sourceFile, checker) => {
        const result = new Set<number>();
        const nullArguments = new Set<number>();
        const properties = new Set<number>();
        const nullProperties = new Set<number>();

        const hasTypeFlag = (t: Type | undefined, flag: TypeFlags): boolean =>
          Boolean(
            t?.isUnionType()
              ? t.getTypes().some((m) => Boolean(m.flags & flag))
              : t && t.flags & flag,
          );

        const isExplicitOptionSome = (value: ts.Expression): boolean =>
          ts.isCallExpression(value) &&
          ts.isPropertyAccessExpression(value.expression) &&
          ts.isIdentifier(value.expression.expression) &&
          value.expression.expression.text === "Option" &&
          value.expression.name.text === "some";

        const targetAcceptsOption = (target: Type | undefined): boolean =>
          Boolean(
            target &&
            (target.isUnionType()
              ? target
                  .getTypes()
                  .some((t) =>
                    Boolean(checker.getPropertyOfType(t, "~effect/Option")),
                  )
              : Boolean(checker.getPropertyOfType(target, "~effect/Option"))),
          );

        const classifyOptionForwarding = (
          target: Type | undefined,
          value: ts.Expression,
          offsetNode: ts.NumericLiteral,
          declaredOptional: boolean,
          ambiguousMessage: string,
          allowUndefinedPayload: boolean,
        ): "none" | "null" | "optional" => {
          if (!target) return "none";
          const includesUndefined =
            declaredOptional || hasTypeFlag(target, TypeFlags.Undefined);
          const includesNull = hasTypeFlag(target, TypeFlags.Null);
          if (
            (!includesUndefined && !includesNull) ||
            targetAcceptsOption(target)
          )
            return "none";
          const type = checker.getTypeAtLocation(value);
          if (!checker.getPropertyOfType(type, "~effect/Option")) return "none";
          const offset = Number(offsetNode.text);
          if (
            checker.isTypeAssignableTo(type, target) &&
            !isExplicitOptionSome(value)
          ) {
            throw new FunkScriptError(ambiguousMessage, spans.get(offset));
          }
          if (!allowUndefinedPayload) {
            const payload = type.getAliasTypeArguments()[0];
            const mayContainUndefined = (t: Type): boolean =>
              t.isUnionType()
                ? t.getTypes().some(mayContainUndefined)
                : Boolean(t.flags & TypeFlags.Undefined);
            if (!payload || mayContainUndefined(payload)) {
              throw new FunkScriptError(
                "Cannot automatically forward an Option that may contain undefined: normalize it explicitly or use a presence-preserving boundary",
                spans.get(offset),
              );
            }
          }
          return includesNull && !includesUndefined ? "null" : "optional";
        };

        const visit = (node: ts.Node): void => {
          if (
            ts.isCallExpression(node) &&
            ts.isIdentifier(node.expression) &&
            node.expression.text === "__funkscriptCallArgument" &&
            node.arguments[0] !== undefined &&
            node.arguments[1] !== undefined &&
            ts.isNumericLiteral(node.arguments[0]) &&
            candidates.has(Number(node.arguments[0].text)) &&
            (ts.isPropertyAssignment(node.parent) ||
              ts.isJsxExpression(node.parent))
          ) {
            let target = checker.getContextualType(node);
            let declaredOptional = false;
            // The call-argument marker is generic, so an object literal inside it
            // can otherwise acquire its own inferred type instead of the callee's.
            if (
              ts.isPropertyAssignment(node.parent) &&
              ts.isObjectLiteralExpression(node.parent.parent)
            ) {
              const object = node.parent.parent;
              const wrapper = object.parent;
              if (
                ts.isIdentifier(node.parent.name) ||
                ts.isStringLiteral(node.parent.name)
              ) {
                const objectTarget =
                  ts.isCallExpression(wrapper) &&
                  ts.isIdentifier(wrapper.expression) &&
                  wrapper.expression.text === "__funkscriptCallArgument"
                    ? checker.getContextualType(wrapper)
                    : checker.getContextualType(object);
                const property =
                  objectTarget &&
                  checker.getPropertyOfType(
                    objectTarget,
                    node.parent.name.text,
                  );
                if (property) {
                  target = checker.getTypeOfSymbolAtLocation(
                    property,
                    node.parent,
                  );
                  declaredOptional = Boolean(
                    property.flags & SymbolFlags.Optional,
                  );
                }
              }
            }
            if (
              ts.isJsxExpression(node.parent) &&
              ts.isJsxAttribute(node.parent.parent)
            ) {
              const attribute = node.parent.parent;
              const opening = attribute.parent.parent;
              if (
                (ts.isJsxOpeningElement(opening) ||
                  ts.isJsxSelfClosingElement(opening)) &&
                ts.isIdentifier(attribute.name)
              ) {
                const props = checker
                  .getResolvedSignature(opening)
                  ?.getParameters()[0];
                const propsType =
                  props && checker.getTypeOfSymbolAtLocation(props, opening);
                const property =
                  propsType &&
                  checker.getPropertyOfType(propsType, attribute.name.text);
                if (property) {
                  target = checker.getTypeOfSymbolAtLocation(
                    property,
                    attribute,
                  );
                  declaredOptional = Boolean(
                    property.flags & SymbolFlags.Optional,
                  );
                }
              }
            }
            const offset = Number(node.arguments[0].text);
            const kind = classifyOptionForwarding(
              target,
              node.arguments[1],
              node.arguments[0],
              declaredOptional,
              "Ambiguous optional property: use Option.some(value) to pass the Option as a value, or an explicit boundary adapter to forward it",
              true,
            );
            if (kind === "null") {
              nullProperties.add(offset);
            } else if (kind === "optional") {
              properties.add(offset);
            }
          }
          if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
            let parameters: readonly TypeScriptSymbol[] | undefined;
            node.arguments?.forEach((argument, index) => {
              if (
                !ts.isCallExpression(argument) ||
                !ts.isIdentifier(argument.expression) ||
                argument.expression.text !== "__funkscriptCallArgument" ||
                !argument.arguments[0] ||
                !argument.arguments[1] ||
                !ts.isNumericLiteral(argument.arguments[0]) ||
                !candidates.has(Number(argument.arguments[0].text))
              )
                return;
              parameters ??=
                checker.getResolvedSignature(node)?.getParameters() ?? [];
              const parameter = parameters[index];
              if (!parameter) return;
              const isFunkScriptOptional = parameter.name.startsWith(
                "$funkscriptOptional",
              );
              const declaredOptional =
                isFunkScriptOptional ||
                Boolean(parameter.flags & SymbolFlags.Optional) ||
                Boolean(
                  (
                    parameter.valueDeclaration?.resolve() as
                      ts.ParameterDeclaration | undefined
                  )?.questionToken,
                );
              const target = checker.getTypeOfSymbolAtLocation(parameter, node);
              const offset = Number(argument.arguments[0].text);
              const kind = classifyOptionForwarding(
                target,
                argument.arguments[1],
                argument.arguments[0],
                declaredOptional,
                "Ambiguous optional argument: use Option.getOrUndefined(value) to forward it, or Option.some(value) to pass it as a value",
                false,
              );
              if (kind === "null") {
                nullArguments.add(offset);
              } else if (kind === "optional") {
                result.add(offset);
              }
            });
          }
          node.forEachChild((child) => {
            visit(child);
          });
        };
        visit(sourceFile);
        return { arguments: result, nullArguments, properties, nullProperties };
      },
      getProbeContext,
    );
    return checked ?? noForwarding;
  } finally {
    context.setAuxiliarySources(new Map());
  }
}
