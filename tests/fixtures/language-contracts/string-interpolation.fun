export render = (name: String, count: Number, ready: Boolean) =>
  placeholder = "\{name\}"
  => "{placeholder}: \{{name}\}, next: {count + 1}, ready: {ready}"
