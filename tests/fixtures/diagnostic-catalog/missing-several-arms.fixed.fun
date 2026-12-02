export schema DeliveryTier =
  | Standard
  | Express
  | Overnight

export handle = (tier: DeliveryTier) =>
  match tier
    | Standard => "standard"
    | Express => "express"
    | Overnight => "overnight"
