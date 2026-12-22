import type {
  EffectTypeNode,
  FunctionTypeNode,
  Parameter,
  RecordFieldSchema,
  SchemaDeclaration,
  TypeNode,
  TypeReferenceNode,
} from "../ast/types.js";
import { emitPropertyKey } from "./types.js";
import type { SchemaEmitterContext } from "./schema-context.js";
import {
  emitRefinementStage,
  extractOptionInnerType,
  flattenPipelineStages,
} from "./schema-utils.js";
import { emitSchemaTypeField } from "./schema-type-field.js";

/** Emits a record field schema, including an inline `|>` refinement when present. */
export function emitRecordFieldSchema(
  ctx: SchemaEmitterContext,
  field: RecordFieldSchema,
): string {
  const base = emitSchemaTypeField(ctx, field.typeAnnotation);
  // Use the schema's `.pipe()` method rather than the generic `pipe` helper:
  // it preserves the precise schema type through each refinement stage.
  const schema = field.refinement
    ? `${base}.pipe(${flattenPipelineStages(field.refinement)
        .map((stage) => emitRefinementStage(ctx, stage))
        .join(", ")})`
    : base;
  return field.optional ? `Schema.optionalKey(${schema})` : schema;
}

type CallbackKind = "sync" | "void" | "effect" | "promise";

interface CheckedCallback {
  field: RecordFieldSchema;
  fn: FunctionTypeNode;
  option: boolean;
  kind: CallbackKind;
}

const unwrapParenthesized = (type: TypeNode): TypeNode =>
  type.kind === "ParenthesizedTypeNode"
    ? unwrapParenthesized(type.typeNode)
    : type;

const describeType = (type: TypeNode | undefined): string => {
  if (!type) return "unknown";
  switch (type.kind) {
    case "LiteralTypeNode":
      return JSON.stringify(type.value);
    case "ParenthesizedTypeNode":
      return describeType(type.typeNode);
    case "TypeReferenceNode": {
      const args = type.typeArgs?.length
        ? `<${type.typeArgs.map(describeType).join(", ")}>`
        : "";
      return `${type.name.name}${args}`;
    }
    case "QualifiedTypeReferenceNode":
      return `${type.parts.map((part) => part.name).join(".")}${type.typeArgs?.length ? `<${type.typeArgs.map(describeType).join(", ")}>` : ""}`;
    case "ArrayTypeNode":
      return `Array<${describeType(type.elementType)}>`;
    case "UnionTypeNode":
      return type.types.map(describeType).join(" | ");
    case "IntersectionTypeNode":
      return type.types.map(describeType).join(" & ");
    case "FunctionTypeNode":
      return "function type";
    case "EffectTypeNode":
      return `Effect<${describeType(type.success)}>`;
    case "RecordTypeNode":
      return `{ ${type.fields.map((field) => `${field.name.name}: ${describeType(field.typeAnnotation)}`).join(", ")} }`;
    default:
      return type.kind;
  }
};

const containsContractType = (type: TypeNode | undefined): boolean => {
  if (!type) return false;
  switch (type.kind) {
    case "FunctionTypeNode":
    case "EffectTypeNode":
      return true;
    case "ParenthesizedTypeNode":
      return containsContractType(type.typeNode);
    case "ArrayTypeNode":
      return containsContractType(type.elementType);
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      return type.types.some(containsContractType);
    case "RecordTypeNode":
      return type.fields.some((field) =>
        containsContractType(field.typeAnnotation),
      );
    case "TypeReferenceNode":
      return type.typeArgs?.some(containsContractType) ?? false;
    default:
      return false;
  }
};

