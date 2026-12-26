import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import type * as SchemaAST from "effect/SchemaAST";
import * as SchemaIssue from "effect/SchemaIssue";
import { z } from "zod";
import { attachObjectFields, type ObjectProjection } from "./object-fields.js";
import { wrapCallableEffectSchema } from "./callable-schema.js";

/**
 * Callable Effect schema wrapping a Zod validator.
 * Can be decoded with Schema.decodeUnknown, Schema.decodeUnknownSync, etc.,
 * or called directly as a constructor `schema(input)`. Direct `schema(input)` calls
 * run synchronously and require synchronous Zod schemas; use `Schema.decodeUnknown`
 * (or `Schema.decodeUnknownEffect` / `Schema.decodeUnknownPromise`) for async Zod schemas.
 */
export interface ZodEffectSchema<Output, Input = unknown> extends Schema.Codec<
  Output,
  Input
> {
  (input: unknown): Output;
  readonly "~standard"?: z.ZodTypeAny["~standard"];
}

function convertZodErrorToIssue(
  ast: SchemaAST.AST,
  error: z.ZodError,
  input: unknown,
  options: SchemaAST.ParseOptions | undefined,
): SchemaIssue.Issue {
  if (error.issues.length === 0) {
    return new SchemaIssue.InvalidType(ast, input, options);
  }

  const issues: SchemaIssue.Issue[] = error.issues.map((iss) => {
    const leaf = new SchemaIssue.InvalidValue(
      { message: iss.message },
      input,
      options,
    );
    if (iss.path && iss.path.length > 0) {
      return new SchemaIssue.Pointer(iss.path, leaf);
    }
    return leaf;
  });

  if (issues.length === 1) {
    return issues[0];
  }

  return new SchemaIssue.Composite(
    ast,
    issues as unknown as readonly [SchemaIssue.Issue, ...SchemaIssue.Issue[]],
    input,
    options,
  );
}

function forwardEffectIssuesToZod(
  issue: SchemaIssue.Issue,
  ctx: z.RefinementCtx,
): void {
  const formatted = SchemaIssue.makeFormatterStandardSchemaV1()(issue);
  for (const item of formatted.issues) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: item.path as (string | number)[],
      message: item.message,
    });
  }
}

function isZodAsyncError(err: unknown): boolean {
  return err instanceof Error && /async/i.test(err.message);
}

function isEffectAsyncDecodeError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (/async/i.test(err.message)) return true;
  const cause = (
    err as { cause?: { reasons?: Array<{ defect?: { _tag?: string } }> } }
  ).cause;
  return (
    cause?.reasons?.some(
      (reason) => reason.defect?._tag === "AsyncFiberError",
    ) ?? false
  );
}

/**
 * Wraps an external Zod schema into an Effect Schema for use in
 * FunkScript pipelines, schema decoding, and pattern matching.
 *
 * Calling the returned `schema(input)` constructor directly requires a synchronous Zod
 * schema; use `Schema.decodeUnknown` for asynchronous Zod schemas.
 *
 * @param zodSchema Any Zod schema (z.ZodTypeAny)
 * @returns An Effect Schema with type inference, callable constructor, and error preservation
 */
export function fromZod<T extends z.ZodObject>(
  zodSchema: T,
): ZodEffectSchema<z.output<T>, z.input<T>> &
  ObjectProjection<z.output<T>, z.input<T>>;
