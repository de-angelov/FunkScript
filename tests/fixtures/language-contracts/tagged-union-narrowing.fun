schema Response =
  | TextValue(value: String)
  | NumberValue(value: Number)

export present = (asText: Boolean) =>
  response = match asText
    | true => TextValue("ready")
    | false => NumberValue(42)

  => match response
    | TextValue(text) => "Text: {text}"
    | NumberValue(number) => "Number: {number}"
