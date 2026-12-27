schema Settings = {
  label: String |> optionalKey
  retries: Number = 3
}

export readSettings = (raw: Unknown) => decodeSync(Settings, raw)
