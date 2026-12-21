schema Settings = {
  label?: String
  retries: Number = 3
}

export readSettings = (raw: Unknown) => SettingsFromUnknown(raw)
