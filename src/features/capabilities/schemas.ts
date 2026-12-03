import { Schema } from "effect"

export const CapabilitiesListInputSchema = Schema.Struct({
  category: Schema.optional(Schema.String)
})

export const CapabilitiesSearchInputSchema = Schema.Struct({
  query: Schema.String
})

export const CapabilitiesDescribeInputSchema = Schema.Struct({
  name: Schema.String
})
