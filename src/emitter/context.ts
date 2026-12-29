import {
  type CallExpression,
  type Expression,
  type MatchExpression,
  type Parameter,
  type TypeNode,
} from "../ast/types.js";
export interface EmitContext {
  readonly inPipelineStage: boolean;
  readonly currentPlaceholderParam: string | null;
  readonly inTryContext: boolean;
  readonly pendingTryThunk: boolean;
  readonly pendingTryRecord: boolean;
  readonly activeSchemaParameters?: ReadonlySet<string>;
  /** Property access already applies field defaults; do not rebuild the base object. */
  readonly suppressRecordDefaults?: boolean;
  /** The record initializes an annotated binding, so literal types are contextual. */
  readonly contextualRecord?: boolean;
}

export interface ExpressionTools {
  state(): EmitContext;
  effectImports: Set<string>;
  esToolkitImports: Set<string>;
  serviceParameterTypes: WeakMap<Parameter, TypeNode>;
  localBindingScopes: Map<string, { init: Expression; isMut: boolean }>[];
  requireOptionTry(): void;
  requireMutative(): void;
  requireReferenceEquality(): void;
  withEmitContext<T>(patch: Partial<EmitContext>, fn: () => T): T;
  emitCodecCall(expr: CallExpression, piped: boolean): string | undefined;
  emitDbg(args?: Expression[], isPipeline?: boolean): string;
  emitFromNullish(
    name: "fromNullishOr" | "fromNullishOrElse",
    args?: Expression[],
  ): string;
  checkRepeatedDecode(input: Expression, stage: Expression): void;
  emitTryArgument(arg: Expression): string;
  isTargetNativeCategory(
    expr: Expression,
    category: string,
    prop: string,
  ): boolean;
  withPlaceholderParam(fn: (param: string) => string): string;
  emitMatchExpression(
    expr: MatchExpression,
    type?: TypeNode,
    source?: Expression,
    companion?: string,
  ): string;
  fieldType(type: TypeNode | undefined, key: string): TypeNode | undefined;
  isRecordType(type: TypeNode | undefined): boolean;
  propsRecordType(type: TypeNode | undefined): TypeNode | undefined;
}
