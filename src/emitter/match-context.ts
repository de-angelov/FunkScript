import type {
  BindingTarget,
  Expression,
  FunctionBody,
  MatchExpression,
  Pattern,
  RecordPattern,
  RecordTypeField,
  RecordTypeNode,
  StringLiteral,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";
import type { ImmutableProgramFacts } from "../semantic/checked-program.js";
import type { EmitContext } from "./context.js";
import { sourceNames } from "./local-bindings.js";
import { MatchEmitter, type RecordFieldInfo } from "./match.js";
import { emitTaggedMatch } from "./tagged-match.js";

export interface MatchContextHost {
  readonly facts: ImmutableProgramFacts;
  readonly bindings: ImmutableProgramFacts["bindings"];
  readonly recordContracts: ImmutableProgramFacts["recordContracts"];
  readonly variantFields: ImmutableProgramFacts["variantFields"];
  readonly parameterScopes: Array<Map<string, boolean>>;
  readonly variableTypeScopes: Array<Map<string, TypeNode | undefined>>;
  readonly localBindingScopes: Array<
    Map<string, { init: Expression; isMut: boolean }>
  >;
  readonly recordScopes: Array<
    Map<string, Map<string, RecordFieldInfo> | undefined>
  >;
  readonly sourceProgram: import("../ast/types.js").Program | undefined;
  emitExpression(expr: Expression): string;
  emitFunctionBody(
    body: FunctionBody,
    preserveReturnLiterals?: boolean,
  ): string;
  emitArrowExpression(expr: Expression): string;
  withEmitContext<T>(patch: Partial<EmitContext>, fn: () => T): T;
  emitBindingTarget(target: BindingTarget | Pattern): string;
  emitStringLiteral(lit: StringLiteral): string;
  emitTypeParameters(
    typeParams?: readonly TypeParameter[],
    isArrow?: boolean,
  ): string;
  collectBindingNames(target: BindingTarget | Pattern): string[];
  recordField(expr: Expression): RecordFieldInfo | undefined;
  recordFields(name: string): Map<string, RecordFieldInfo> | undefined;
  getRecordTypeNode(name: string): RecordTypeNode | undefined;
  getTypeNodeForExpression(expr: Expression): TypeNode | undefined;
  requireEffect(siteOffset?: number): string;
  addEffectImport(name: string): void;
  markNeedsTsPattern(): void;
}

export function emitMatchWithContext(
  host: MatchContextHost,
  expr: MatchExpression,
  pipelineScrutineeType?: TypeNode,
  pipelineSource?: Expression,
  pipelineScrutineeCompanion?: string,
): string {
  return new MatchEmitter({
    emitExpression: (expression) => host.emitExpression(expression),
    emitFunctionBody: (body, preserveReturnLiterals) =>
      host.emitFunctionBody(body, preserveReturnLiterals),
    emitArrowExpression: (expression) => host.emitArrowExpression(expression),
    withNonContextualRecord: (fn) =>
      host.withEmitContext({ contextualRecord: false }, fn),
    emitBindingTarget: (target) => host.emitBindingTarget(target),
    emitStringLiteral: (literal) => host.emitStringLiteral(literal),
    recordField: (expression) => host.recordField(expression),
    recordFields: (name) => host.recordFields(name),
    getRecordTypeNode: (name) => host.getRecordTypeNode(name),
    getVariantFields: (name) => host.variantFields.get(name),
    isTaggedUnionVariant: (type, variant) =>
      host.facts.taggedUnionVariants.get(type)?.has(variant) ?? false,
    recordContracts: host.recordContracts,
    sourceNames: sourceNames(host.sourceProgram),
    requireEffect: (siteOffset) => host.requireEffect(siteOffset),
    addEffectImport: (name) => host.addEffectImport(name),
    getTypeNodeForExpression: (expression) =>
      host.getTypeNodeForExpression(expression),
    emitTaggedMatch: (expression, arms, inputType, source) =>
      emitTaggedMatch(
        {
          taggedUnionVariants: host.facts.taggedUnionVariants,
          taggedUnionParameters: host.facts.taggedUnionParameters,
          localBindingScopes: host.localBindingScopes,
          importedTaggedUnionNames: host.facts.importedTaggedUnionNames,
          getTypeNodeForExpression: (value) =>
            host.getTypeNodeForExpression(value),
          parameterScopes: host.parameterScopes,
          bindings: host.bindings,
          importedTaggedFactories: host.facts.importedTaggedFactories,
          collectBindingNames: (target) => host.collectBindingNames(target),
          emitExpression: (value) => host.emitExpression(value),
          emitTypeParameters: (params, arrow) =>
            host.emitTypeParameters(params, arrow),
        },
        expression,
        arms,
        inputType,
        source,
      ),
    requireTsPattern: () => {
      host.markNeedsTsPattern();
    },
    enterOptionalPayload: (name, fields, _arm, payloadType) => {
      host.recordScopes.push(new Map([[name, fields]]));
      host.parameterScopes.push(new Map([[name, false]]));
      host.variableTypeScopes.push(new Map([[name, payloadType]]));
    },
    leaveOptionalPayload: () => {
      host.variableTypeScopes.pop();
      host.parameterScopes.pop();
      host.recordScopes.pop();
    },
    enterOptionalRecordPattern: (pattern, fields, _arm, payloadType) => {
      const recordScope = new Map<string, Map<string, RecordFieldInfo>>();
      const paramScope = new Map<string, boolean>();
      const varTypeScope = new Map<string, TypeNode | undefined>();

      const lookupFields = (
        typeNode: TypeNode | undefined,
      ): RecordTypeField[] | undefined => {
        if (typeNode?.kind === "RecordTypeNode") return typeNode.fields;
        if (typeNode?.kind === "TypeReferenceNode") {
          const contract =
            host.getRecordTypeNode(typeNode.name.name) ??
            host.recordContracts.get(typeNode.name.name);
          if (contract?.kind === "RecordTypeNode") return contract.fields;
        }
        return undefined;
      };

      const registerRecordPatternFields = (
        pat: RecordPattern,
        fieldsMap?: Map<string, RecordFieldInfo>,
        recordTypeFields?: RecordTypeField[],
      ) => {
        for (const f of pat.fields) {
          if (f.isRest) {
            paramScope.set(f.key.name, false);
            continue;
          }
          if (f.pattern?.kind === "WildcardPattern") continue;
          const info = fieldsMap?.get(f.key.name);
          const isOpt = info?.optional === true;
          const fieldTypeNode = recordTypeFields?.find(
            (tf) => tf.name.name === f.key.name,
          )?.typeAnnotation;

          if (f.pattern?.kind === "RecordPattern") {
            registerRecordPatternFields(
              f.pattern,
              info?.fields,
              lookupFields(fieldTypeNode),
            );
          } else {
            const varName =
              f.pattern?.kind === "VariablePattern"
                ? f.pattern.name.name
                : f.key.name;
            paramScope.set(varName, isOpt);
            if (info?.fields) {
              recordScope.set(varName, info.fields);
            }
            if (fieldTypeNode) {
              varTypeScope.set(
                varName,
                isOpt
                  ? {
                      kind: "TypeReferenceNode",
                      name: {
                        kind: "Identifier",
                        name: "Option",
                        span: f.span,
                      },
                      typeArgs: [fieldTypeNode],
                      span: f.span,
                    }
                  : fieldTypeNode,
              );
            }
          }
        }
      };

      registerRecordPatternFields(pattern, fields, lookupFields(payloadType));

      host.recordScopes.push(recordScope);
      host.parameterScopes.push(paramScope);
      host.variableTypeScopes.push(varTypeScope);
    },
    leaveOptionalRecordPattern: () => {
      host.variableTypeScopes.pop();
      host.parameterScopes.pop();
      host.recordScopes.pop();
    },
  }).emitMatchExpression(
    expr,
    pipelineScrutineeType,
    pipelineSource,
    pipelineScrutineeCompanion,
  );
}
