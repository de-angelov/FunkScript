import { Data, Schema } from "effect";

export type Shape = Data.TaggedEnum<{
  Circle: { readonly radius: number };
  Rect: { readonly width: number; readonly height: number }
}>;
const $Shape = Data.taggedEnum<Shape>();
export const Circle = (radius: number): Shape & { readonly _tag: "Circle" } => $Shape.Circle({ radius });
export const Rect = (width: number, height: number): Shape & { readonly _tag: "Rect" } => $Shape.Rect({ width, height });
export const Shape = Schema.TaggedUnion({
  Circle: { radius: Schema.Number },
  Rect: { width: Schema.Number, height: Schema.Number }
});
export const ShapeFromUnknown = (input: unknown): Shape => Schema.decodeUnknownSync(Shape)(input);
