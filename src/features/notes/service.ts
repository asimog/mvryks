import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { asMatterId, asNoteId, asUserId, makeId } from "../../domain/ids.ts"
import type { ActorContext, Note } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"

export interface AddNoteInput {
  readonly matterId: string
  readonly title: string
  readonly body: string
}

interface NoteRow {
  readonly id: string
  readonly matter_id: string
  readonly title: string
  readonly body: string
  readonly author_id: string
  readonly created_at: string
  readonly updated_at: string
}

const mapNote = (row: NoteRow): Note => ({
  id: asNoteId(row.id),
  matterId: asMatterId(row.matter_id),
  title: row.title,
  body: row.body,
  authorId: asUserId(row.author_id),
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class NoteService extends Context.Service<
  NoteService,
  {
    readonly addNote: (
      actor: ActorContext,
      input: AddNoteInput
    ) => Effect.Effect<Note, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly listNotes: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<ReadonlyArray<Note>, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/NoteService") {
  static readonly layer: Layer.Layer<NoteService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    NoteService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const addNote = Effect.fn("NoteService.addNote")(function*(
        actor: ActorContext,
        input: AddNoteInput
      ) {
        const matter = yield* requireMatterAccess(sql, actor, input.matterId, "note.add")
        const title = input.title.trim()
        if (!title) {
          return yield* new ValidationFailed({ field: "title", reason: "Note title is required" })
        }

        const id = makeId("not")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO notes (id, matter_id, title, body, author_id, created_at, updated_at)
                VALUES (${id}, ${matter.id}, ${title}, ${input.body}, ${actor.userId}, ${now}, ${now})
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "note.added",
                subjectKind: "Note",
                subjectId: id,
                detail: { title }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("NoteService.addNote")(err)
            )
          )

        return {
          id: asNoteId(id),
          matterId: matter.id,
          title,
          body: input.body,
          authorId: actor.userId,
          createdAt: now,
          updatedAt: now
        }
      })

      const listNotes = Effect.fn("NoteService.listNotes")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "note.list")
        const rows = yield* sql<NoteRow>`
          SELECT id, matter_id, title, body, author_id, created_at, updated_at
          FROM notes
          WHERE matter_id = ${matter.id}
          ORDER BY updated_at DESC
        `.pipe(Effect.mapError(toStorageError("NoteService.listNotes")))
        return rows.map(mapNote)
      })

      return NoteService.of({ addNote, listNotes })
    })
  )
}
