import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { NotFound, StorageError, ValidationFailed } from "../../domain/errors.ts"
import { asContactId, makeId } from "../../domain/ids.ts"
import type { ActorContext, Contact, ContactKind } from "../../domain/models.ts"
import { toStorageError } from "../../domain/storageErrors.ts"

export interface CreateContactInput {
  readonly kind?: ContactKind
  readonly name: string
  readonly email?: string
  readonly phone?: string
  readonly notes?: string
}

interface ContactRow {
  readonly id: string
  readonly kind: ContactKind
  readonly name: string
  readonly email: string | null
  readonly phone: string | null
  readonly notes: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapContact = (row: ContactRow): Contact => ({
  id: asContactId(row.id),
  kind: row.kind,
  name: row.name,
  email: row.email,
  phone: row.phone,
  notes: row.notes,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const normalize = (input: CreateContactInput) => ({
  name: input.name.trim(),
  kind: input.kind ?? "person",
  email: input.email?.trim().toLowerCase() || null,
  phone: input.phone?.trim() || null,
  notes: input.notes?.trim() || null
})

export class ContactService extends Context.Service<
  ContactService,
  {
    readonly createContact: (
      input: CreateContactInput,
      _actor?: ActorContext
    ) => Effect.Effect<Contact, ValidationFailed | StorageError>
    readonly resolveOrCreateContact: (
      input: CreateContactInput,
      _actor?: ActorContext
    ) => Effect.Effect<Contact, ValidationFailed | StorageError>
    readonly getContact: (contactId: string) => Effect.Effect<Contact, NotFound | StorageError>
    readonly getContacts: (contactIds?: ReadonlyArray<string>) => Effect.Effect<ReadonlyArray<Contact>, StorageError>
    readonly count: Effect.Effect<number, StorageError>
  }
>()("mvryks/ContactService") {
  static readonly layer: Layer.Layer<ContactService, never, SqlClient.SqlClient> = Layer.effect(
    ContactService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient

      const createContact = Effect.fn("ContactService.createContact")(function*(input: CreateContactInput) {
        const { name, kind, email, phone, notes } = normalize(input)
        if (!name) {
          return yield* new ValidationFailed({ field: "name", reason: "Contact name is required" })
        }
        const id = makeId("cnt")
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO contacts (id, kind, name, email, phone, notes, created_at, updated_at)
          VALUES (${id}, ${kind}, ${name}, ${email}, ${phone}, ${notes}, ${now}, ${now})
        `.pipe(Effect.mapError(toStorageError("ContactService.createContact")))
        return {
          id: asContactId(id),
          kind,
          name,
          email,
          phone,
          notes,
          createdAt: now,
          updatedAt: now
        }
      })

      const resolveOrCreateContact = Effect.fn("ContactService.resolveOrCreateContact")(function*(
        input: CreateContactInput
      ) {
        const { name, kind, email, phone, notes } = normalize(input)
        if (!name) {
          return yield* new ValidationFailed({ field: "name", reason: "Contact name is required" })
        }
        const existing = yield* sql<ContactRow>`
          SELECT id, kind, name, email, phone, notes, created_at, updated_at
          FROM contacts
          WHERE (${email} IS NOT NULL AND LOWER(email) = ${email})
             OR (${phone} IS NOT NULL AND phone = ${phone})
          ORDER BY created_at ASC LIMIT 1
        `
        const row = existing[0]
        if (row) return mapContact(row)
        return yield* createContact({
          name,
          kind,
          ...(email !== null ? { email } : {}),
          ...(phone !== null ? { phone } : {}),
          ...(notes !== null ? { notes } : {})
        })
      }, Effect.mapError((err) =>
        err instanceof StorageError ? err : toStorageError("ContactService.resolveOrCreateContact")(err)
      ))

      const getContact = Effect.fn("ContactService.getContact")(function*(contactId: string) {
        const rows = yield* sql<ContactRow>`
          SELECT id, kind, name, email, phone, notes, created_at, updated_at
          FROM contacts
          WHERE id = ${contactId}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ContactService.getContact")))
        const row = rows[0]
        if (!row) return yield* new NotFound({ entity: "Contact", id: contactId })
        return mapContact(row)
      })

      const getContacts = Effect.fn("ContactService.getContacts")(function*(contactIds?: ReadonlyArray<string>) {
        const rows = contactIds === undefined
          ? yield* sql<ContactRow>`
              SELECT id, kind, name, email, phone, notes, created_at, updated_at
              FROM contacts
              ORDER BY name ASC
            `
          : yield* sql<ContactRow>`
              SELECT id, kind, name, email, phone, notes, created_at, updated_at
              FROM contacts
              WHERE id IN ${sql.in([...contactIds])}
              ORDER BY name ASC
            `
        return rows.map(mapContact)
      }, Effect.mapError(toStorageError("ContactService.getContacts")))

      const count = sql<{ readonly count: number }>`SELECT COUNT(*) AS count FROM contacts`.pipe(
        Effect.mapError(toStorageError("ContactService.count")),
        Effect.map((rows) => rows[0]?.count ?? 0)
      )

      return ContactService.of({ createContact, resolveOrCreateContact, getContact, getContacts, count })
    })
  )
}