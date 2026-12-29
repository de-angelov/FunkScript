/** Named imports whose results provide an Effect schema and a decoded type. */
export function isSchemaAdapter(source: string, name: string): boolean {
  switch (source) {
    case "funkscript/schema":
      return name === "fromZod" || name === "fromValibot";
    case "funkscript/zod":
      return name === "fromZod";
    case "funkscript/valibot":
      return name === "fromValibot" || name === "fromValibotSchema";
    default:
      return false;
  }
}
