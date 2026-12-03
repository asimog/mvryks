import { Schema } from "effect"
import {
  Client,
  Document,
  DocumentVersion,
  Matter,
  MatterAssignment
} from "../../domain/models.ts"

export const MatterTypeIdInputSchema = Schema.Struct({
  matterTypeId: Schema.String
})

export const MatterLegalContextOutputSchema = Schema.Struct({
  matterId: Schema.String,
  matterTypeId: Schema.NullOr(Schema.String),
  practiceAreaIds: Schema.Array(Schema.String),
  jurisdictions: Schema.Array(Schema.String),
  governingLaws: Schema.Array(Schema.String),
  forums: Schema.Array(Schema.String)
})

export const OpenMatterInputSchema = Schema.Struct({
  title: Schema.String,
  clientId: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String),
  matterTypeId: Schema.optional(Schema.String),
  practiceAreaIds: Schema.optional(Schema.Array(Schema.String)),
  legalContext: Schema.optional(
    Schema.Struct({
      jurisdictions: Schema.optional(Schema.Array(Schema.String)),
      governingLaws: Schema.optional(Schema.Array(Schema.String)),
      forums: Schema.optional(Schema.Array(Schema.String))
    })
  )
})

export const MatterAssignInputSchema = Schema.Struct({
  matterId: Schema.String,
  user: Schema.String
})

export const MatterCloseInputSchema = Schema.Struct({
  matterId: Schema.String,
  disposition: Schema.optional(Schema.String)
})

export const MatterListOutputSchema = Schema.Array(Matter)

export const MatterAssignmentListOutputSchema = Schema.Array(MatterAssignment)

export const MatterUnassignOutputSchema = Schema.Struct({
  unassigned: Schema.Boolean,
  matterId: Schema.String,
  user: Schema.String
})

export const MatterContextOutputSchema = Schema.Struct({
  matter: Matter,
  folderPath: Schema.String,
  client: Schema.NullOr(Client),
  assignments: Schema.Array(MatterAssignment)
})

export const MatterSummaryOutputSchema = Schema.Struct({
  matterId: Schema.String,
  slug: Schema.String,
  title: Schema.String,
  status: Schema.String,
  clientName: Schema.NullOr(Schema.String),
  assignedCount: Schema.Finite,
  briefText: Schema.String
})

export const MatterBrokerReadInputSchema = Schema.Struct({
  matterId: Schema.String,
  documentId: Schema.optional(Schema.String),
  relativePath: Schema.optional(Schema.String)
})

export const MatterBrokerExtractTextInputSchema = Schema.Struct({
  matterId: Schema.String,
  documentId: Schema.String
})

export const MatterBrokerCreateDraftInputSchema = Schema.Struct({
  matterId: Schema.String,
  relativePath: Schema.String,
  title: Schema.String,
  content: Schema.String
})

export const MatterBrokerEditDraftInputSchema = Schema.Struct({
  documentId: Schema.String,
  expectedSha256: Schema.String,
  content: Schema.String,
  approvalId: Schema.optional(Schema.String)
})

export const MatterBrokerProposeChangeInputSchema = Schema.Struct({
  targetDocumentId: Schema.String,
  proposedContent: Schema.String,
  summary: Schema.String,
  relativePath: Schema.optional(Schema.String)
})

export const MatterBrokerSubmitApprovalInputSchema = Schema.Struct({
  documentId: Schema.String,
  operation: Schema.String,
  proposedContent: Schema.optional(Schema.String),
  targetDocId: Schema.optional(Schema.String),
  expiresAt: Schema.optional(Schema.String)
})

export const BrokerAssignedFileEntrySchema = Schema.Struct({
  documentId: Schema.String,
  relativePath: Schema.String,
  title: Schema.String,
  docType: Schema.String,
  status: Schema.String,
  lifecycleState: Schema.String,
  ownerAssignmentId: Schema.NullOr(Schema.String)
})

export const BrokerReadFileOutputSchema = Schema.Struct({
  document: Document,
  version: DocumentVersion,
  content: Schema.String,
  sha256: Schema.String
})

export const BrokerExtractTextOutputSchema = Schema.Struct({
  documentId: Schema.String,
  sha256: Schema.String,
  extractedText: Schema.String,
  format: Schema.optional(Schema.String),
  pages: Schema.optional(
    Schema.Array(
      Schema.Struct({
        pageNumber: Schema.Finite,
        text: Schema.String,
        startOffset: Schema.Finite,
        endOffset: Schema.Finite
      })
    )
  )
})

export const MatterResolveContextInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.NullOr(Schema.String))
})

export const MatterTypeCreateInputSchema = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite)
})

export const MatterTypeUpdateInputSchema = Schema.Struct({
  matterTypeId: Schema.String,
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite),
  active: Schema.optional(Schema.Boolean)
})

export const PracticeAreaCreateInputSchema = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite)
})

export const PracticeAreaUpdateInputSchema = Schema.Struct({
  practiceAreaId: Schema.String,
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite),
  active: Schema.optional(Schema.Boolean)
})

export const MatterLegalContextSetInputSchema = Schema.Struct({
  matterId: Schema.String,
  jurisdictions: Schema.optional(Schema.Array(Schema.String)),
  governingLaws: Schema.optional(Schema.Array(Schema.String)),
  forums: Schema.optional(Schema.Array(Schema.String)),
  matterTypeId: Schema.optional(Schema.NullOr(Schema.String)),
  practiceAreaIds: Schema.optional(Schema.Array(Schema.String))
})
