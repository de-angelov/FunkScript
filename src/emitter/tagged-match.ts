import type {
  Expression,
  MatchArm,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";

interface TaggedMatchContext {
  taggedUnionVariants: ReadonlyMap<string, ReadonlySet<string>>;
  taggedUnionParameters: ReadonlyMap<string, TypeParameter[]>;
  localBindingScopes: ReadonlyArray<ReadonlyMap<string, unknown>>;
  importedTaggedUnionNames: ReadonlySet<string>;
  getTypeNodeForExpression(expression: Expression): TypeNode | undefined;
  isKnownTaggedConstructor(
    expression: Expression,
    variants: ReadonlySet<string>,
    seen: Set<string>,
  ): boolean;
  emitExpression(expression: Expression): string;
  emitTypeParameters(params: TypeParameter[], genericArrow: boolean): string;
}

export function emitTaggedMatch(
  ctx: TaggedMatchContext,
  expression: Expression | undefined,
  arms: MatchArm[],
  inputType?: TypeNode,
  pipelineSource?: Expression,
): string | undefined {
  const constructors = arms.flatMap((arm) =>
    arm.pattern.kind === "ConstructorPattern"
      ? [arm.pattern.constructorName.name]
      : [],
  );
  if (new Set(constructors).size < 2) return undefined;
  const candidates = [...ctx.taggedUnionVariants].filter(
    ([name, variants]) =>
      ctx.taggedUnionParameters.has(name) &&
      constructors.every((variant) => variants.has(variant)),
  );
  const visible = candidates.filter(([name]) => !name.startsWith("import("));
  const chosen = visible.length ? visible : candidates;
  if (chosen.length !== 1) return undefined;
  const [name] = chosen[0];
  const source = expression ?? pipelineSource;
  const localSource =
    source?.kind === "Identifier" &&
    ctx.localBindingScopes.some((scope) => scope.has(source.name));
  const knownType = localSource
    ? undefined
    : expression
      ? ctx.getTypeNodeForExpression(expression)
      : inputType;
  if (knownType) return undefined;
  if (
    !source ||
    !ctx.isKnownTaggedConstructor(
      source,
      ctx.taggedUnionVariants.get(name)!,
      new Set(),
    )
  )
    return undefined;
  const input = expression ? ctx.emitExpression(expression) : "$v";
  const params = ctx.taggedUnionParameters.get(name)!;
  if (params.length === 0) return `match<${name}>(${input})`;
  if (ctx.importedTaggedUnionNames.has(name)) {
    const anyArgs = params.map(() => "any").join(", ");
    const inferredNames = params.map((_, index) => `$funscriptType${index}`);
    const inferredArgs = inferredNames
      .map((param) => `infer ${param}`)
      .join(", ");
    const resultType = `$funscriptInput extends ${name}<${inferredArgs}> ? ${name}<${inferredNames.join(", ")}> : never`;
    return `match((<$funscriptInput extends ${name}<${anyArgs}>>($value: $funscriptInput): ${resultType} => $value as unknown as ${resultType})(${input}))`;
  }
  const typeParams = ctx.emitTypeParameters(params, true);
  const args = params.map((param) => param.name.name).join(", ");
  return `match((${typeParams}($value: ${name}<${args}>): ${name}<${args}> => $value)(${input}))`;
}
