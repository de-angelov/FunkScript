/** Runtime declarations emitted only when a compiled program uses them. */
export interface RuntimeHelperOptions {
  referenceEquality: boolean;
}

export function emitRuntimeHelpers(options: RuntimeHelperOptions): string {
  let header = "";
  if (options.referenceEquality) {
    header += `const referenceEquals = <T extends object>(left: T, right: T): boolean => left === right;\n`;
  }
  return header;
}

/** Import specifiers for helpers that live in the `funkscript/runtime` module. */
export function runtimeHelperImports(options: {
  fromNullishOrElse: boolean;
  fromNullishOr: boolean;
  optionTry: boolean;
  withDefault: boolean;
}): string[] {
  const names: string[] = [];
  if (options.fromNullishOrElse) names.push("fromNullishOrElse");
  if (options.fromNullishOr) names.push("fromNullishOr");
  if (options.optionTry) names.push("optionTry");
  if (options.withDefault) names.push("withDefault");
  return names.sort();
}
