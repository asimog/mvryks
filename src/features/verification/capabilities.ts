/** Capability handlers owned by the verification feature. */
import { defineExecutable, requireActor } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import {
  verificationDecideContract,
  verificationGetContract,
  verificationListContract,
  verificationRequestContract,
  verificationSubmitEvidenceContract
} from "./contract.ts"
import { VerificationService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(verificationRequestContract, ({ input, actor, assignment }) =>
    VerificationService.use((s) =>
      s.request(requireActor(actor, "verification.request"), {
        matterId: input.matterId,
        subjectKind: input.subjectKind,
        subjectId: input.subjectId,
        title: input.title,
        ...(input.claim !== undefined ? { claim: input.claim } : {}),
        ...(input.targetSha256 !== undefined ? { targetSha256: input.targetSha256 } : {}),
        ...(input.targetVersionNo !== undefined ? { targetVersionNo: input.targetVersionNo } : {}),
        ...(assignment !== undefined ? { assignment } : {})
      })
    )
  ),
  defineExecutable(verificationSubmitEvidenceContract, ({ input, actor, assignment }) =>
    VerificationService.use((s) =>
      s.submitEvidence(requireActor(actor, "verification.submitEvidence"), {
        verificationId: input.verificationId,
        sourceKind: input.sourceKind,
        sha256: input.sha256,
        ...(input.documentId !== undefined ? { documentId: input.documentId } : {}),
        ...(input.versionNo !== undefined ? { versionNo: input.versionNo } : {}),
        ...(input.anchorId !== undefined ? { anchorId: input.anchorId } : {}),
        ...(input.excerpt !== undefined ? { excerpt: input.excerpt } : {}),
        ...(input.provenance !== undefined ? { provenance: input.provenance } : {}),
        ...(assignment !== undefined ? { assignment } : {})
      })
    )
  ),
  defineExecutable(verificationDecideContract, ({ input, actor }) =>
    VerificationService.use((s) =>
      s.decide(requireActor(actor, "verification.decide"), {
        verificationId: input.verificationId,
        decision: input.decision,
        ...(input.rationale !== undefined ? { rationale: input.rationale } : {})
      })
    )
  ),
  defineExecutable(verificationListContract, ({ input, actor }) =>
    VerificationService.use((s) =>
      s.list(requireActor(actor, "verification.list"), {
        ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
        ...(input.status !== undefined ? { status: input.status } : {})
      })
    )
  ),
  defineExecutable(verificationGetContract, ({ input, actor }) =>
    VerificationService.use((s) => s.get(requireActor(actor, "verification.get"), input.verificationId))
  )
]
