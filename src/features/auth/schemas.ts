import { Schema } from "effect"

export const AuthTokenCreateInputSchema = Schema.Struct({
  userHandle: Schema.optional(Schema.String),
  ttlHours: Schema.optional(Schema.Finite),
  name: Schema.optional(Schema.String)
})

export const AuthTokenRevokeInputSchema = Schema.Struct({
  tokenId: Schema.String
})

export const AuthTokenListInputSchema = Schema.Struct({
  userHandle: Schema.optional(Schema.String)
})
