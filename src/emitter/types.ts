import { isJSNullishType } from "../ast/fields.js";
import type {
  BindingTarget,
  Expression,
  Pattern,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import { isEmitterSchemaNameShadowed } from "../semantic/schema-type-names.js";

export const PRIMITIVE_TYPES: Readonly<Record<string, string>> = {
  String: "string",
  Number: "number",
  Boolean: "boolean",
  Void: "void",
  Unknown: "unknown",
  Never: "never",
};

const EFFECT_TYPE_MODULES = new Set([
  "Option",
  "Duration",
  "Result",
  "Effect",
  "Config",
  "Queue",
  "Ref",
  "Fiber",
  "Scope",
  "Stream",
  "Chunk",
  "HashMap",
  "HashSet",
  "Cause",
  "Exit",
  "Brand",
]);

export function emitPropertyKey(name: string): string {
  return /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(name)
    ? name
    : JSON.stringify(name);
}

export interface TypeEmitterContext {
  emitExpression(expr: Expression): string;
  emitBindingTarget(target: BindingTarget | Pattern): string;
  emitTypeNode(node: TypeNode): string;
  emitTypeParameters(
    typeParams?: ReadonlyArray<TypeParameter>,
    forArrowExpression?: boolean,
  ): string;
  declaredTypeNames: ReadonlySet<string>;
  recordContracts: { has(name: string): boolean };
  isUserBinding(name: string, siteOffset?: number): boolean;
  addEffectImport(name: string): void;
}

export function emitTypeParameters(
  ctx: TypeEmitterContext,
  typeParams: ReadonlyArray<TypeParameter> | undefined,
  forArrowExpression = false,
): string {
  if (!typeParams || typeParams.length === 0) return "";
  const params = typeParams.map((param) =>
    param.constraint
      ? `${param.name.name} extends ${ctx.emitTypeNode(param.constraint)}`
      : param.name.name,
  );
  // Vite parses both .fun and .funx output as TSX.
  const needsTsxComma =
    forArrowExpression && typeParams.length === 1 && !typeParams[0]?.constraint;
  return `<${params.join(", ")}${needsTsxComma ? "," : ""}>`;
}

export function emitTypeNode(ctx: TypeEmitterContext, node: TypeNode): string {
  switch (node.kind) {
    case "QualifiedTypeReferenceNode": {
      const name = node.parts.map((part) => part.name).join(".");
      return node.typeArgs?.length
        ? `${name}<${node.typeArgs.map((arg) => ctx.emitTypeNode(arg)).join(", ")}>`
        : name;
    }
    case "TypeReferenceNode": {
      let name = node.name.name;
      const shadowed = (candidate: string) =>
        isEmitterSchemaNameShadowed(ctx, candidate);
      if (name === "SchemaInput" && !shadowed(name)) {
        const arg = node.typeArgs?.[0];
        if (
          node.typeArgs?.length !== 1 ||
          arg?.kind !== "TypeReferenceNode" ||
          arg.typeArgs?.length
        ) {
          throw new FunkScriptError(
            "SchemaInput requires one named schema, for example SchemaInput<User>",
            node.span,
          );
        }
        if (ctx.recordContracts.has(arg.name.name)) {
          throw new FunkScriptError(
            `${arg.name.name} is a compile-time record contract and has no encoded schema input type. Use the contract type directly or validate data with a separate runtime schema.`,
            node.span,
          );
        }
        return `typeof ${arg.name.name}.Encoded`;
      }
      if (name === "HtmlProps") {
        const tag = node.typeArgs?.[0]
          ? ctx.emitTypeNode(node.typeArgs[0])
          : '"div"';
        return `React.ComponentPropsWithoutRef<${tag}>`;
      }
      if (name === "Any") {
        throw new FunkScriptError(
          "The 'Any' type is disabled in FunkScript; use 'Unknown' and decode with Schema, or specify a concrete type",
          node.span,
        );
      }
      if (name === "Unit") {
        throw new FunkScriptError(
          "The 'Unit' type has been unified to 'Void' in FunkScript; use 'Void' instead",
          node.span,
        );
      }
      if (name === "Null") {
        throw new FunkScriptError(
          "The 'Null' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          node.span,
        );
      }
      if (name === "Undefined") {
        throw new FunkScriptError(
          "The 'Undefined' type is disabled in FunkScript; model absence using 'Option<T>' instead",
          node.span,
        );
      }
      if (name === "JSNullish") {
        if (!node.typeArgs || node.typeArgs.length !== 1 || !node.typeArgs[0]) {
          throw new FunkScriptError(
            "JSNullish requires exactly one type argument",
            node.span,
          );
        }
        const innerArg = node.typeArgs[0];
        const inner = ctx.emitTypeNode(innerArg);
        return `(${innerArg.kind === "FunctionTypeNode" ? `(${inner})` : inner} | null | undefined)`;
      }
      const primitive = PRIMITIVE_TYPES[name];
      if (primitive && !shadowed(name)) return primitive;
      if (name === "Array" && !shadowed(name)) name = "ReadonlyArray";
      else if (name === "Map" && !shadowed(name)) name = "ReadonlyMap";
      else if (name === "Set" && !shadowed(name)) name = "ReadonlySet";
      else if (name === "Record" && !shadowed(name)) {
        if (!ctx.isUserBinding(name, node.span.start.offset))
          ctx.addEffectImport("Record");
        name = "Record.ReadonlyRecord";
      } else if (EFFECT_TYPE_MODULES.has(name) && !shadowed(name)) {
        if (!ctx.isUserBinding(name, node.span.start.offset))
          ctx.addEffectImport(name);
        name = `${name}.${name}`;
      }
      if (node.typeArgs && node.typeArgs.length > 0) {
        return `${name}<${node.typeArgs.map((t) => ctx.emitTypeNode(t)).join(", ")}>`;
      }
      return name;
    }
    case "FunctionTypeNode": {
      const params = node.params
        .map((p) => {
          const rest = p.isRest ? "..." : "";
          const name = p.name ? ctx.emitBindingTarget(p.name) : "_";
          return p.typeAnnotation
            ? `${rest}${name}: ${ctx.emitTypeNode(p.typeAnnotation)}`
            : `${rest}${name}`;
        })
        .join(", ");
      return `${ctx.emitTypeParameters(node.typeParams)}(${params}) => ${ctx.emitTypeNode(node.returnType)}`;
    }
    case "EffectTypeNode": {
      ctx.addEffectImport("Effect");
      // Effect<A, E = never, R = never>; omit trailing channels the source
      // did not name so emitted signatures match what the author wrote.
      const args = [ctx.emitTypeNode(node.success)];
      if (node.error || node.requirements) {
        args.push(node.error ? ctx.emitTypeNode(node.error) : "never");
      }
      if (node.requirements) args.push(ctx.emitTypeNode(node.requirements));
      return `Effect.Effect<${args.join(", ")}>`;
    }
    case "RecordTypeNode": {
      const fields = node.fields
        .map(
          (f) =>
            `readonly ${emitPropertyKey(f.name.name)}${f.optional || f.defaultValue || isJSNullishType(f.typeAnnotation) ? "?" : ""}: ${ctx.emitTypeNode(f.typeAnnotation)}`,
        )
        .join("; ");
      return `{ ${fields} }`;
    }
    case "ArrayTypeNode":
      return `ReadonlyArray<${ctx.emitTypeNode(node.elementType)}>`;
    case "UnionTypeNode":
      return node.types.map((t) => ctx.emitTypeNode(t)).join(" | ");
    case "IntersectionTypeNode":
      return node.types.map((t) => ctx.emitTypeNode(t)).join(" & ");
    case "LiteralTypeNode":
      return JSON.stringify(node.value);
    case "TypeQueryNode":
      return `typeof ${ctx.emitExpression(node.expr)}`;
    case "IndexedAccessTypeNode":
      return `${ctx.emitTypeNode(node.objectType)}[${ctx.emitTypeNode(node.indexType)}]`;
    case "ParenthesizedTypeNode":
      return `(${ctx.emitTypeNode(node.typeNode)})`;
    case "TsEscapeTypeNode":
      return node.code;
  }
}
