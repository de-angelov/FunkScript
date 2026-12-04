export const TS_RESET_DECLARATION =
  '/// <reference types="@total-typescript/ts-reset" />\n' +
  "interface JSON { parse(text: string, reviver?: (this: any, key: string, value: any) => any): unknown; }\n" +
  "interface Body { json(): Promise<unknown>; }\n";

export const JSX_INTRINSICS_DECLARATION =
  "declare namespace JSX { interface IntrinsicElements { [element: string]: any } }";

export const TYPE_FEST_DECLARATION =
  "type Simplify<T> = { [KeyType in keyof T]: T[KeyType] } & {};\n" +
  "type Prettify<T> = Simplify<T>;\n" +
  "type Except<ObjectType, KeysType extends keyof ObjectType, Options = {}> = Simplify<{\n" +
  "  [KeyType in keyof ObjectType as KeyType extends KeysType ? never : KeyType]: ObjectType[KeyType];\n" +
  "}>;\n" +
  "type SetOptional<BaseType, Keys extends keyof BaseType = keyof BaseType> = Simplify<\n" +
  "  Except<BaseType, Keys> & Partial<Pick<BaseType, Keys>>\n" +
  ">;\n" +
  "declare const _tag: unique symbol;\n" +
  "type TagContainer<Token> = { readonly [_tag]: Token };\n" +
  "type Tag<Token extends PropertyKey, TagMetadata> = TagContainer<{ [K in Token]: TagMetadata }>;\n" +
  "type Tagged<Type, TagName extends PropertyKey, TagMetadata = never> = Type & Tag<TagName, TagMetadata>;\n" +
  "type UnwrapTagged<T> = T extends Tagged<infer Underlying, any, any> ? Underlying : T;\n";
