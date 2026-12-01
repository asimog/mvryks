/** Capability handlers owned by the matters feature. */
import * as Effect from "effect/Effect"
import { defineExecutable, requireActor } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { FileBrokerService } from "../documents/public.ts"
import {
  matterArchiveContract,
  matterAssignContract,
  matterAssignmentsContract,
  matterCloseContract,
  matterContextContract,
  matterCreateDraftContract,
  matterEditOwnDraftContract,
  matterExtractTextContract,
  matterFolderContract,
  matterGetContract,
  matterLegalContextGetContract,
  matterListAssignedFilesContract,
  matterListContract,
  matterOpenContract,
  matterProposeDocumentChangeContract,
  matterReadDocumentContract,
  matterReadEvidenceContract,
  matterResolveContextContract,
  matterSetLegalContextContract,
  matterSubmitForApprovalContract,
  matterSummarizeContract,
  matterUnassignContract
} from "./contract.ts"
import { LegalContextResolver } from "./LegalContextResolver.ts"
import { MatterContextService } from "./MatterContextService.ts"
import { MatterService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(matterOpenContract, ({ input, actor }) =>
    MatterService.use((s) =>
      s.openMatter(requireActor(actor, "matter.open"), {
        title: input.title,
        ...(input.clientId !== undefined ? { clientId: input.clientId } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {})
      })
    )
  ),
  defineExecutable(matterGetContract, ({ input, actor }) =>
    MatterService.use((s) => s.getMatter(requireActor(actor, "matter.get"), input.matterId))
  ),
  defineExecutable(matterListContract, ({ actor }) =>
    MatterService.use((s) => s.listMatters(requireActor(actor, "matter.list")))
  ),
  defineExecutable(matterContextContract, ({ input, actor }) =>
    MatterContextService.use((s) => s.getMatterContext(requireActor(actor, "matter.context"), input.matterId))
  ),
  defineExecutable(matterSummarizeContract, ({ input, actor }) =>
    MatterContextService.use((s) => s.summarizeMatter(requireActor(actor, "matter.summarize"), input.matterId))
  ),
  defineExecutable(matterAssignContract, ({ input, actor }) =>
    MatterService.use((s) => s.assignStaff(requireActor(actor, "matter.assign"), input.matterId, input.user))
  ),
  defineExecutable(matterUnassignContract, ({ input, actor }) =>
    MatterService.use((s) => s.unassignStaff(requireActor(actor, "matter.unassign"), input.matterId, input.user)).pipe(
      Effect.as({ unassigned: true, matterId: input.matterId, user: input.user })
    )
  ),
  defineExecutable(matterAssignmentsContract, ({ input, actor }) =>
    MatterService.use((s) => s.listAssignments(requireActor(actor, "matter.assignments"), input.matterId))
  ),
  defineExecutable(matterCloseContract, ({ input, actor }) =>
    MatterService.use((s) => s.closeMatter(requireActor(actor, "matter.close"), input.matterId, input.disposition))
  ),
  defineExecutable(matterArchiveContract, ({ input, actor }) =>
    MatterService.use((s) => s.archiveMatter(requireActor(actor, "matter.archive"), input.matterId))
  ),
  defineExecutable(matterFolderContract, ({ input, actor }) =>
    MatterService.use((s) => s.resolveMatterFolder(requireActor(actor, "matter.folder"), input.matterId))
  ),
  defineExecutable(matterListAssignedFilesContract, ({ input, actor, assignment }) =>
    FileBrokerService.use((s) =>
      s.listAssignedFiles({ actor: requireActor(actor, "matter.list_assigned_files"), assignment }, input.matterId)
    )
  ),
  defineExecutable(matterReadEvidenceContract, ({ input, actor, assignment }) =>
    FileBrokerService.use((s) =>
      s.readEvidence(
        { actor: requireActor(actor, "matter.read_evidence"), assignment },
        {
          matterId: input.matterId,
          ...(input.documentId !== undefined ? { documentId: input.documentId } : {}),
          ...(input.relativePath !== undefined ? { relativePath: input.relativePath } : {})
        }
      )
    )
  ),
  defineExecutable(matterReadDocumentContract, ({ input, actor, assignment }) =>
    FileBrokerService.use((s) =>
      s.readDocument(
        { actor: requireActor(actor, "matter.read_document"), assignment },
        {
          matterId: input.matterId,
          ...(input.documentId !== undefined ? { documentId: input.documentId } : {}),
          ...(input.relativePath !== undefined ? { relativePath: input.relativePath } : {})
        }
      )
    )
  ),
  defineExecutable(matterExtractTextContract, ({ input, actor, assignment }) =>
    FileBrokerService.use((s) =>
      s.extractText(
        { actor: requireActor(actor, "matter.extract_text"), assignment },
        { matterId: input.matterId, documentId: input.documentId }
      )
    )
  ),
  defineExecutable(matterResolveContextContract, ({ input, actor, assignment }) =>
    LegalContextResolver.use((r) =>
      r
        .resolveContext({
          actorHandle: requireActor(actor, "matter.resolveContext").handle,
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(assignment !== undefined ? { assignment } : {}),
          ...(input.legalRecords !== undefined ? { legalRecords: input.legalRecords } : {}),
          ...(input.matterConfig !== undefined ? { matterConfig: input.matterConfig } : {}),
          ...(input.firmPolicies !== undefined ? { firmPolicies: input.firmPolicies } : {}),
          ...(input.lawyerProfile !== undefined ? { lawyerProfile: input.lawyerProfile } : {}),
          ...(input.extensionDefaults !== undefined ? { extensionDefaults: input.extensionDefaults } : {}),
          ...(input.agentSuggestions !== undefined ? { agentSuggestions: input.agentSuggestions } : {})
        })
        .pipe(Effect.map((out) => ({ ...out })))
    )
  ),
  defineExecutable(matterCreateDraftContract, ({ input, actor, assignment }) =>
    FileBrokerService.use((s) =>
      s.createDraft({ actor: requireActor(actor, "matter.create_draft"), assignment }, input)
    )
  ),
  defineExecutable(matterEditOwnDraftContract, ({ input, actor, assignment }) =>
    FileBrokerService.use((s) =>
      s.editOwnDraft(
        { actor: requireActor(actor, "matter.edit_own_draft"), assignment },
        {
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          content: input.content,
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        }
      )
    )
  ),
  defineExecutable(matterProposeDocumentChangeContract, ({ input, actor, assignment }) =>
    FileBrokerService.use((s) =>
      s.proposeDocumentChange(
        { actor: requireActor(actor, "matter.propose_document_change"), assignment },
        {
          targetDocumentId: input.targetDocumentId,
          proposedContent: input.proposedContent,
          summary: input.summary,
          ...(input.relativePath !== undefined ? { relativePath: input.relativePath } : {})
        }
      )
    )
  ),
  defineExecutable(matterSubmitForApprovalContract, ({ input, actor, assignment }) =>
    FileBrokerService.use((s) =>
      s.submitForApproval(
        { actor: requireActor(actor, "matter.submit_for_approval"), assignment },
        {
          documentId: input.documentId,
          operation: input.operation,
          ...(input.proposedContent !== undefined ? { proposedContent: input.proposedContent } : {}),
          ...(input.targetDocId !== undefined ? { targetDocId: input.targetDocId } : {}),
          ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {})
        }
      )
    )
  ),
  defineExecutable(matterLegalContextGetContract, ({ input, actor }) =>
    MatterService.use((s) =>
      s
        .getLegalContext(requireActor(actor, "matter.legalContext.get"), input.matterId)
        .pipe(Effect.map((context) => ({ ...context })))
    )
  ),
  defineExecutable(matterSetLegalContextContract, ({ input, actor }) =>
    MatterService.use((s) =>
      s
        .setLegalContext(requireActor(actor, "matter.setLegalContext"), {
          matterId: input.matterId,
          ...(input.jurisdictions !== undefined ? { jurisdictions: input.jurisdictions } : {}),
          ...(input.governingLaws !== undefined ? { governingLaws: input.governingLaws } : {}),
          ...(input.forums !== undefined ? { forums: input.forums } : {}),
          ...(input.matterTypeId !== undefined ? { matterTypeId: input.matterTypeId } : {}),
          ...(input.practiceAreaIds !== undefined ? { practiceAreaIds: input.practiceAreaIds } : {})
        })
        .pipe(Effect.map((context) => ({ ...context })))
    )
  )
]
