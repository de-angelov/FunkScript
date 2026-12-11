export error Boom = { message: String }

export failWithBoom = () => Effect.fail(Boom({ message: "failure" }))

export operation = (): Effect<Number, Never, Never> => failWithBoom()
