export interface FormatSettings {
  indentSize?: number;
  lineWidth?: number;
  pipelineStyle?: "bare" | "qualified";
}

export const FORMAT_DEFAULTS = {
  indentSize: 2,
  lineWidth: 100,
  pipelineStyle: "bare",
} as const satisfies Required<FormatSettings>;
