export error Boom = { message: String }
export failWithBoom = () => Effect.fail(Boom({ message: "failure" }))

export operation = (): Effect<Number, Boom, Never> => failWithBoom()