export function fromZod<T extends z.ZodTypeAny>(
  zodSchema: T,
): ZodEffectSchema<z.output<T>, z.input<T>>;
export function fromZod<T extends z.ZodTypeAny>(
  zodSchema: T,
): ZodEffectSchema<z.output<T>, z.input<T>> {
  const rawSchema = Schema.declareConstructor<z.output<T>, z.input<T>>()(
    [],
    () => (input, ast, options) => {
      try {
        const parsed = zodSchema.safeParse(input);
        if (parsed.success) {
          return Effect.succeed(parsed.data);
        }
        return Effect.fail(
          convertZodErrorToIssue(ast, parsed.error, input, options),
        );
      } catch (err: unknown) {
        if (!isZodAsyncError(err)) {
          throw err;
        }
        return Effect.tryPromise({
          try: () => zodSchema.safeParseAsync(input),
          catch: (asyncErr) =>
            new SchemaIssue.InvalidValue(
              {
                message:
                  asyncErr instanceof Error
                    ? asyncErr.message
                    : String(asyncErr),
              },
              input,
              options,
            ),
        }).pipe(
          Effect.flatMap((parsed) => {
            if (parsed.success) {
              return Effect.succeed(parsed.data);
            }
            return Effect.fail(
              convertZodErrorToIssue(ast, parsed.error, input, options),
            );
          }),
        );
      }
    },
  );

  const schema = wrapCallableEffectSchema(rawSchema) as ZodEffectSchema<
    z.output<T>,
    z.input<T>
  >;

  if (zodSchema["~standard"]) {
    (schema as { "~standard"?: z.ZodTypeAny["~standard"] })["~standard"] =
      zodSchema["~standard"];
  }

  if (zodSchema instanceof z.ZodObject) {
    attachObjectFields(schema, () => {
      if (zodSchema.def.checks?.length || zodSchema.def.catchall) {
        throw new TypeError(
          "Derive fields from a plain Zod object before adding object checks or a catchall policy.",
        );
      }
      return Object.fromEntries(
        Object.entries(zodSchema.shape).map(([key, field]) => {
          if (!(field instanceof z.ZodType))
            throw new TypeError("Expected a Zod field validator.");
          if (field._zod.optin && !field._zod.optout) {
            throw new TypeError(
              `Derive fields before adding a default to Zod field '${key}'.`,
            );
          }
          const codec = fromZod(field);
          return [key, field._zod.optout ? Schema.optionalKey(codec) : codec];
        }),
      );
    });
  }
  return schema;
}

/**
 * Exposes a FunkScript/Effect Schema as a standard Zod schema
 * that passes .safeParse, .parse, .safeParseAsync, and .parseAsync checks,
 * preserves validation error paths/messages, and supports schema composition.
 *
 * @param schema An Effect Schema or Codec
 * @returns A Zod schema implementing z.ZodType with standard parsing methods
 */
export function toZod<A, I = unknown>(
  schema: Schema.Schema<A> | Schema.Codec<A, I>,
): z.ZodType<A, I> {
  return z.unknown().transform((val, ctx) => {
    try {
      const res = Schema.decodeUnknownResult(schema as Schema.Codec<A, I>)(
        val,
        {
          errors: "all",
        },
      );
      if (Result.isSuccess(res)) {
        return res.success;
      }
      forwardEffectIssuesToZod(res.failure.issue, ctx);
      return z.NEVER;
    } catch (err: unknown) {
      if (!isEffectAsyncDecodeError(err)) {
        throw err;
      }
      return Schema.decodeUnknownPromise(schema as Schema.Codec<A, I>)(val, {
        errors: "all",
      }).then(
        (decoded) => decoded,
        (asyncErr: unknown) => {
          if (
            typeof asyncErr === "object" &&
            asyncErr !== null &&
            "issue" in asyncErr &&
            asyncErr.issue
          ) {
            forwardEffectIssuesToZod(asyncErr.issue as SchemaIssue.Issue, ctx);
          } else {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message:
                asyncErr instanceof Error ? asyncErr.message : String(asyncErr),
            });
          }
          return z.NEVER;
        },
      );
    }
  }) as unknown as z.ZodType<A, I>;
}

/**
 * Schema decoder helper delegating to Effect Schema.decodeUnknownEffect.
 */
export const decodeUnknown: typeof Schema.decodeUnknownEffect =
  Schema.decodeUnknownEffect;
export const decodeUnknownSync = Schema.decodeUnknownSync;
export const decodeUnknownPromise = Schema.decodeUnknownPromise;
export const decodeUnknownResult = Schema.decodeUnknownResult;

/**
 * Schema proxy ensuring `Schema.decodeUnknown` and pipeline `Schema.decode`
 * are available across all runtimes and FunkScript pipelines.
 */
export const InteropSchema: typeof Schema & {
  decodeUnknown: typeof Schema.decodeUnknownEffect;
  decode: typeof Schema.decodeUnknownEffect;
} = new Proxy(Schema, {
  get(target, prop, receiver) {
    if (prop === "decodeUnknown" || prop === "decode") {
      return target.decodeUnknownEffect;
    }
    return Reflect.get(target, prop, receiver) as unknown;
  },
}) as typeof Schema & {
  decodeUnknown: typeof Schema.decodeUnknownEffect;
  decode: typeof Schema.decodeUnknownEffect;
};
