export firstOr = (values: Array<String>, fallback: String) =>
  match values[0]
    | Some(value) => value
    | None => fallback
