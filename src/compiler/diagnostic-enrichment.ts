import { extractNonExhaustiveArms } from "./diagnostics-json.js";
import {
  effectTypesInDiagnostic,
  missingServicesFromEffectChannels,
} from "./effect-diagnostic.js";

/** Recognize missing generated decoders only when TypeScript reports an unresolved identifier. */
export function recordContractDecoderDiagnostic(
  typeScriptCode: number,
  identifier: string,
  generated: string,
): { code: string; message: string } | undefined {
  if (typeScriptCode !== 2304) return undefined;
  for (const [suffix, code] of [
    ["DecodeChecked", "CHECKED_DECODER_UNSUPPORTED"],
    ["FromUnknown", "CONTRACT_DECODER"],
  ] as const) {
    if (!identifier.endsWith(suffix)) continue;
    const contract = identifier.slice(0, -suffix.length);
    if (
      !generated.includes(
        `declare const $funkscriptRecordContract$${contract}: unique symbol;`,
      )
    )
      continue;
    return {
      code,
      message:
        suffix === "DecodeChecked"
          ? `${contract} has no generated checked decoder for this signature. Checked decoders support non-generic callback fields whose data, arguments and results use supported primitives, literals/unions, local or imported data schemas, and verified tagged unions; use explicit callback adapters for other shapes.`
          : `${contract} is a compile-time record contract and has no generated FromUnknown decoder. Use its DecodeChecked function when supported, or validate data separately and use an explicit checked callback boundary.`,
    };
  }
  return undefined;
}

