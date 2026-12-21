collect = <A>(segments: Array<String>, value: A) =>
  text = segments |> join("|")
  => { text, value }

export label = (id: Number) => collect<Number>`id=${id}!`
