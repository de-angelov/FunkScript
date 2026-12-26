import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import type * as SchemaAST from "effect/SchemaAST";
import * as SchemaIssue from "effect/SchemaIssue";
import * as v from "valibot";
import { attachObjectFields, type ObjectProjection } from "./object-fields.js";
import { wrapCallableEffectSchema } from "./callable-schema.js";

const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1();

function forwardResult<A>(
  result: Result.Result<A, Schema.SchemaError>,
  context: v.RawTransformContext<unknown>,
): A {
  if (Result.isSuccess(result)) return result.success;
  for (const issue of formatIssues(result.failure.issue).issues) {
    let input = context.dataset.value;
    const path: v.IssuePathItem[] = [];
    for (const segment of issue.path ?? []) {
      const key = typeof segment === "object" ? segment.key : segment;
      const value =
        typeof input === "object" && input !== null
          ? (Object.getOwnPropertyDescriptor(input, key)?.value as unknown)
          : undefined;
      if (Array.isArray(input) && typeof key === "number") {
        path.push({ type: "array", origin: "value", input, key, value });
      } else if (
        input !== null &&
        typeof input === "object" &&
        typeof key === "string"
      ) {
        path.push({
          type: "object",
          origin: "value",
          input: input as Record<string, unknown>,
          key,
          value,
        });
      } else {
        path.push({ type: "unknown", origin: "value", input, key, value });
      }
      input = value;
    }
    const [head, ...tail] = path;
    context.addIssue({
      message: issue.message,
      input,
      path: head ? [head, ...tail] : undefined,
    });
    if (context.config.abortEarly) break;
  }
  return context.NEVER;
}

type Decoder = Schema.ConstraintDecoder<unknown>;

/** Run the original Effect decoder, including its checks, defaults and transformations. */
export function toValibot<S extends Decoder>(
  schema: S,
  options?: { async?: false },
): v.GenericSchema<S["Encoded"], S["Type"]>;
export function toValibot<S extends Decoder>(
  schema: S,
  options: { async: true },
): v.GenericSchemaAsync<S["Encoded"], S["Type"]>;
export function toValibot(
  schema: Decoder,
  options?: { async?: boolean },
): v.GenericSchema | v.GenericSchemaAsync {
  if (options?.async) {
    const decode = Schema.decodeUnknownEffect(schema);
    return v.pipeAsync(
      v.unknown(),
      v.rawTransformAsync(async (ctx) => {
        const effect = decode(ctx.dataset.value, {
          errors: ctx.config.abortEarly ? "first" : "all",
        });
        return forwardResult(
          await Effect.runPromise(Effect.result(effect)),
          ctx,
        );
      }),
    );
  }
  const decode = Schema.decodeUnknownResult(schema);
  return v.pipe(
    v.unknown(),
    v.rawTransform((ctx) =>
      forwardResult(
        decode(ctx.dataset.value, {
          errors: ctx.config.abortEarly ? "first" : "all",
        }),
        ctx,
      ),
    ),
  );
}

function toEffectIssue(
  issues: [v.BaseIssue<unknown>, ...v.BaseIssue<unknown>[]],
  ast: SchemaAST.Declaration,
  input: unknown,
  options: SchemaAST.ParseOptions,
): SchemaIssue.Issue {
  function convert(issue: v.BaseIssue<unknown>): SchemaIssue.Issue {
    const leaf = new SchemaIssue.InvalidValue(
      { message: issue.message },
      issue.input,
      options,
    );
    if (!issue.path?.length) return leaf;
    return new SchemaIssue.Pointer(
      issue.path.map(({ key }) =>
        typeof key === "string" ||
        typeof key === "number" ||
        typeof key === "symbol"
          ? key
          : String(key),
      ),
      leaf,
    );
  }
  const [first, ...rest] = issues;
  return rest.length
    ? new SchemaIssue.Composite(
        ast,
        [convert(first), ...rest.map(convert)],
        input,
        options,
      )
    : convert(first);
}

type ValibotSchema = v.GenericSchema | v.GenericSchemaAsync;
type Wrapped<T extends ValibotSchema> = Schema.Codec<
  v.InferOutput<T>,
  v.InferInput<T>
> &
  (T extends { type: "object"; entries: v.ObjectEntriesAsync }
    ? ObjectProjection<v.InferOutput<T>, v.InferInput<T>>
    : unknown);

/** Synchronous schemas retain the callable shorthand. Async schemas require an Effect or Promise decoder. */
export function fromValibot<T extends v.GenericSchema>(
  schema: T,
): Wrapped<T> & ((input: unknown) => v.InferOutput<T>);
export function fromValibot<T extends ValibotSchema>(schema: T): Wrapped<T>;
export function fromValibot(
  schema: ValibotSchema,
): Schema.Codec<unknown, unknown> {
  const wrapped = Schema.declareConstructor<unknown, unknown>()(
    [],
    () => (input, ast, options) => {
      const finish = (result: v.SafeParseResult<ValibotSchema>) =>
        result.success
          ? Effect.succeed(result.output)
          : Effect.fail(toEffectIssue(result.issues, ast, input, options));
      const config = { abortEarly: options.errors !== "all" };
      if (schema.async) {
        return Effect.flatMap(
          Effect.promise(() => v.safeParseAsync(schema, input, config)),
          finish,
        );
      }
      return finish(v.safeParse(schema, input, config));
    },
  );
  const result = schema.async ? wrapped : wrapCallableEffectSchema(wrapped);
  if (schema.type === "object" && "entries" in schema) {
    attachObjectFields(result, () => {
      if ("pipe" in schema || "fallback" in schema) {
        throw new TypeError(
          "Derive fields from a plain Valibot object before adding object pipelines or fallbacks.",
        );
      }
      return Object.fromEntries(
        Object.entries(schema.entries as v.ObjectEntriesAsync).map(
          ([key, field]) => {
            if ("default" in field && field.default !== undefined) {
              throw new TypeError(
                `Derive fields before adding a default to Valibot field '${key}'.`,
              );
            }
            const codec = fromValibot(field);
            const optional = ["optional", "exact_optional", "nullish"].includes(
              field.type,
            );
            return [key, optional ? Schema.optionalKey(codec) : codec];
          },
        ),
      );
    });
  }
  return result;
}

// Preserve the original public names for existing consumers.
export { fromValibot as fromValibotSchema, toValibot as toValibotSchema };
