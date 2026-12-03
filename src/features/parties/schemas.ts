import { Schema } from "effect"
import {
  ContactKind
} from "../../domain/models.ts"

export const PartyCreateInputSchema = Schema.Struct({
  name: Schema.String,
  kind: Schema.optional(ContactKind),
  role: Schema.String,
  matterId: Schema.optional(Schema.String),
  email: Schema.optional(Schema.String),
  phone: Schema.optional(Schema.String),
  notes: Schema.optional(Schema.String)
})

export const PartyListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String)
})

export const PartyLinkInputSchema = Schema.Struct({
  partyId: Schema.String,
  matterId: Schema.String,
  role: Schema.optional(Schema.String)
})
