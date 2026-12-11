import { Effect, Option } from "effect"
export error Boom = { message: String }
export failWithBoom = () => Effect.fail(Boom({ message: "failure" }))
export operation = (): Effect<Option<Option<String>>, Never, Never> => failWithBoom()
