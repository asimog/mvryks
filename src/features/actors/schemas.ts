import { Schema } from "effect"
import {
  User
} from "../../domain/models.ts"

export const CreateStaffInputSchema = Schema.Struct({
  handle: Schema.String,
  displayName: Schema.String,
  email: Schema.optional(Schema.String)
})

export const SetUserActiveInputSchema = Schema.Struct({
  userIdOrHandle: Schema.String,
  active: Schema.Boolean
})

export const UserListOutputSchema = Schema.Array(User)
