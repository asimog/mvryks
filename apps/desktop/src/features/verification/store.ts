import { createStore, type Store } from "@mvryks/client-framework"
import type { VerificationDetailItem, VerificationItem } from "../../../shared/ipc"
import type { DesktopCommands } from "../../client/desktopCommands"
import type { SessionModel } from "../../client/session"

export interface VerificationState {
  readonly items: ReadonlyArray<VerificationItem>
  readonly selected: VerificationDetailItem | null
  readonly titleInput: string
  readonly claimInput: string
  readonly evidenceShaInput: string
  readonly rationaleInput: string
}

export interface VerificationModel {
  readonly store: Store<VerificationState>
  readonly setTitleInput: (value: string) => void
  readonly setClaimInput: (value: string) => void
  readonly setEvidenceShaInput: (value: string) => void
  readonly setRationaleInput: (value: string) => void
  readonly refresh: (actor: string, matterId: string) => Promise<void>
  readonly selectVerification: (verificationId: string) => Promise<void>
  readonly requestVerification: () => Promise<void>
  readonly submitEvidence: (verificationId: string, documentId?: string) => Promise<void>
  readonly decideVerification: (
    verificationId: string,
    decision: "verified" | "rejected" | "needs_more_evidence"
  ) => Promise<void>
}

export function createVerificationModel(commands: DesktopCommands, session: SessionModel): VerificationModel {
  const store = createStore<VerificationState>({
    items: [],
    selected: null,
    titleInput: "",
    claimInput: "",
    evidenceShaInput: "",
    rationaleInput: ""
  })

  const refresh = async (actor: string, matterId: string) => {
    try {
      const items = await commands.call<ReadonlyArray<VerificationItem>>("verification.list", { actor, matterId })
      store.setState((prev) => ({ ...prev, items }))
    } catch (err) {
      session.setError(err)
    }
  }

  const selectVerification = async (verificationId: string) => {
    const actor = session.store.getSnapshot().actor
    try {
      const detail = await commands.call<VerificationDetailItem>("verification.get", { actor, verificationId })
      store.setState((prev) => ({ ...prev, selected: detail }))
    } catch (err) {
      session.setError(err)
    }
  }

  const requestVerification = async () => {
    const appState = session.store.getSnapshot()
    if (!appState.activeMatterId) return
    const { titleInput, claimInput } = store.getSnapshot()
    const title = titleInput.trim() || "Verification check"
    try {
      const created = await commands.call<VerificationItem>("verification.request", {
        actor: appState.actor,
        matterId: appState.activeMatterId,
        subjectKind: "Matter",
        subjectId: appState.activeMatterId,
        title,
        ...(claimInput.trim() ? { claim: claimInput.trim() } : {})
      })
      store.setState((prev) => ({ ...prev, titleInput: "", claimInput: "" }))
      await refresh(appState.actor, appState.activeMatterId)
      await selectVerification(created.id)
    } catch (err) {
      session.setError(err)
    }
  }

  const submitEvidence = async (verificationId: string, documentId?: string) => {
    const appState = session.store.getSnapshot()
    if (!appState.activeMatterId) return
    const sha = store.getSnapshot().evidenceShaInput.trim()
    if (!sha) return
    try {
      const detail = await commands.call<VerificationDetailItem>("verification.submitEvidence", {
        actor: appState.actor,
        verificationId,
        sourceKind: documentId ? "document" : "citation",
        ...(documentId ? { documentId } : {}),
        sha256: sha,
        provenance: { source: "desktop" }
      })
      store.setState((prev) => ({ ...prev, selected: detail, evidenceShaInput: "" }))
      await refresh(appState.actor, appState.activeMatterId)
    } catch (err) {
      session.setError(err)
    }
  }

  const decideVerification = async (
    verificationId: string,
    decision: "verified" | "rejected" | "needs_more_evidence"
  ) => {
    const appState = session.store.getSnapshot()
    if (!appState.activeMatterId) return
    const rationale = store.getSnapshot().rationaleInput.trim()
    try {
      const detail = await commands.call<VerificationDetailItem>("verification.decide", {
        actor: appState.actor,
        verificationId,
        decision,
        ...(rationale ? { rationale } : {})
      })
      store.setState((prev) => ({ ...prev, selected: detail, rationaleInput: "" }))
      await refresh(appState.actor, appState.activeMatterId)
    } catch (err) {
      session.setError(err)
    }
  }

  return {
    store,
    setTitleInput: (titleInput) => store.setState((prev) => ({ ...prev, titleInput })),
    setClaimInput: (claimInput) => store.setState((prev) => ({ ...prev, claimInput })),
    setEvidenceShaInput: (evidenceShaInput) => store.setState((prev) => ({ ...prev, evidenceShaInput })),
    setRationaleInput: (rationaleInput) => store.setState((prev) => ({ ...prev, rationaleInput })),
    refresh,
    selectVerification,
    requestVerification,
    submitEvidence,
    decideVerification
  }
}