/** Messages shared by the existing and native TypeScript diagnostic backends. */
export function enrichTypeScriptDiagnostic(
  typeScriptCode: number,
  initialCode: number | string,
  raw: string,
  getErrorNames: () => ReadonlySet<string> = () => new Set(),
): {
  code: number | string;
  message: string;
  explanation: string;
  suggestedAction?: string;
} {
  let code = initialCode;
  let message = raw;
  let explanation =
    typeof code === "number"
      ? `TypeScript reported diagnostic TS${code} for the generated source.`
      : message;
  let suggestedAction: string | undefined;

  if (
    (typeScriptCode === 2488 || typeScriptCode === 2461) &&
    /Promise/.test(message)
  ) {
    code = "PROMISE_BIND";
    message =
      "Cannot bind raw Promise in effect block. External asynchronous calls must be explicitly lifted using the 'js' operator (e.g. '<- js <expr>') or wrapped in 'Effect.tryPromise'.";
    explanation = message;
    suggestedAction =
      "Use '<- js <expr>' to lift foreign asynchronous calls into the effect block.";
  }
  const missingField =
    typeScriptCode === 2741
      ? message.match(
          /^Property '([^']+)' is missing in type .+ but required in type /,
        )
      : null;
  if (missingField) {
    const field = missingField[1];
    message = `This value is missing the required field '${field}'.`;
    explanation =
      "The value does not contain a field required by its declared type.";
    suggestedAction = `Add the '${field}' field with a value of the expected type.`;
  }
  const missingFields =
    typeScriptCode === 2739
      ? message.match(
          / is missing the following properties from type .+: (.+)$/,
        )?.[1]
      : undefined;
  if (
    missingFields &&
    /^[\p{ID_Start}_$][\p{ID_Continue}$]*(?:, [\p{ID_Start}_$][\p{ID_Continue}$]*)*$/u.test(
      missingFields,
    )
  ) {
    const fields = missingFields
      .split(", ")
      .map((field) => `'${field}'`)
      .join(", ");
    message = `This value is missing required fields: ${fields}.`;
    explanation =
      "The value does not contain fields required by its declared type.";
    suggestedAction = `Add the missing fields ${fields} with values of the expected types.`;
  }
  const effects = effectTypesInDiagnostic(message);
  if (
    [2322, 2345, 2375, 2379].includes(typeScriptCode) &&
    /^(?:Type|Argument of type) 'Effect(?:\.Effect)?\s*</.test(message) &&
    /is not assignable to (?:parameter of )?type 'Effect(?:\.Effect)?\s*</.test(
      message,
    ) &&
    effects.length >= 2
  ) {
    const [actual, expected] = effects;
    if (!actual || !expected) {
      // Unreachable because regex matched two Effect<...> groups
    } else {
      const sameChannel = (left: string, right: string) =>
        left.replace(/\s+/g, " ").trim() === right.replace(/\s+/g, " ").trim();
      const errorNames = getErrorNames();
      const display = (type: string) =>
        type.replace(
          /\b([A-Za-z_][\w]*)\$Class\b/g,
          (generated, name: string) =>
            errorNames.has(name) ? name : generated,
        );
      const successCompatible =
        actual[0] === "never" || sameChannel(actual[0], expected[0]);
      if (
        successCompatible &&
        sameChannel(actual[2], expected[2]) &&
        !sameChannel(actual[1], expected[1])
      ) {
        code = "UNHANDLED_ERROR";
        explanation =
          "An Effect's typed error channel does not match the expected failure type.";
        suggestedAction =
          "Handle the failing error with Effect.catchTag/Effect.catch, or update the declared error type.";
        message = `Effect error channel mismatch: expected ${display(expected[1])}, got ${display(actual[1])}.`;
      } else if (
        successCompatible &&
        sameChannel(actual[1], expected[1]) &&
        !sameChannel(actual[2], expected[2])
      ) {
        const missing = missingServicesFromEffectChannels(
          actual[2],
          expected[2],
        );
        if (missing.length > 0) {
          code = "MISSING_SERVICE";
          explanation =
            "The Effect requires services that the expected type does not provide.";
          suggestedAction =
            "Provide the missing service(s) with Effect.provide(<Service>Live), or update the declared requirements.";
          message = `Missing service${missing.length === 1 ? "" : "s"} ${missing.join(", ")} in Effect environment.`;
        }
      }
    }
  }
  if (typeScriptCode === 2349 && message.includes("NonExhaustiveError")) {
    code = "NON_EXHAUSTIVE_MATCH";
    const tag = message.match(/_tag:\s*["']([^"']+)["']/)?.[1];
    const boolean = message.match(/NonExhaustiveError<(true|false)>/)?.[1];
    const arms = extractNonExhaustiveArms(message);
    const knownArms =
      arms.length > 1 && arms.every((arm) => arm !== "| _ => ???")
        ? arms.map((arm) => arm.replace(/\?\?\?$/, "...")).join(", ")
        : undefined;
    const details = knownArms
      ? ` Missing cases: ${knownArms}`
      : tag
        ? ` Missing variant: '${tag}'.`
        : boolean
          ? ` Missing case: '${boolean}'.`
          : "";
    explanation =
      "The pattern match expression does not handle all possible variants of the scrutinee type.";
    suggestedAction = knownArms
      ? `Add arms ${knownArms}, or use wildcard '| _ => ...' to handle remaining cases.`
      : tag
        ? `Add arm '| ${tag} => ...' or use wildcard '| _ => ...' to handle remaining cases.`
        : boolean
          ? `Add arm '| ${boolean} => ...' or use wildcard '| _ => ...' to handle remaining cases.`
          : "Add arms for the missing variants or use a wildcard '| _ => ...'.";
    message = `Pattern match is not exhaustive.${details} In FunkScript, all variants must be handled or guarded with a fallback '| _ =>'.`;
  }
  const nullishPatternMatch =
    typeScriptCode === 2769
      ? message.match(
          /'_tag' does not exist in type 'PatternMatcher<(.+)>'\./,
        )?.[1]
      : undefined;
  if (
    nullishPatternMatch &&
    /\b(?:undefined|null)\b/.test(nullishPatternMatch)
  ) {
    code = "UNHANDLED_NULLISH";
    message = `Cannot match raw nullish value '${nullishPatternMatch}' with Option/tagged patterns directly.`;
    explanation =
      "External TypeScript or Effect values typed as 'T | null | undefined' are not Effect Options until lifted or annotated as JSNullish<T>.";
    suggestedAction =
      "Wrap the scrutinee with 'Option.fromNullishOr(...)' (or 'fromNullishOrElse(..., fallback)'), or annotate it as 'JSNullish<T>' before matching.";
  }
  return {
    code,
    message,
    explanation,
    ...(suggestedAction ? { suggestedAction } : {}),
  };
}
