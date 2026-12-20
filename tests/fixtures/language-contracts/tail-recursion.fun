export tailrec sumTo = (n: Number, total: Number): Number =>
  match
    | n <= 0 => total
    | _ => sumTo(n - 1, total + n)
