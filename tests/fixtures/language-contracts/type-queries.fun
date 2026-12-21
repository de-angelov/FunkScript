defaults: { port: Number, secure: Boolean } = { port: 8080, secure: false }
schema Config = typeof defaults
schema Port = Config["port"]

export configure = (port: Port): Config => ({ ...defaults, port })
