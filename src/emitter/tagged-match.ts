import type {
  Expression,
  BindingTarget,
  Pattern,
  MatchArm,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";
import { collectLocalBindings } from "./local-bindings.js";

interface TaggedMatchContext {
  taggedUnionVariants: ReadonlyMap<string, ReadonlySet<string>>;
  taggedUnionParameters: ReadonlyMap<string, ReadonlyArray<TypeParameter>>;
  localBindingScopes: Array<Map<string, { init: Expression; isMut: boolean }>>;
  parameterScopes: Array<Map<string, boolean>>;
  bindings: ReadonlyMap<string, { init: Expression; isMut: boolean }>;
  importedTaggedFactories: ReadonlyMap<string, string>;
  collectBindingNames(target: BindingTarget | Pattern): string[];
  importedTaggedUnionNames: ReadonlySet<string>;
  getTypeNodeForExpression(expression: Expression): TypeNode | undefined;
  emitExpression(expression: Expression): string;
  emitTypeParameters(
    params: ReadonlyArray<TypeParameter>,
    genericArrow: boolean,
  ): string;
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
  if (chosen.length !== 1 || !chosen[0]) return undefined;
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
    !isKnownTaggedConstructor(
      ctx,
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
    const inferredNames = params.map((_, index) => `$funkscriptType${index}`);
    const inferredArgs = inferredNames
      .map((param) => `infer ${param}`)
      .join(", ");
    const resultType = `$funkscriptInput extends ${name}<${inferredArgs}> ? ${name}<${inferredNames.join(", ")}> : never`;
    return `match((<$funkscriptInput extends ${name}<${anyArgs}>>($value: $funkscriptInput): ${resultType} => $value as unknown as ${resultType})(${input}))`;
  }
  const typeParams = ctx.emitTypeParameters(params, true);
  const args = params.map((param) => param.name.name).join(", ");
  return `match((${typeParams}($value: ${name}<${args}>): ${name}<${args}> => $value)(${input}))`;
}

function isKnownTaggedConstructor(
  ctx: TaggedMatchContext,
  expression: Expression,
  variants: ReadonlySet<string>,
  seen: Set<string>,
): boolean {
  const candidate =
    expression.kind === "CallExpression" ? expression.callee : expression;
  if (expression.kind === "CallExpression" && candidate.kind === "Identifier") {
    const variant = ctx.importedTaggedFactories.get(candidate.name);
    if (
      variant &&
      variants.has(variant) &&
      !seen.has(candidate.name) &&
      !ctx.bindings.has(candidate.name) &&
      !ctx.localBindingScopes.some((scope) => scope.has(candidate.name)) &&
      !ctx.parameterScopes.some((scope) => scope.has(candidate.name))
    )
      return true;
  }
  if (
    (candidate.kind === "Identifier" || candidate.kind === "UpperIdentifier") &&
    variants.has(candidate.name) &&
    !seen.has(candidate.name)
  ) {
    return (
      !ctx.bindings.has(candidate.name) &&
      !ctx.localBindingScopes.some((scope) => scope.has(candidate.name)) &&
      !ctx.parameterScopes.some((scope) => scope.has(candidate.name))
    );
  }
  if (
    expression.kind === "CallExpression" &&
    candidate.kind === "Identifier" &&
    !seen.has(candidate.name)
  ) {
    const binding = findLocalBinding(ctx, candidate.name);
    if (
      binding &&
      !binding.isMut &&
      binding.init.kind === "FunctionExpression"
    ) {
      const fn = binding.init;
      const nextSeen = new Set([
        ...seen,
        candidate.name,
        ...fn.params.flatMap((param) => ctx.collectBindingNames(param.name)),
      ]);
      const result =
        fn.body.kind === "BlockStatement" ? fn.body.finalExpression : fn.body;
      if (!result) return false;
      if (fn.body.kind === "BlockStatement")
        ctx.localBindingScopes.push(collectLocalBindings(fn.body.statements));
      try {
        return isKnownTaggedConstructor(ctx, result, variants, nextSeen);
      } finally {
        if (fn.body.kind === "BlockStatement") ctx.localBindingScopes.pop();
      }
    }
  }
  if (expression.kind !== "Identifier" || seen.has(expression.name))
    return false;
  const binding = findLocalBinding(ctx, expression.name);
  return (
    !!binding &&
    !binding.isMut &&
    isKnownTaggedConstructor(
      ctx,
      binding.init,
      variants,
      new Set([...seen, expression.name]),
    )
  );
}

function findLocalBinding(
  ctx: TaggedMatchContext,
  name: string,
): { init: Expression; isMut: boolean } | undefined {
  let binding: { init: Expression; isMut: boolean } | undefined;
  for (let i = ctx.localBindingScopes.length - 1; i >= 0; i--) {
    binding = ctx.localBindingScopes[i]?.get(name);
    if (binding) break;
  }
  if (!binding && ctx.parameterScopes.some((scope) => scope.has(name)))
    return undefined;
  return binding ?? ctx.bindings.get(name);
}
