export setCity = (city: String) =>
  user = { name: "Ada", address: { city: "Sofia" } }
  { address } = user
  updated = { ...user, address.city: city }
  => { before: address.city, after: updated.address.city }
