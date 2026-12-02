/** Cross-feature surface for the verification feature. */
export { VerificationService } from "./service.ts"
export {
  allowedVerificationTransitions,
  canTransitionVerificationStatus,
  isDecisionTransitionAllowed,
  isTerminalVerificationStatus
} from "./stateMachine.ts"
export type {
  DecideVerificationInput,
  ListVerificationsFilter,
  RequestVerificationInput,
  SubmitVerificationEvidenceInput
} from "./service.ts"
