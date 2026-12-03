import { Schema } from "effect"
import {
  Client,
  ContactKind
} from "../../domain/models.ts"

export const CreateClientInputSchema = Schema.Struct({
  name: Schema.String,
  kind: Schema.optional(ContactKind),
  email: Schema.optional(Schema.String),
  phone: Schema.optional(Schema.String),
  notes: Schema.optional(Schema.String),
  referenceCode: Schema.optional(Schema.String)
})

export const ClientIdInputSchema = Schema.Struct({
  clientId: Schema.String
})

export const ClientListOutputSchema = Schema.Array(Client)
