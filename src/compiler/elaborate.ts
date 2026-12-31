import type { Program } from "../ast/types.js";
import { Emitter, type EmitterOptions } from "../emitter/emitter.js";
import { bindProgram } from "../semantic/binder.js";
import {
  freezeProgramFacts,
  type ImmutableProgramFacts,
} from "../semantic/checked-program.js";
import { ProgramFacts } from "../semantic/program-facts.js";
import { resolveSchemaUnions } from "../semantic/runtime-unions.js";

/** Elaborate semantic facts and binding table before creating an Emitter. */
function elaborateEmitterInput(
  program: Program,
  contextProgram?: Program,
  options: EmitterOptions = {},
): {
  program: Program;
  contextProgram: Program | undefined;
  options: EmitterOptions;
} {
  let resolvedProgram = program;
  if (!contextProgram && !options.facts && !options.importedSchemaKinds) {
    resolvedProgram = resolveSchemaUnions(program).program;
  }
  const bindingSource = contextProgram ?? resolvedProgram;
  const bindingTable = options.bindingTable ?? bindProgram(bindingSource);
  const facts: ImmutableProgramFacts =
    options.facts ??
    freezeProgramFacts(new ProgramFacts(bindingSource.body, options));
  return {
    program: resolvedProgram,
    contextProgram,
    options: {
      ...options,
      bindingTable,
      facts,
    },
  };
}

/** Create an Emitter after running semantic elaboration when no CheckedProgram is present. */
export function createElaboratedEmitter(
  program: Program,
  contextProgram?: Program,
  options: EmitterOptions = {},
): Emitter {
  const elaborated = elaborateEmitterInput(program, contextProgram, options);
  return new Emitter(
    elaborated.program,
    elaborated.contextProgram,
    elaborated.options,
  );
}
