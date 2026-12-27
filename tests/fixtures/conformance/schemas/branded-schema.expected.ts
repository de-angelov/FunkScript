import { Brand, Schema } from "effect";

export const UserId = Schema.String.pipe(Schema.brand("UserId"));
export type UserId = string & Brand.Brand<"UserId">;
