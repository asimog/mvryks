/** Capability handlers owned by the matters feature. */
import * as Effect from "effect/Effect"
import { defineExecutable, requireActor } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { ValidationFailed } from "../../domain/errors.ts"
import { canonicalJson } from "../../extensions/canonical.ts"
import { sha256Hex } from "../../extensions/artifact.ts"
import { ApprovalService } from "../../services/ApprovalService.ts"
import { AuditService } from "../../services/AuditService.ts"
import { ThreadService } from "../threads/public.ts"
import { DocumentService } from "../documents/public.ts"
import {
  matterArchiveContract,
  matterAssignContract,
  matterAssignmentsContract,
  matterCaseManagerContract,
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
  matterProposeLegalContextContract,
  matterReadDocumentContract,
  matterReadEvidenceContract,
  matterResolveContextContract,
  matterSetLegalContextContract,
  matterSubmitForApprovalContract,
  matterSummarizeContract,
  matterTypeCreateContract,
  matterTypeListContract,
  matterTypeUpdateContract,
  matterUnassignContract,
  practiceAreaCreateContract,
  practiceAreaListContract,
  practiceAreaUpdateContract
} from "./contract.ts"
import { LegalContextResolver } from "../context/public.ts"
import { MatterContextService } from "../dashboard/public.ts"
import { MatterService } from "./service.ts"
import { MatterTypeService } from "./matterTypes.ts"
import { PracticeAreaService } from "./practiceAreas.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(matterOpenContract, ({ input, actor }) =>
    Effect.gen(function*() {
      const matters = yield* MatterService
      const threads = yield* ThreadService
      const opened = yield* matters.openMatter(requireActor(actor, "matter.open"), {
        title: input.title,
        ...(input.clientId !== undefined ? { clientId: input.clientId } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {})
      })
      yield* threads.caseManager(requireActor(actor, "matter.open"), opened.id)
      return opened
    })
  ),
  defineExecutable(matterCaseManagerContract, ({ input, actor }) =>
    ThreadService.use((s) =>
      s.caseManager(requireActor(actor, "matter.caseManager"), input.matterId).pipe(
        Effect.map((binding) => ({
          matterId: binding.matterId,
          threadId: binding.thread.id,
          sessionId: binding.sessionId,
          title: binding.thread.title,
          purpose: binding.thread.purpose,
          active: binding.thread.active
        }))
      )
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
    DocumentService.use((s) =>
      s.listAssignedFiles({ actor: requireActor(actor, "matter.list_assigned_files"), assignment }, input.matterId)
    )
  ),
  defineExecutable(matterReadEvidenceContract, ({ input, actor, assignment }) =>
    DocumentService.use((s) =>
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
    DocumentService.use((s) =>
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
    DocumentService.use((s) =>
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
          ...(assignment !== undefined ? { assignment } : {})
        })
        .pipe(Effect.map((out) => ({ ...out })))
    )
  ),
  defineExecutable(matterCreateDraftContract, ({ input, actor, assignment }) =>
    DocumentService.use((s) =>
      s.createDraft({ actor: requireActor(actor, "matter.create_draft"), assignment }, input)
    )
  ),
  defineExecutable(matterEditOwnDraftContract, ({ input, actor, assignment }) =>
    DocumentService.use((s) =>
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
    DocumentService.use((s) =>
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
    DocumentService.use((s) =>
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
  ),
  defineExecutable(matterProposeLegalContextContract, ({ input, actor, assignment }) =>
    Effect.gen(function*() {
      const proposingActor = requireActor(actor, "matter.proposeLegalContext")
      const matters = yield* MatterService
      const approvals = yield* ApprovalService
      const audit = yield* AuditService
      const hasProposedField =
        input.jurisdictions !== undefined ||
        input.governingLaws !== undefined ||
        input.forums !== undefined ||
        input.matterTypeId !== undefined ||
        input.practiceAreaIds !== undefined
      if (!hasProposedField) {
        return yield* new ValidationFailed({
          field: "proposal",
          reason: "At least one legal-context field must be proposed"
        })
      }
      const current = yield* matters.getLegalContext(proposingActor, input.matterId)
      const proposal = {
        jurisdictions: input.jurisdictions ?? current.jurisdictions,
        governingLaws: input.governingLaws ?? current.governingLaws,
        forums: input.forums ?? current.forums,
        matterTypeId: input.matterTypeId !== undefined ? input.matterTypeId : current.matterTypeId,
        practiceAreaIds: input.practiceAreaIds ?? current.practiceAreaIds
      }
      const contentHash = sha256Hex(canonicalJson({ matterId: current.matterId, proposal }))
      const rationale = input.rationale ?? null
      const approval = yield* approvals.requestApproval(proposingActor, {
        assignmentId: assignment?.assignmentId ?? null,
        workerId: assignment?.workerId ?? null,
        matterId: current.matterId,
        resource: "MatterLegalContext",
        operation: "matter.setLegalContext",
        targetDocId: null,
        targetVersion: null,
        contentHash,
        policyVersion: assignment?.policyVersion ?? "v1",
        correlationId: assignment?.correlationId ?? null,
        capability: "matter.proposeLegalContext",
        payloadJson: JSON.stringify({ proposal, rationale })
      })
      yield* audit.append({
        actorUserId: proposingActor.userId,
        performerKind: proposingActor.performerKind,
        matterId: current.matterId,
        action: "matter.legal_context_proposed",
        subjectKind: "MatterLegalContext",
        subjectId: current.matterId,
        correlationId: assignment?.correlationId ?? null,
        assignmentId: assignment?.assignmentId ?? null,
        workerId: assignment?.workerId ?? null,
        detail: { approvalId: approval.id, proposal, rationale, contentHash }
      })
      return { approval, proposal, contentHash }
    })
  ),
  defineExecutable(matterTypeListContract, () => MatterTypeService.use((s) => s.list)),
  defineExecutable(matterTypeCreateContract, ({ input, actor }) =>
    MatterTypeService.use((s) =>
      s
        .create(requireActor(actor, "matterType.create"), {
          slug: input.slug,
          name: input.name,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {})
        })
        .pipe(Effect.map((record) => ({ ...record })))
    )),
  defineExecutable(matterTypeUpdateContract, ({ input, actor }) =>
    MatterTypeService.use((s) =>
      s
        .update(requireActor(actor, "matterType.update"), {
          matterTypeId: input.matterTypeId,
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          ...(input.active !== undefined ? { active: input.active } : {})
        })
        .pipe(Effect.map((record) => ({ ...record })))
    )),
  defineExecutable(practiceAreaListContract, () => PracticeAreaService.use((s) => s.list)),
  defineExecutable(practiceAreaCreateContract, ({ input, actor }) =>
    PracticeAreaService.use((s) =>
      s
        .create(requireActor(actor, "practiceArea.create"), {
          slug: input.slug,
          name: input.name,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {})
        })
        .pipe(Effect.map((record) => ({ ...record })))
    )),
  defineExecutable(practiceAreaUpdateContract, ({ input, actor }) =>
    PracticeAreaService.use((s) =>
      s
        .update(requireActor(actor, "practiceArea.update"), {
          practiceAreaId: input.practiceAreaId,
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          ...(input.active !== undefined ? { active: input.active } : {})
        })
        .pipe(Effect.map((record) => ({ ...record })))
    ))
]
