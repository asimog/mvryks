import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import { NotFound, StorageError, ValidationFailed } from "../domain/errors.ts"
import { asClientId, asContactId, makeId } from "../domain/ids.ts"
import type { ActorContext, Client, ContactKind } from "../domain/models.ts"
import { AuditService } from "./AuditService.ts"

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
  readonly name: string
  readonly kind: ContactKind
  readonly email: string | null
  readonly phone: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapClient = (row: ClientRow): Client => ({
  id: asClientId(row.id),
  contactId: asContactId(row.contact_id),
  referenceCode: row.reference_code,
  name: row.name,
  kind: row.kind,
  email: row.email,
  phone: row.phone,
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
  }
>()("mvryks/ClientService") {
  static readonly layer: Layer.Layer<ClientService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    ClientService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const createClient = Effect.fn("ClientService.createClient")(function*(
        actor: ActorContext,
        input: CreateClientInput
      ) {
        const name = input.name.trim()
        if (!name) {
          return yield* new ValidationFailed({ field: "name", reason: "Client name is required" })
        }
        const kind: ContactKind = input.kind ?? "person"
        const email = input.email?.trim() || null
        const phone = input.phone?.trim() || null
        const notes = input.notes?.trim() || null
        const referenceCode = input.referenceCode?.trim() || null

        const contactId = makeId("cnt")
        const clientId = makeId("cli")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO contacts (id, kind, name, email, phone, notes, created_at, updated_at)
                VALUES (${contactId}, ${kind}, ${name}, ${email}, ${phone}, ${notes}, ${now}, ${now})
              `
              yield* sql`
                INSERT INTO clients (id, contact_id, reference_code, created_at, updated_at)
                VALUES (${clientId}, ${contactId}, ${referenceCode}, ${now}, ${now})
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                action: "client.created",
                subjectKind: "Client",
                subjectId: clientId,
                detail: { name, kind, referenceCode }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("ClientService.createClient")(err)
            )
          )

        return {
          id: asClientId(clientId),
          contactId: asContactId(contactId),
          referenceCode,
          name,
          kind,
          email,
          phone,
          createdAt: now,
          updatedAt: now
        }
      })

      const getClient = Effect.fn("ClientService.getClient")(function*(
        _actor: ActorContext,
        clientId: string
      ) {
        const rows = yield* sql<ClientRow>`
          SELECT cl.id, cl.contact_id, cl.reference_code, co.name, co.kind, co.email, co.phone, cl.created_at, cl.updated_at
          FROM clients cl
          JOIN contacts co ON co.id = cl.contact_id
          WHERE cl.id = ${clientId}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ClientService.getClient")))

        const row = rows[0]
        if (!row) {
          return yield* new NotFound({ entity: "Client", id: clientId })
        }
        return mapClient(row)
      })

      const listClients = Effect.fn("ClientService.listClients")(function*(_actor: ActorContext) {
        const rows = yield* sql<ClientRow>`
          SELECT cl.id, cl.contact_id, cl.reference_code, co.name, co.kind, co.email, co.phone, cl.created_at, cl.updated_at
          FROM clients cl
          JOIN contacts co ON co.id = cl.contact_id
          ORDER BY co.name ASC
        `.pipe(Effect.mapError(toStorageError("ClientService.listClients")))
        return rows.map(mapClient)
      })

      return ClientService.of({ createClient, getClient, listClients })
    })
  )
}
