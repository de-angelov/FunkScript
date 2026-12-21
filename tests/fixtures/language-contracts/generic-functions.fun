prepend = <A>(items: Array<A>, first: A): Array<A> => [first, ...items]

export sumWithStart = (start: Number = 10, ...items: Array<Number>) =>
  prepend(items, start) |> reduce(0, (total, item) => total + item)
