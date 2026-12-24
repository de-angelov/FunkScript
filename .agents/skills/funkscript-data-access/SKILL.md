---
name: funkscript-data-access
description: Review FunkScript services, SQL queries and Effect workflows for N+1 reads, unsafe concurrency, transaction boundaries and failure handling. Use when changing data loading or persistence.
---

# Review a data operation

Trace a request down to the actual SQL or client calls. Mark which reads require earlier results, which depend on authorization and which must see the same snapshot. Include calls hidden inside helpers passed to collection operations.

## Batch before parallelizing

For an article feed, one list query followed by one tag query per article costs 1 + N reads. Test with zero, one and several articles and count the calls.

1. Fetch the authorized page with its stable ordering and pagination intact.
2. Collect distinct article IDs. Skip the related query when the page is empty.
3. Fetch tags for those IDs in a parameterized query, chunking only when needed. Apply the same tenant and visibility constraints.
4. Group by branded article ID and rebuild the page in its original order. Preserve tag order, articles with no tags and the server total. A failed query must remain distinguishable from a successful query with no tags.

A join can multiply rows before pagination. Page the parent records first. Bounded concurrency limits in-flight calls but still issues N queries.

## Run independent reads together

After validation and authorization, use bounded parallelism when the operations can run together and share a failure policy.

```funkscript
import { Effect } from "effect"

export readPage = (readTitles: Effect<Array<String>>, readTags: Effect<Array<String>>) =>
  effect {
    { titles, tags } <- par (2) {
      titles <- readTitles
      tags <- readTags
    }
    => { titles, tags }
  }
```

Keep dependent work sequential. Preserve a required transaction snapshot and respect single-connection drivers. If optional tags may fail independently, recover only from the allowed failure in the tag branch and test that policy. Keep cancellation and resource scopes intact.

## Protect writes

Validate and authorize before writing. Use one transaction for changes that must commit together. When ownership can change between read and write, enforce the condition in the write or use the database's appropriate isolation mechanism. Retry only transient failures when repetition is safe.

Verify that a rejected request performs no writes, a failed second write rolls back the first, and a larger page does not trigger a query per item. Report measured call counts separately from estimates.
