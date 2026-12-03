import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, ValidationFailed } from "../../domain/errors.ts"
import { asClientId, asContactId, makeId } from "../../domain/ids.ts"
import type { ActorContext, Client, Contact, ContactKind } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { ContactService } from "../contacts/public.ts"

export interface CreateClientInput {
  readonly kind?: ContactKind
  readonly name: string
  readonly email?: string
  readonly phone?: string
  readonly notes?: string
  readonly referenceCode?: string
}

interface ClientRow {
  readonly id: string
  readonly contact_id: string
  readonly reference_code: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapClient = (row: ClientRow, contact: Contact): Client => ({
  id: asClientId(row.id),
  contactId: asContactId(row.contact_id),
  referenceCode: row.reference_code,
  name: contact.name,
  kind: contact.kind,
  email: contact.email,
  phone: contact.phone,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class ClientService extends Context.Service<
  ClientService,
  {
    readonly createClient: (
      actor: ActorContext,
      input: CreateClientInput
    ) => Effect.Effect<Client, ValidationFailed | StorageError>
    readonly getClient: (
      actor: ActorContext,
      clientId: string
    ) => Effect.Effect<Client, NotFound | StorageError>
    readonly listClients: (actor: ActorContext) => Effect.Effect<ReadonlyArray<Client>, StorageError>
    readonly clientExists: (actor: ActorContext, clientId: string) => Effect.Effect<boolean, StorageError>
    readonly count: Effect.Effect<number, StorageError>
  }
>()("mvryks/ClientService") {
  static readonly layer: Layer.Layer<ClientService, never, SqlClient.SqlClient | AuditService | ContactService> =
    Layer.effect(
      ClientService,
      Effect.gen(function*() {
        const sql = yield* SqlClient.SqlClient
        const audit = yield* AuditService
        const contacts = yield* ContactService

        const createClient = Effect.fn("ClientService.createClient")(function*(
          actor: ActorContext,
          input: CreateClientInput
        ) {
          const name = input.name.trim()
          if (!name) {
            return yield* new ValidationFailed({ field: "name", reason: "Client name is required" })
          }
          const referenceCode = input.referenceCode?.trim() || null
          const clientId = makeId("cli")
          const now = new Date().toISOString()

          const contact = yield* sql
            .withTransaction(
              Effect.gen(function*() {
                const created = yield* contacts.createContact(
                  {
                    name,
                    ...(input.kind !== undefined ? { kind: input.kind } : {}),
                    ...(input.email !== undefined ? { email: input.email } : {}),
                    ...(input.phone !== undefined ? { phone: input.phone } : {}),
                    ...(input.notes !== undefined ? { notes: input.notes } : {})
                  },
                  actor
                )
                yield* sql`
                  INSERT INTO clients (id, contact_id, reference_code, created_at, updated_at)
                  VALUES (${clientId}, ${created.id}, ${referenceCode}, ${now}, ${now})
                `
                yield* audit.append({
                  actorUserId: actor.userId,
                  performerKind: actor.performerKind,
                  action: "client.created",
                  subjectKind: "Client",
                  subjectId: clientId,
                  detail: { name, kind: created.kind, referenceCode }
                })
                return created
              })
            )
            .pipe(
              Effect.mapError((err) =>
                err instanceof StorageError ? err : toStorageError("ClientService.createClient")(err)
              )
            )

          return mapClient(
            {
              id: clientId,
              contact_id: contact.id,
              reference_code: referenceCode,
              created_at: now,
              updated_at: now
            },
            contact
          )
        })

        const getClient = Effect.fn("ClientService.getClient")(function*(
          _actor: ActorContext,
          clientId: string
        ) {
          const rows = yield* sql<ClientRow>`
            SELECT id, contact_id, reference_code, created_at, updated_at
            FROM clients
            WHERE id = ${clientId}
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("ClientService.getClient")))
          const row = rows[0]
          if (!row) {
            return yield* new NotFound({ entity: "Client", id: clientId })
          }
          const contact = yield* contacts.getContact(row.contact_id)
          return mapClient(row, contact)
        })

        const listClients = Effect.fn("ClientService.listClients")(function*(_actor: ActorContext) {
          const rows = yield* sql<ClientRow>`
            SELECT id, contact_id, reference_code, created_at, updated_at
            FROM clients
          `.pipe(Effect.mapError(toStorageError("ClientService.listClients")))
          const contactsById = new Map<string, Contact>(
            (yield* contacts.getContacts(rows.map((row) => row.contact_id))).map((contact) => [contact.id, contact])
          )
          return rows
            .flatMap((row) => {
              const contact = contactsById.get(row.contact_id)
              return contact === undefined ? [] : [mapClient(row, contact)]
            })
            .sort((left, right) => left.name.localeCompare(right.name))
        })

        const clientExists = Effect.fn("ClientService.clientExists")(function*(_actor: ActorContext, clientId: string) {
          const rows = yield* sql<{ readonly id: string }>`
            SELECT id FROM clients WHERE id = ${clientId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("ClientService.clientExists")))
          return rows.length > 0
        })

        const count = sql<{ readonly count: number }>`SELECT COUNT(*) AS count FROM clients`.pipe(
          Effect.mapError(toStorageError("ClientService.count")),
          Effect.map((rows) => rows[0]?.count ?? 0)
        )

        return ClientService.of({ createClient, getClient, listClients, clientExists, count })
      })
    )
}