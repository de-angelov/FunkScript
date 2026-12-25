// FunkScript — Imported TypeScript schema declarations, validation, and error reporting.
// Converts external TypeScript types into Effect Schemas at compile time using 'Name = fromTs(Type)'.

import type { UserProfile } from "./schema-types.js"
import { fromTs } from "funkscript/schema"
import { Console, Option, Schema } from "effect"

// Declare runtime Effect Schema from external TypeScript interface
export User = fromTs(UserProfile)

// Safe decoder returning Option<User> via Schema.decodeUnknownOption
export decodeUserOption = (raw: Unknown) =>
  Schema.decodeUnknownOption(User)(raw)

// Explicit decoder returning Result<User, SchemaError> via Schema.decodeUnknownResult
export decodeUserResult = (raw: Unknown) =>
  Schema.decodeUnknownResult(User)(raw)

export main =
  effect {
    _ <- Console.log("[FunkScript] Validating imported TypeScript schema...")

    // 1. Valid data decoding
    validInput = {
      id: "usr_100"
      name: "Ada Lovelace"
      email: "ada@example.com"
      role: "admin"
      bio: "Mathematician"
      tags: ["math", "computing"]
    }

    // A direct schema call checks the input synchronously
    directUser = User(validInput)
    _ <- Console.log("Direct User call decoded: {directUser.name} ({directUser.role})")

    // Option-based decoder
    userOpt = decodeUserOption(validInput)
    _ <- match
      | Option.isSome(userOpt) => Console.log("Option decoder: user validated successfully")
      | _ => Console.log("Option decoder: unexpected failure")

    // Result-based decoder
    validRes = decodeUserResult(validInput)
    _ <- match
      | validRes._tag #= "Success" => Console.log("Result decoder: user validated successfully")
      | _ => Console.log("Result decoder: unexpected failure")

    // 2. Invalid data decoding with error reporting
    invalidInput = {
      id: "usr_200"
      name: "Unknown Role"
      email: "test@example.com"
      role: "superadmin"
      bio: "Developer"
      tags: []
    }

    invalidOpt = decodeUserOption(invalidInput)
    _ <- match
      | Option.isNone(invalidOpt) => Console.log("Option decoder: correctly rejected invalid role")
      | _ => Console.log("Option decoder: unexpected pass")

    invalidRes = decodeUserResult(invalidInput)
    _ <- match
      | invalidRes._tag #= "Failure" => Console.log("Result decoder: rejected invalid input with error: {invalidRes.failure.message}")
      | _ => Console.log("Result decoder: unexpected pass")

    => 0
  }
