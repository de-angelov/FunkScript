import type { Program } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import type { CompileOptions } from "../compiler.js";
import { FunkScriptError } from "../errors.js";
import { fileDestructureDepth, isPathPolicyEnabled } from "./project-config.js";
import {
  EFFECT_RETURN_BIND_ACTION,
  EFFECT_RETURN_BIND_MESSAGE,
} from "./rules/control-flow.js";
import { findShadowing, shadowingMessage } from "./rules/shadowing.js";
import {
  validateMatchDepth,
  validateMaxDestructureDepth,
} from "./rules/complexity.js";
import {
  validateNoBannedTypes,
  validateNoHoles,
  validateNoEarlyReturns,
  validateBarePipelines,
} from "./rules/source-syntax.js";
import {
  validateNoTs,
  validateNoGlobalThis,
} from "./rules/source-restrictions.js";
import { validateEffectOnly } from "./rules/effect-only.js";

export function validateSourcePolicies(
  ast: Program,
  filename: string,
  options?: CompileOptions,
) {
  validateNoBannedTypes(ast);
  validateMatchDepth(ast, options?.maxMatchDepth);
  if (!options?.allowHoles) validateNoHoles(ast);
  const allowEarlyReturns =
    options?.allowEarlyReturns ||
    isPathPolicyEnabled(
      options?.allowEarlyReturnsPaths,
      options?.policyRoot ?? process.cwd(),
      filename,
    );
  if (!allowEarlyReturns) validateNoEarlyReturns(ast);
  if (options?.allowEffectReturnBind === false) {
    walkAst(ast, (node) => {
      if (node.kind === "EffectBlockExpression" && node.hasReturnBind) {
        throw new FunkScriptError(
          `${EFFECT_RETURN_BIND_MESSAGE} ${EFFECT_RETURN_BIND_ACTION}`,
          node.body.at(-1)?.span ?? node.span,
        );
      }
    });
  }
  if (options?.effectOnly) validateEffectOnly(ast, options, filename);
  else if (options?.noTs) validateNoTs(ast);
  if (options?.noGlobalThis) validateNoGlobalThis(ast);
  if (options?.barePipelines) validateBarePipelines(ast);
  if (options?.banShadowing !== false) {
    const shadowing = findShadowing(ast)[0];
    if (shadowing)
      throw new FunkScriptError(
        shadowingMessage(shadowing.name),
        shadowing.span,
      );
  }
  const effectiveMaxDepth =
    options &&
    fileDestructureDepth(
      options,
      options.policyRoot ?? process.cwd(),
      filename,
    );
  if (effectiveMaxDepth !== undefined) {
    validateMaxDestructureDepth(ast, effectiveMaxDepth);
  }
}
