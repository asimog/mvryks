/**
 * Phase 1 safety rule: worker OS isolation is the default for every profile and
 * cannot be disabled by a normal caller. Creator and legal/admin workers carry
 * confidential bytes or a shell; `workspace discipline` alone is not a control.
 *
 * `allowUnsandboxed` exists only for explicit development/test runs and must be
 * wired to an operator-controlled environment flag, never to request input.
 */
export interface OsIsolationDecisionInput {
  readonly requested?: boolean | undefined
  readonly allowUnsandboxed?: boolean | undefined
}

export function resolveEnforceOsIsolation(input: OsIsolationDecisionInput): boolean {
  if (input.allowUnsandboxed === true) return input.requested ?? true
  if (input.requested === false) return true
  return true
}
