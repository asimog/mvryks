import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { makeId } from "../../domain/ids.ts"
import type { ActorContext, Contact, ContactKind } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"
import { ContactService } from "../contacts/public.ts"
import { MatterService } from "../matters/public.ts"

export interface PartyRecord {
  readonly id: string
  readonly contactId: string
  readonly name: string
  readonly kind: ContactKind
  readonly role: string
  readonly matterId: string | null
  readonly notes: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CreatePartyInput {
  readonly name: string
  readonly kind?: ContactKind
  readonly role: string
  readonly matterId?: string
  readonly email?: string
  readonly phone?: string
  readonly notes?: string
}

interface PartyRow {
  readonly id: string
  readonly contact_id: string
  readonly role: string
  readonly matter_id: string | null
  readonly notes: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapParty = (row: PartyRow, contact: Contact): PartyRecord => ({
  id: row.id,
  contactId: row.contact_id,
  name: contact.name,
  kind: contact.kind,
  role: row.role,
  matterId: row.matter_id,
  notes: row.notes,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class PartyService extends Context.Service<
  PartyService,
  {
    readonly create: (
      actor: ActorContext,
      input: CreatePartyInput
    ) => Effect.Effect<PartyRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly list: (
      actor: ActorContext,
      input?: { readonly matterId?: string }
    ) => Effect.Effect<ReadonlyArray<PartyRecord>, NotFound | Unauthorized | StorageError>
    readonly get: (actor: ActorContext, partyId: string) => Effect.Effect<PartyRecord, NotFound | Unauthorized | StorageError>
    readonly linkToMatter: (
      actor: ActorContext,
      input: { readonly partyId: string; readonly matterId: string; readonly role?: string }
    ) => Effect.Effect<PartyRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly count: (actor: ActorContext) => Effect.Effect<number, StorageError>
  }
>()("mvryks/PartyService") {
  static readonly layer: Layer.Layer<
    PartyService,
    never,
    SqlClient.SqlClient | AuditService | ContactService | MatterService
  > = Layer.effect(
    PartyService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService
      const contacts = yield* ContactService
      const matters = yield* MatterService

      const loadParty = (partyId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<PartyRow>`
            SELECT id, contact_id, role, matter_id, notes, created_at, updated_at
            FROM parties
            WHERE id = ${partyId}
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("PartyService.loadParty")))
          const row = rows[0]
          if (!row) return yield* new NotFound({ entity: "Party", id: partyId })
          const contact = yield* contacts.getContact(row.contact_id)
          return mapParty(row, contact)
        })

      const create = Effect.fn("PartyService.create")(function*(actor: ActorContext, input: CreatePartyInput) {
        const role = input.role.trim()
        if (!role) {
          return yield* new ValidationFailed({ field: "role", reason: "Party role is required" })
        }
        const matterId = input.matterId?.trim() || null
        if (matterId) {
          yield* requireMatterAccess(sql, actor, matterId, "party.create")
        }
        const name = input.name.trim()
        if (!name) return yield* new ValidationFailed({ field: "name", reason: "Party name is required" })
        const id = makeId("pty")
        const now = new Date().toISOString()
        const notes = input.notes?.trim() || null

        const contact = yield* sql
          .withTransaction(
            Effect.gen(function*() {
              const resolved = yield* contacts.resolveOrCreateContact(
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
                INSERT INTO parties (id, contact_id, matter_id, role, notes, created_at, updated_at)
                VALUES (${id}, ${resolved.id}, ${matterId}, ${role}, ${notes}, ${now}, ${now})
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId,
                action: "party.created",
                subjectKind: "Party",
                subjectId: id,
                detail: { contactId: resolved.id, role }
              })
              return resolved
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("PartyService.create.tx")(err)
            )
          )
        return mapParty(
          { id, contact_id: contact.id, role, matter_id: matterId, notes, created_at: now, updated_at: now },
          contact
        )
      })

      const list = Effect.fn("PartyService.list")(function*(actor: ActorContext, input?: { readonly matterId?: string }) {
        const matterId = input?.matterId?.trim() || null
        if (matterId) {
          yield* requireMatterAccess(sql, actor, matterId, "party.list")
        }
        const assigned = actor.role === "owner" ? null : new Set(yield* matters.listAssignedMatterIds(actor))
        const rows = yield* sql<PartyRow>`
          SELECT id, contact_id, role, matter_id, notes, created_at, updated_at
          FROM parties
          WHERE (${matterId} IS NULL OR matter_id = ${matterId})
        `.pipe(Effect.mapError(toStorageError("PartyService.list")))
        const visible =
          assigned === null
            ? rows
            : rows.filter((row) => row.matter_id === null || assigned.has(row.matter_id))
        const contactsById = new Map<string, Contact>(
          (yield* contacts.getContacts(visible.map((row) => row.contact_id))).map((contact) => [contact.id, contact])
        )
        return visible
          .flatMap((row) => {
            const contact = contactsById.get(row.contact_id)
            return contact === undefined ? [] : [mapParty(row, contact)]
          })
          .sort((left, right) => left.name.localeCompare(right.name))
      })

      const get = Effect.fn("PartyService.get")(function*(actor: ActorContext, partyId: string) {
        const party = yield* loadParty(partyId)
        if (party.matterId) {
          yield* requireMatterAccess(sql, actor, party.matterId, "party.get")
        }
        return party
      })

      const linkToMatter = Effect.fn("PartyService.linkToMatter")(function*(actor: ActorContext, input: {
        readonly partyId: string
        readonly matterId: string
        readonly role?: string
      }) {
        const matter = yield* requireMatterAccess(sql, actor, input.matterId, "party.linkToMatter")
        const party = yield* loadParty(input.partyId)
        const role = input.role?.trim() || party.role
        const now = new Date().toISOString()
        yield* sql`
          UPDATE parties SET matter_id = ${matter.id}, role = ${role}, updated_at = ${now}
          WHERE id = ${party.id}
        `.pipe(Effect.mapError(toStorageError("PartyService.linkToMatter")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: matter.id,
          action: "party.linked_to_matter",
          subjectKind: "Party",
          subjectId: party.id,
          detail: { role }
        })
        return { ...party, matterId: matter.id, role, updatedAt: now }
      })

      const count = Effect.fn("PartyService.count")(function*(actor: ActorContext) {
        if (actor.role === "owner") {
          const rows = yield* sql<{ readonly count: number }>`SELECT COUNT(*) AS count FROM parties`.pipe(
            Effect.mapError(toStorageError("PartyService.count"))
          )
          return rows[0]?.count ?? 0
        }
        const assigned = new Set(yield* matters.listAssignedMatterIds(actor))
        const rows = yield* sql<{ readonly matter_id: string | null }>`SELECT matter_id FROM parties`.pipe(
          Effect.mapError(toStorageError("PartyService.count"))
        )
        return rows.filter((row) => row.matter_id === null || assigned.has(row.matter_id)).length
      })

      return PartyService.of({ create, list, get, linkToMatter, count })
    })
  )
}