// The compiler turns each recursive call into another loop iteration.
import { Console } from "effect"

export tailrec fibLoop = (n: Number, a: Number, b: Number): Number =>
  match
    | n <= 0 => a
    | _ => fibLoop(n - 1, b, a + b)

export fib = (n: Number) => fibLoop(n, 0, 1)

export tailrec count = (remaining: Number, total: Number): Number =>
  match
    | remaining <= 0 => total
    | _ => count(remaining - 1, total + 1)

export main =
  effect {
    _ <- Console.log(fib(10))
    _ <- Console.log(count(1000000, 0))
    => 0
  }
