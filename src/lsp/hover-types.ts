import type {
  BindingDeclaration,
  EffectBindStatement,
  ErrorDeclaration,
  ErrorField,
  ExportDeclaration,
  ImportSpecifier,
  JSXAttribute,
  JSXTagName,
  Parameter,
  RecordFieldSchema,
  SchemaDeclaration,
  ServiceDeclaration,
  ServiceMember,
  TypeParameter,
  VariantDeclaration,
  VariantField,
} from "../ast/types.js";

export interface HoverDocument {
  uri: string;
  text: string;
}

export type JsxAttrHit = { tagName: JSXTagName; attr: JSXAttribute };

export type AstDeclNode =
  | ExportDeclaration
  | SchemaDeclaration
  | ErrorDeclaration
  | ServiceDeclaration
  | BindingDeclaration
  | ImportSpecifier
  | VariantDeclaration
  | ServiceMember
  | RecordFieldSchema
  | VariantField
  | ErrorField
  | Parameter
  | TypeParameter
  | EffectBindStatement;
