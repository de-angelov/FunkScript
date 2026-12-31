import type * as SchemaAST from "effect/SchemaAST";
import * as SchemaIssue from "effect/SchemaIssue";

export interface ExternalIssue {
  readonly message: string;
  readonly path?: readonly PropertyKey[];
  readonly input?: unknown;
}

export const formatEffectIssues = SchemaIssue.makeFormatterStandardSchemaV1();

/** Convert external validator issues into Effect `SchemaIssue.Issue` values. */
export function externalIssuesToEffectIssue(
  ast: SchemaAST.AST,
  issues: readonly ExternalIssue[],
  input: unknown,
  options: SchemaAST.ParseOptions | undefined,
): SchemaIssue.Issue {
  if (issues.length === 0) {
    return new SchemaIssue.InvalidType(ast, input, options);
  }
  const converted = issues.map((issue) => {
    const leaf = new SchemaIssue.InvalidValue(
      { message: issue.message },
      "input" in issue ? issue.input : input,
      options,
    );
    return issue.path && issue.path.length > 0
      ? new SchemaIssue.Pointer(issue.path, leaf)
      : leaf;
  });
  const [first, ...rest] = converted;
  return rest.length > 0
    ? new SchemaIssue.Composite(ast, [first!, ...rest], input, options)
    : first!;
}