export function emitCheckedRecordDecoder(
  ctx: SchemaEmitterContext,
  decl: SchemaDeclaration,
  exp: string,
): string {
  if (decl.body.kind !== "RecordSchema") return "";
  const fields = decl.body.fields;
  const hasContractType = fields.some((field) =>
    containsContractType(field.typeAnnotation),
  );
  const skip = (reason: string, report = true): string => {
    if (report && hasContractType)
      ctx.checkedDecoderSkips?.set(decl.id.name, {
        span: decl.id.span,
        reason,
      });
    return "";
  };
  if (decl.typeParams?.length) {
    return skip(
      "generic callback contracts are not supported; use a non-generic contract or explicit adapters",
    );
  }
  if (!hasContractType) return "";
  const name = `${decl.id.name}DecodeChecked`;
  if (
    ctx.bindings.has(name) ||
    ctx.declaredTypeNames.has(name) ||
    ctx.userImportBindings.has(name)
  ) {
    return "";
  }
  const isPrimitiveName = (name: string): boolean =>
    ["String", "Number", "Boolean"].includes(name) &&
    !ctx.declaredTypeNames.has(name);
  const primitive = (type: TypeNode | undefined): boolean => {
    const resolved = type ? unwrapParenthesized(type) : undefined;
    return (
      resolved?.kind === "TypeReferenceNode" &&
      !resolved.typeArgs?.length &&
      isPrimitiveName(resolved.name.name)
    );
  };
  const isVoidType = (type: TypeNode): boolean => {
    const resolved = unwrapParenthesized(type);
    return (
      resolved.kind === "TypeReferenceNode" &&
      resolved.name.name === "Void" &&
      !resolved.typeArgs?.length &&
      !ctx.declaredTypeNames.has("Void")
    );
  };
  const supportsValue = (
    type: TypeNode | undefined,
    seen: ReadonlySet<string> = new Set(),
  ): boolean => {
    if (!type) return false;
    const resolved = unwrapParenthesized(type);
    if (resolved.kind === "LiteralTypeNode") return true;
    if (resolved.kind === "ArrayTypeNode")
      return supportsValue(resolved.elementType, seen);
    if (resolved.kind === "UnionTypeNode")
      return (
        resolved.types.length > 0 &&
        resolved.types.every((member) => supportsValue(member, seen))
      );
    if (resolved.kind !== "TypeReferenceNode") return false;
    const name = resolved.name.name;
    if (!resolved.typeArgs?.length) {
      if (primitive(resolved)) return true;
      if (ctx.checkedTaggedSchemas.has(name)) return true;
      if (ctx.taggedUnionNames.has(name))
        return supportsTaggedUnion(name, seen);
      return (
        (ctx.runtimeSchemaNames.has(name) && !ctx.taggedUnionNames.has(name)) ||
        ctx.identityRecordSchemas.has(name) ||
        ctx.options.importedIdentitySchemas?.has(name) === true ||
        ctx.options.importedDataSchemas?.has(name) === true
      );
    }
    if (ctx.declaredTypeNames.has(name)) return false;
    if (name === "Option" && resolved.typeArgs.length === 1)
      return supportsValue(resolved.typeArgs[0], seen);
    if (
      (name === "Array" || name === "ReadonlyArray") &&
      resolved.typeArgs.length === 1
    )
      return supportsValue(resolved.typeArgs[0], seen);
    if (name === "Record" && resolved.typeArgs.length === 2)
      return (
        supportsValue(resolved.typeArgs[0], seen) &&
        supportsValue(resolved.typeArgs[1], seen)
      );
    return false;
  };
  const supportsTaggedUnion = (
    name: string,
    seen: ReadonlySet<string>,
  ): boolean => {
    if (ctx.checkedTaggedSchemas.has(name)) return true;
    if (
      seen.has(name) ||
      !ctx.runtimeSchemaNames.has(name) ||
      ctx.recursiveTaggedUnions.has(name)
    )
      return false;
    const tagged = ctx.taggedUnionSchemas.get(name);
    if (!tagged) return false;
    const next = new Set(seen).add(name);
    return tagged.variants.every((variant) =>
      variant.fields.every(
        (field) =>
          field.name.name !== "_tag" &&
          supportsValue(field.typeAnnotation, next),
      ),
    );
  };
  const callbackShape = (
    type: TypeNode,
  ): { fn: FunctionTypeNode; option: boolean } | undefined => {
    const resolved = unwrapParenthesized(type);
    if (resolved.kind === "FunctionTypeNode")
      return { fn: resolved, option: false };
    if (
      resolved.kind === "TypeReferenceNode" &&
      resolved.name.name === "Option" &&
      resolved.typeArgs?.length === 1 &&
      !ctx.declaredTypeNames.has("Option")
    ) {
      const inner = unwrapParenthesized(resolved.typeArgs[0]);
      if (inner.kind === "FunctionTypeNode") return { fn: inner, option: true };
    }
    return undefined;
  };
  const restElementType = (type: TypeNode): TypeNode | undefined => {
    const resolved = unwrapParenthesized(type);
    if (resolved.kind === "ArrayTypeNode") return resolved.elementType;
    if (
      resolved.kind === "TypeReferenceNode" &&
      (resolved.name.name === "Array" ||
        resolved.name.name === "ReadonlyArray") &&
      resolved.typeArgs?.length === 1 &&
      !ctx.declaredTypeNames.has(resolved.name.name)
    )
      return resolved.typeArgs[0];
    return undefined;
  };
  const callbacks: CheckedCallback[] = [];
  for (const field of fields) {
    if (field.name.name === "__proto__")
      return skip("callback field name '__proto__' is not supported");
    const callback = callbackShape(field.typeAnnotation);
    if (callback) {
      if (field.optional)
        return skip(
          `checked callbacks with optional keys are not supported; use 'Option' for '${field.name.name}'`,
        );
      if (field.defaultValue)
        return skip(
          `callback field '${field.name.name}' cannot have a default value`,
        );
      callbacks.push({
        field,
        fn: callback.fn,
        option: callback.option,
        kind: "sync",
      });
    } else if (!supportsValue(field.typeAnnotation)) {
      return skip(
        `field '${field.name.name}' uses unsupported type ${describeType(field.typeAnnotation)}`,
      );
    }
  }
  if (callbacks.length === 0)
    return skip(
      "nested callback fields are not supported; use direct callback or Option<callback> fields",
    );
  for (const callback of callbacks) {
    const { fn, field } = callback;
    if (fn.typeParams?.length)
      return skip(
        `callback field '${field.name.name}' uses generic parameters`,
      );
    for (let index = 0; index < fn.params.length; index++) {
      const param = fn.params[index];
      if (param.defaultValue)
        return skip(
          `callback field '${field.name.name}' has a defaulted parameter`,
        );
      if (param.isRest) {
        if (index !== fn.params.length - 1)
          return skip(
            `callback field '${field.name.name}' has a misplaced rest parameter`,
          );
        const element = restElementType(param.typeAnnotation!);
        if (!element || !supportsValue(element))
          return skip(
            `callback field '${field.name.name}' rest parameter uses unsupported type ${describeType(param.typeAnnotation)}`,
          );
      } else if (!supportsValue(param.typeAnnotation)) {
        return skip(
          `callback field '${field.name.name}' parameter ${index + 1} uses unsupported type ${describeType(param.typeAnnotation)}`,
        );
      }
    }
    const returnType = unwrapParenthesized(fn.returnType);
    if (returnType.kind === "EffectTypeNode") {
      if (!isVoidType(returnType.success) && !supportsValue(returnType.success))
        return skip(
          `callback field '${field.name.name}' Effect success type ${describeType(returnType.success)} is unsupported`,
        );
      callback.kind = "effect";
      continue;
    }
    if (
      returnType.kind === "TypeReferenceNode" &&
      returnType.name.name === "Promise" &&
      !ctx.declaredTypeNames.has("Promise") &&
      returnType.typeArgs?.length === 1
    ) {
      const inner = returnType.typeArgs[0];
      if (!isVoidType(inner) && !supportsValue(inner))
        return skip(
          `callback field '${field.name.name}' Promise result type ${describeType(inner)} is unsupported`,
        );
      callback.kind = "promise";
      continue;
    }
    if (isVoidType(returnType)) {
      callback.kind = "void";
      continue;
    }
    if (supportsValue(returnType)) {
      callback.kind = "sync";
      continue;
    }
    return skip(
      `callback field '${field.name.name}' return type ${describeType(fn.returnType)} is unsupported`,
    );
  }
  const hasEffect = callbacks.some((callback) => callback.kind === "effect");
  if (hasEffect) {
    const checkedName = `${decl.id.name}Checked`;
    if (
      ctx.declaredTypeNames.has(checkedName) ||
      ctx.bindings.has(checkedName) ||
      ctx.userImportBindings.has(checkedName)
    )
      return "";
  }
  const adaptersName = `$funkscript${decl.id.name}DecodeCheckedAdapters`;
  if (
    ctx.bindings.has(adaptersName) ||
    ctx.userImportBindings.has(adaptersName)
  )
    return skip(
      `generated adapter name '${adaptersName}' conflicts with an existing binding`,
    );
  ctx.addEffectImport("Schema");
  ctx.needsCheckedRecordDecoder = true;
  const checkedCodec = (type: TypeNode): string => {
    const resolved = unwrapParenthesized(type);
    if (resolved.kind === "ArrayTypeNode") {
      return `Schema.Array(${checkedCodec(resolved.elementType)})`;
    }
    if (resolved.kind === "TypeReferenceNode") {
      const tagged = ctx.checkedTaggedSchemas.get(resolved.name.name);
      if (tagged) {
        const checks = tagged.variants
          .map((variant) => {
            const clauses = [
              `($value as { readonly _tag?: unknown })._tag === ${JSON.stringify(variant.name.name)}`,
            ];
            for (const field of variant.fields) {
              const fieldType = (field.typeAnnotation as TypeReferenceNode).name
                .name;
              const access = `($value as { readonly [key: string]: unknown })[${JSON.stringify(field.name.name)}]`;
              if (
                ctx.identityRecordSchemas.has(fieldType) ||
                ctx.options.importedIdentitySchemas?.has(fieldType)
              ) {
                clauses.push(`Schema.is(${fieldType})(${access})`);
              } else {
                clauses.push(
                  `typeof ${access} === ${JSON.stringify(fieldType.toLowerCase())}`,
                );
              }
            }
            return `(${clauses.join(" && ")})`;
          })
          .join(" || ");
        return `Schema.declare(($value: unknown): $value is ${ctx.emitTypeNode(type)} => typeof $value === "object" && $value !== null && !globalThis.Array.isArray($value) && (${checks}))`;
      }
      if (ctx.options.importedIdentitySchemas?.has(resolved.name.name))
        return resolved.name.name;
      if (ctx.options.importedDataSchemas?.has(resolved.name.name))
        return resolved.name.name;
      if (ctx.taggedUnionNames.has(resolved.name.name)) {
        return resolved.name.name;
      }
      if (
        !ctx.declaredTypeNames.has(resolved.name.name) &&
        resolved.name.name === "Option" &&
        resolved.typeArgs?.length === 1
      ) {
        return `Schema.Option(${checkedCodec(resolved.typeArgs[0])})`;
      }
      if (
        !ctx.declaredTypeNames.has(resolved.name.name) &&
        (resolved.name.name === "Array" ||
          resolved.name.name === "ReadonlyArray") &&
        resolved.typeArgs?.length === 1
      ) {
        return `Schema.Array(${checkedCodec(resolved.typeArgs[0])})`;
      }
      if (
        !ctx.declaredTypeNames.has(resolved.name.name) &&
        resolved.name.name === "Record" &&
        resolved.typeArgs?.length === 2
      ) {
        return `Schema.Record(${checkedCodec(resolved.typeArgs[0])}, ${checkedCodec(resolved.typeArgs[1])})`;
      }
    }
    return emitSchemaTypeField(ctx, type);
  };
  const emitResultSchema = (type: TypeNode): string =>
    isVoidType(type) ? "Schema.Void" : checkedCodec(type);
  const callbackCodec = (codec: string): string =>
    hasEffect ? `Schema.toType(${codec})` : codec;
  const emitArgsSchema = (fn: FunctionTypeNode): string => {
    const fixed = fn.params.filter((param) => !param.isRest);
    const rest = fn.params.find((param) => param.isRest);
    const fixedSchemas = fixed.map((param) =>
      checkedCodec(param.typeAnnotation!),
    );
    if (rest) {
      const element = restElementType(rest.typeAnnotation!);
      return `Schema.TupleWithRest(Schema.Tuple([${fixedSchemas.join(", ")}]), [${checkedCodec(element!)}])`;
    }
    return `Schema.Tuple([${fixedSchemas.join(", ")}])`;
  };
  const emitParamType = (param: Parameter): string => {
    const rest = param.isRest ? "..." : "";
    return `${rest}${ctx.emitBindingTarget(param.name)}: ${ctx.emitTypeNode(param.typeAnnotation!)}`;
  };
  const data = fields
    .filter((field) => !callbackShape(field.typeAnnotation))
    .map((field) => {
      const optionInner =
        !field.optional && !field.defaultValue
          ? extractOptionInnerType(field.typeAnnotation)
          : undefined;
      let schemaExpr: string;
      if (optionInner) {
        schemaExpr = `Schema.OptionFromOptionalNullOr(${checkedCodec(optionInner)}, { onNoneEncoding: "omit" })`;
      } else {
        schemaExpr = checkedCodec(field.typeAnnotation);
        if (field.refinement) {
          const stages = flattenPipelineStages(field.refinement).map((stage) =>
            emitRefinementStage(ctx, stage),
          );
          schemaExpr = `${schemaExpr}.pipe(${stages.join(", ")})`;
        }
        if (field.defaultValue) {
          ctx.addEffectImport("Effect");
          schemaExpr = `${schemaExpr}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${ctx.emitExpression(field.defaultValue)})))`;
        }
      }
      schemaExpr = callbackCodec(schemaExpr);
      return `${emitPropertyKey(field.name.name)}: ${field.optional ? `Schema.optionalKey(${schemaExpr})` : schemaExpr}`;
    })
    .join(", ");
  const schemaDeclarations: string[] = [];
  const adapters = callbacks
    .map((callback, index) => {
      const { fn, kind, option, field } = callback;
      const key = emitPropertyKey(field.name.name);
      const argsName = `$args${index}`;
      const resultName = `$result${index}`;
      schemaDeclarations.push(
        `const ${argsName} = ${callbackCodec(emitArgsSchema(fn))};`,
      );
      let call: string;
      if (kind === "effect") {
        ctx.checkedCallbackKinds.add("effect");
        ctx.addEffectImport("Effect");
        const output = unwrapParenthesized(fn.returnType) as EffectTypeNode;
        const error = output.error ? ctx.emitTypeNode(output.error) : "never";
        const requirements = output.requirements
          ? ctx.emitTypeNode(output.requirements)
          : "never";
        schemaDeclarations.push(
          `const ${resultName} = ${callbackCodec(emitResultSchema(output.success))};`,
        );
        call = `$funkscriptCheckedEffect(($value as (...values: unknown[]) => Effect.Effect<unknown, ${error}, ${requirements}>), ${argsName}, ${resultName})`;
      } else if (kind === "promise") {
        ctx.checkedCallbackKinds.add("promise");
        const returnType = unwrapParenthesized(fn.returnType);
        if (returnType.kind !== "TypeReferenceNode") return "";
        const promiseResult = returnType.typeArgs?.[0];
        if (!promiseResult) return "";
        schemaDeclarations.push(
          `const ${resultName} = ${callbackCodec(emitResultSchema(promiseResult))};`,
        );
        call = `$funkscriptCheckedPromise($value, ${argsName}, ${resultName})`;
      } else if (kind === "void") {
        ctx.checkedCallbackKinds.add("void");
        const hasRest = fn.params.some((param) => param.isRest);
        const maxArgs = hasRest ? "" : `, ${fn.params.length}`;
        call = `$funkscriptCheckedSyncVoid($value, ${argsName}${maxArgs})`;
      } else {
        ctx.checkedCallbackKinds.add("sync");
        schemaDeclarations.push(
          `const ${resultName} = ${callbackCodec(emitResultSchema(fn.returnType))};`,
        );
        call = `$funkscriptCheckedSync($value, ${argsName}, ${resultName})`;
      }
      const expression = option
        ? (() => {
            ctx.addEffectImport("Option");
            const raw = hasEffect
              ? `const $value = Option.isOption($input) ? Option.getOrUndefined($input) : $input; `
              : `const $value = $input; `;
            return `{ ${raw}return $value === null || $value === undefined ? Option.none() : Option.some(${call}); }`;
          })()
        : call;
      return `${key}: (${option ? "$input" : "$value"}: unknown) => ${expression}`;
    })
    .join(", ");
  const optionKeys = callbacks
    .filter((callback) => callback.option)
    .map((callback) => JSON.stringify(callback.field.name.name));
  const keyArgs =
    optionKeys.length > 0
      ? `[] as const, [${optionKeys.join(", ")}] as const`
      : "[] as const";
  const adaptersFactory = `const ${adaptersName} = (() => {\n  const build = () => {\n    ${schemaDeclarations.join("\n    ")}\n    return { ${adapters} };\n  };\n  let adapters: ReturnType<typeof build> | undefined;\n  return () => (adapters ??= build());\n})();`;
  if (hasEffect) {
    const effectCallbacks = callbacks.filter(
      (callback) => callback.kind === "effect",
    );
    const keys = effectCallbacks
      .map((callback) => JSON.stringify(callback.field.name.name))
      .join(" | ");
    const checkedFields = effectCallbacks
      .map((callback) => {
        const { fn, option } = callback;
        const output = unwrapParenthesized(fn.returnType) as EffectTypeNode;
        const params = fn.params.map(emitParamType).join(", ");
        const success = ctx.emitTypeNode(output.success);
        const error = output.error ? ctx.emitTypeNode(output.error) : "never";
        const requirements = output.requirements
          ? ctx.emitTypeNode(output.requirements)
          : "never";
        ctx.addEffectImport("Effect");
        const effectType = `Effect.Effect<${success}, ${error} | $funkscriptCallbackBoundaryError, ${requirements}>`;
        const checkedFn = `(${params}) => ${effectType}`;
        if (option) ctx.addEffectImport("Option");
        return `${emitPropertyKey(callback.field.name.name)}: ${option ? `Option.Option<${checkedFn}>` : checkedFn}`;
      })
      .join("; ");
    const checkedName = `${decl.id.name}Checked`;
    return `\n${adaptersFactory}\n${exp}type ${checkedName} = Omit<${decl.id.name}, ${keys}> & { ${checkedFields} };\n${exp}const ${name} = ($input: ${decl.id.name}): ${checkedName} => $funkscriptDecodeCheckedRecord($input, Schema.Struct({ ${data} }), ${adaptersName}(), ${keyArgs});`;
  }
  return `\n${adaptersFactory}\n${exp}const ${name} = ($input: unknown): ${decl.id.name} => $funkscriptDecodeCheckedRecord($input, Schema.Struct({ ${data} }), ${adaptersName}(), ${keyArgs});`;
}
