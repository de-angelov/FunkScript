// Minimal deterministic pipeline FunkScript benchmark input
import { Array } from "effect"

export double = (n: Number) => n * 2

export increment = (n: Number) => n + 1

export transform =
  [1, 2, 3, 4, 5]
  |> map(double)
  |> map(increment)
  |> filter((n: Number) => n > 2)
