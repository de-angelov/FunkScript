export isDigits = (text: String): Boolean =>
  text |> test(/^[0-9]+$/)
