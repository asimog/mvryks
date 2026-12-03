import { Schema } from "effect"

export const ServiceStartInputSchema = Schema.Struct({
  port: Schema.optional(Schema.Finite),
  foreground: Schema.optional(Schema.Boolean)
})
