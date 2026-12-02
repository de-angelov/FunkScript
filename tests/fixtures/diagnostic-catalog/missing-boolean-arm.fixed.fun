export describe = (valid: Boolean) =>
  match valid
    | true => "valid"
    | false => "invalid"
