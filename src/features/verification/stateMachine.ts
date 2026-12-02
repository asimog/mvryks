import type { VerificationDecision, VerificationStatus } from "../../domain/models.ts"

const ALLOWED_TRANSITIONS: Readonly<Record<VerificationStatus, ReadonlyArray<VerificationStatus>>> = {
  unverified: ["in_review"],
  in_review: ["verified", "rejected", "needs_more_evidence"],
  needs_more_evidence: ["in_review"],
  verified: [],
  rejected: []
}

export const isTerminalVerificationStatus = (status: VerificationStatus): boolean =>
  status === "verified" || status === "rejected"

export const allowedVerificationTransitions = (from: VerificationStatus): ReadonlyArray<VerificationStatus> =>
  ALLOWED_TRANSITIONS[from]

export const canTransitionVerificationStatus = (from: VerificationStatus, to: VerificationStatus): boolean =>
  ALLOWED_TRANSITIONS[from].includes(to)

export const isDecisionTransitionAllowed = (from: VerificationStatus, decision: VerificationDecision): boolean =>
  canTransitionVerificationStatus(from, decision)
