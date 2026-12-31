import * as ts from "typescript71/ast";
import { API } from "typescript71/sync";
import type { AsDeclaration } from "../../ast/types.js";
import { FunkScriptError } from "../../errors.js";
import type { KernelAnalysis } from "../../assemblyscript/types.js";
import {
  describeAsType,
  parseArrayElementType,
  parseTupleElementTypeList,
  tupleClassName,
  TYPED_ARRAY_TYPES,
} from "../../assemblyscript/types.js";
import { transformKernelSource } from "./transform.js";
let kernelParser: API | undefined;
function parseKernel(code: string) {
  kernelParser ??= new API();
  return kernelParser.createSourceFile("kernel.ts", code);
}

function usesHeapOrSimd(source: ts.SourceFile): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (ts.isNewExpression(node)) {
      found = true;
      return;
    }
    if (
      ts.isIdentifier(node) &&
      (node.text === "v128" ||
        node.text === "Array" ||
        TYPED_ARRAY_TYPES.has(node.text))
    ) {
      found = true;
      return;
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

/** Only plain metadata survives disposal of the native syntax tree. */
export function analyzeKernel(decl: AsDeclaration) {
  const retained = parseKernel(decl.code);
  const source = retained.sourceFile;
  try {
    const signatures: {
      name: string;
      params: { type: string; name: string }[];
      result: string;
    }[] = [];
    const classes = new Map<
      string,
      { name: string; fields: { name: string; type: string }[] }
    >();

    for (const statement of source.statements) {
      if (ts.isClassDeclaration(statement) && statement.name) {
        const fields: { name: string; type: string }[] = [];
        for (const member of statement.members) {
          if (ts.isPropertyDeclaration(member) && member.name) {
            const fieldName = member.name.getText(source);
            const fieldType = member.type?.getText(source) ?? "";
            fields.push({ name: fieldName, type: fieldType });
          }
        }
        classes.set(statement.name.text, { name: statement.name.text, fields });
      }
    }

    const isValidFieldType = (t: string): boolean => {
      const desc = describeAsType(t, classes);
      switch (desc.kind) {
        case "bool":
        case "string":
        case "typedArray":
        case "struct":
        case "scalar":
          return true;
        case "array": {
          const elemDesc = describeAsType(desc.elemType, classes);
          return (
            elemDesc.kind === "scalar" ||
            elemDesc.kind === "bool" ||
            elemDesc.kind === "string" ||
            elemDesc.kind === "struct" ||
            (elemDesc.kind === "tuple" &&
              elemDesc.elemTypes.every(isValidFieldType))
          );
        }
        case "tuple":
          return (
            desc.elemTypes.length > 0 && desc.elemTypes.every(isValidFieldType)
          );
        default:
          return false;
      }
    };

    const isValidReturnType = (r: string) =>
      r === "void" || isValidFieldType(r);

    for (const statement of source.statements) {
      if (
        ts.isImportDeclaration(statement) ||
        ts.isExportDeclaration(statement)
      ) {
        throw new FunkScriptError(
          "AssemblyScript blocks cannot import or re-export modules",
          decl.span,
        );
      }
      if (ts.isClassDeclaration(statement)) {
        const cls = classes.get(statement.name?.text ?? "");
        if (cls) {
          for (const f of cls.fields) {
            if (!isValidFieldType(f.type)) {
              throw new FunkScriptError(
                `AssemblyScript struct '${cls.name}' has unsupported field type '${f.type}'`,
                decl.span,
              );
            }
          }
        }
        continue;
      }
      if (
        !(
          statement as ts.Statement & Partial<ts.ModifiersBase>
        ).modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      )
        continue;
      if (
        !ts.isFunctionDeclaration(statement) ||
        !statement.name ||
        statement.typeParameters?.length ||
        !statement.body
      ) {
        throw new FunkScriptError(
          "AssemblyScript blocks may only export numeric functions or struct classes",
          decl.span,
        );
      }
      const result = statement.type?.getText(source) ?? "";
      const params = statement.parameters.map((p) => ({
        name: p.name.getText(source),
        type: p.type?.getText(source) ?? "",
      }));
      if (
        !isValidReturnType(result) ||
        params.some((p) => !isValidFieldType(p.type)) ||
        statement.parameters.some(
          (p) => p.dotDotDotToken || p.questionToken || p.initializer,
        )
      ) {
        throw new FunkScriptError(
          "AssemblyScript exports require explicit i32, u32, f32, or f64, or TypedArray parameter and return types",
          decl.span,
        );
      }
      signatures.push({ name: statement.name.text, params, result });
    }
    if (!signatures.length)
      throw new FunkScriptError(
        "AssemblyScript block must export at least one numeric function",
        decl.span,
      );
    const { transformed, allTuples } = transformKernelSource(decl.code, source);
    const registerTuple = (t: string) => {
      const tupleElems = parseTupleElementTypeList(t);
      if (tupleElems) {
        const name = tupleClassName(tupleElems);
        if (!allTuples.has(name)) {
          allTuples.set(name, tupleElems);
          for (const te of tupleElems) registerTuple(te);
        }
      }
    };
    for (const cls of classes.values()) {
      for (const f of cls.fields) registerTuple(f.type);
    }
    for (const sig of signatures) {
      registerTuple(sig.result);
      for (const p of sig.params) registerTuple(p.type);
    }

    const arrayElemTypes = new Set<string>();
    const registerArray = (t: string) => {
      const elem = parseArrayElementType(t);
      if (elem) arrayElemTypes.add(elem);
      const tupleElems = parseTupleElementTypeList(t);
      if (tupleElems) {
        for (const te of tupleElems) registerArray(te);
      }
    };
    for (const cls of classes.values()) {
      for (const f of cls.fields) registerArray(f.type);
    }
    for (const sig of signatures) {
      registerArray(sig.result);
      for (const p of sig.params) registerArray(p.type);
    }
    for (const [, elemTypes] of allTuples) {
      for (const t of elemTypes) registerArray(t);
    }

    return {
      transformed,
      classes,
      signatures,
      allTuples,
      arrayElemTypes,
      kernelUsesHeapOrSimd: usesHeapOrSimd(source),
    };
  } finally {
    retained.dispose();
  }
}
export type { KernelAnalysis };
