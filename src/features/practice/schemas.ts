import { Schema } from "effect"

export const ProviderListInputSchema = Schema.Struct({
  contract: Schema.optional(Schema.NullOr(Schema.String))
})

export const ProviderRouteInputSchema = Schema.Struct({
  contract: Schema.String,
  providerId: Schema.String
})

export const PracticePlanInputSchema = Schema.Struct({
  description: Schema.String
})

export const PracticeInstallInputSchema = Schema.Struct({
  planJson: Schema.String,
  approvalId: Schema.String
})
