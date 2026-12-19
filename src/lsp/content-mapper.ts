import { diffWordsWithSpace } from "diff";
import * as Effect from "effect/Effect";
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
} from "vscode-languageserver/node";
import { compileString } from "../compiler.js";

type VerbatimSpan = [
  virtualStart: number,
  virtualLength: number,
  originalStart: number,
  originalLength: number,
  kind: 0,
  features: number,
];
interface TransformResult {
  text: string;
  extension: string;
  mappings: VerbatimSpan[];
  diagnostics?: {
    messageText: string;
    start: number;
    length: number;
    code: number;
  }[];
}

// Diff matches support inspection only. The compiler can move or synthesize code,
// so the FunkScript language server remains responsible for source edits.
const inspectionFeatures = (1 << 0) | (1 << 1) | (1 << 3) | (1 << 4) | (1 << 5);

function mapUnchangedText(source: string, generated: string): VerbatimSpan[] {
  const changes = diffWordsWithSpace(source, generated, { timeout: 50 }) ?? [];
  const spans: VerbatimSpan[] = [];
  let original = 0;
  let virtual = 0;
  for (const { value, added, removed } of changes) {
    const length = value.length;
    if (!added && !removed && /\S/u.test(value)) {
      spans.push([virtual, length, original, length, 0, inspectionFeatures]);
    }
    if (!added) original += length;
    if (!removed) virtual += length;
  }
  return spans;
}

const connection = createMessageConnection(
  new StreamMessageReader(process.stdin),
  new StreamMessageWriter(process.stdout),
);

connection.onRequest("initialize", () => ({
  protocolVersion: 1,
  positionEncoding: "utf-16",
  diagnosticSource: "funkscript",
}));
connection.onRequest("openProject", () => ({}));
connection.onRequest("closeProject", () => null);
connection.onRequest(
  "transform",
  async ({
    fileName,
    content,
  }: {
    fileName: string;
    content: string;
  }): Promise<TransformResult> => {
    const extension = fileName.endsWith(".funx") ? ".tsx" : ".ts";
    const result = await Effect.runPromise(
      Effect.result(
        compileString(content, fileName, {
          maxMatchDepth: 0,
          sourcemap: false,
          preserveFunImports: true,
        }),
      ),
    );
    if (result._tag === "Failure") {
      const error = result.failure;
      const start = error.span?.start.offset ?? 0;
      return {
        text: "",
        extension,
        mappings: [],
        diagnostics: [
          {
            messageText: error.rawMessage,
            start,
            length: (error.span?.end.offset ?? start) - start,
            code: 1,
          },
        ],
      };
    }
    return {
      text: result.success.typescript,
      extension,
      mappings: mapUnchangedText(content, result.success.typescript),
    };
  },
);
connection.listen();
