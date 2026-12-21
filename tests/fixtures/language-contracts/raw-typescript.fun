export inspect = () =>
  text = `new Date(0).toISOString()`
  value = ts { new Date(0).toISOString() }
  => { text, value }
