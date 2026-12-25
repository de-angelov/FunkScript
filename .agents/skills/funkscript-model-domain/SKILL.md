---
name: funkscript-model-domain
description: Design or review FunkScript schemas, Effect codecs, partial updates, and UI states. Use when a feature crosses a boundary, loses ID types, duplicates records, or allows impossible combinations.
---

# Model one operation from input to outcome

Start with a concrete mistake a caller could make. Could an article ID be used to delete a comment? Could an omitted bio clear the old one? Could an old request replace the new page? Choose the smallest model that rules out the mistake.

## Follow the values

- Trace one read and one write through the decoder, service, storage, response, model, message and command. Look for an existing schema before adding a type. Include collection elements and map keys in this review.
- When distinct IDs share a representation, validate it and give each resource a separate brand. Look for primitive IDs even if no widening warning fires. Use `Option<UserId>` for an optional viewer. Check existence, parent membership and authorization independently.
- Share a codec when the encoded shape and domain meaning agree. A database row containing a password hash still needs a public projection. Preserve that allowlist even when structural typing accepts the entire row.

```funkscript
import { Schema } from "effect"

export schema PositiveId = Int |> Schema.check(Schema.isGreaterThan(0))

export schema CommentId = PositiveId |> Schema.brand("CommentId")

export schema Bio = String |> Schema.OptionFromNullOr

export schema Author = {
  username: String
  bio: Bio
}

export schema Comment = {
  id: CommentId
  author: Author
  body: String
}
```

Here the required JSON key `bio` contains text or null. Use the same schema to decode and encode. Check that null round-trips through `None` and empty text through `Some("")`. In a FunkScript record, plain `Option<String>` also accepts an absent key and encodes absence by omitting it. Choose the policy the API requires.

## Derive record schemas

In a `schema` pipeline, use Effect's `mapFields` with bare `pick`, `omit` and
`map(optionalKey)`. Pass field names as an array. Keep public fields explicit
and reuse field validators. Reapply any checks on the whole record.

```funkscript
export schema Account = {
  id: String
  name: String |> check(isMinLength(1))
  bio: String
  internalNote: String
}

export schema PublicProfile = Account |> mapFields(pick(["id", "name", "bio"]))

export schema EditableProfile = PublicProfile |> mapFields(omit(["id"]))

export schema ProfilePatch = EditableProfile |> mapFields(map(optionalKey))
```

Use `pick` for an independent edit allowlist. Check a missing key, a valid update and an invalid value with the derived decoder.

## Preserve choices and transitions

- For edits, preserve omission, explicit null and a supplied value with `field?: JSNullish<String>` when the contract distinguishes them. Translate these into keep, clear and replace at the boundary. Reject clearing a required field. Normalize before checking nonblank input.
- Replace a policy argument such as `loadArticle(slug, true)` with named cases or separate operations when the modes require different data. Keep independent facts such as `favorited` as booleans.
- Put data on the state that owns it. A loaded feed owns its page and server total. A failed request owns its error. Separate independently retryable requests. A missing response, malformed response and valid empty page must remain distinguishable.
- For overlapping work, use a request ID and invalidate prior work on session change. Test A → B → A with the first A finishing last, for both success and failure.

Verify one prohibited call with a temporary type-check fixture and one bad wire value with a runtime test. Confirm that rejected operations make no writes and that serialized responses expose only public fields.
