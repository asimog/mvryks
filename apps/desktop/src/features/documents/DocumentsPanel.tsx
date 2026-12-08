import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { Section } from "../../shared/Section"
import { Badge } from "../../shared/ui/Badge"
import { Button } from "../../shared/ui/Button"

const STATE_TONE: Record<string, "neutral" | "info" | "warn" | "success" | "danger"> = {
  draft: "neutral",
  review: "warn",
  lawyer_approved: "success",
  approved: "success",
  filed: "info"
}

export function DocumentsPanel() {
  const { documents, editor, session } = useDesktopRuntime()
  const state = useStore(documents.store)
  const sessionState = useStore(session.store)
  const isOwner =
    sessionState.actor === "owner" ||
    sessionState.users.some((user) => user.handle === sessionState.actor && user.role === "owner")
  const scopeLabel =
    sessionState.area === "firm"
      ? "Firm library"
      : sessionState.area === "personal"
        ? "Personal library"
        : "Matter documents"
  const canWrite = sessionState.area === "personal" ? isOwner : sessionState.area === "firm" ? isOwner : true
  const canEditDocument = (artifactRole: string): boolean =>
    canWrite && (artifactRole === "working_draft" || artifactRole === "proposed_change")

  return (
    <div className="space-y-3">
      <Section
        title={scopeLabel}
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                aria-label="New draft title"
                placeholder="New draft title"
                value={state.docTitle}
                onChange={(e) => documents.setDocTitle(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <Button size="xs" variant="primary" onClick={() => void documents.createDraft()}>
                + New draft
              </Button>
              <Button size="xs" onClick={() => void documents.importDocument()}>
                Import file…
              </Button>
            </div>
          ) : undefined
        }
      >
        {state.docs.length === 0 ? (
          <p className="text-xs text-slate-400">No documents registered in this scope yet.</p>
        ) : (
          <ul className="divide-y divide-slate-800/80">
            {state.docs.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-xs font-medium text-slate-100">{doc.title}</span>
                    <Badge tone={doc.artifactRole === "legal_source" ? "info" : (STATE_TONE[doc.status] ?? "neutral")}>
                      {doc.artifactRole === "legal_source" ? "legal_source" : doc.status}
                    </Badge>
                    <Badge tone="neutral">{doc.docType}</Badge>
                  </div>
                  <div className="truncate text-[11px] text-slate-500">{doc.relativePath}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button size="xs" onClick={() => void editor.openDocument(doc.id, true, "view")}>
                    View
                  </Button>
                  {canEditDocument(doc.artifactRole) ? (
                    <Button size="xs" variant="primary" onClick={() => void editor.openDocument(doc.id, false, "edit")}>
                      Edit
                    </Button>
                  ) : null}
                  {canWrite && doc.artifactRole !== "legal_source" ? (
                    <Button size="xs" onClick={() => void documents.forkDocument(doc.id)}>
                      Fork
                    </Button>
                  ) : null}
                  <Button size="xs" onClick={() => void documents.compareDocument(doc.id)}>
                    Diff
                  </Button>
                  <Button size="xs" onClick={() => void documents.showHistory(doc.id)}>
                    History
                  </Button>
                  {canWrite && doc.artifactRole !== "legal_source" ? (
                    <Button size="xs" onClick={() => void documents.exportPdf(doc.id)}>
                      PDF
                    </Button>
                  ) : null}
                  <Button size="xs" onClick={() => void documents.loadAnchors(doc.id)}>
                    Anchors
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {state.history ? (
        <Section
          title={`Versions: ${state.history.document.title}`}
          actions={
            <Button size="xs" onClick={() => documents.clearHistory()}>
              Close
            </Button>
          }
        >
          <ul className="space-y-1">
            {state.history.versions.map((ver) => (
              <li key={ver.id} className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-xs">
                <span className="font-mono text-slate-200">v{ver.versionNo}</span>
                <span className="font-mono text-[11px] text-slate-400">{ver.sha256.slice(0, 12)}</span>
                <span className="text-[11px] text-slate-500">{ver.source}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {state.diff ? (
        <Section
          title={`Diff v${state.diff.leftVersionNo} -> v${state.diff.rightVersionNo} (+${state.diff.added} / -${state.diff.removed})`}
          actions={
            <Button size="xs" onClick={() => documents.clearDiff()}>
              Close
            </Button>
          }
        >
          <div className="max-h-60 overflow-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[11px]">
            {state.diff.hunks.length === 0 ? (
              <span className="text-slate-400">No textual line differences.</span>
            ) : (
              state.diff.hunks.map((hunk, idx) => (
                <div
                  key={`${idx}-${hunk.kind}`}
                  className={
                    hunk.kind === "add"
                      ? "bg-emerald-950/60 px-1 text-emerald-300"
                      : hunk.kind === "remove"
                        ? "bg-rose-950/60 px-1 text-rose-300"
                        : "px-1 text-slate-400"
                  }
                >
                  {hunk.kind === "add" ? "+ " : hunk.kind === "remove" ? "- " : "  "}
                  {hunk.line}
                </div>
              ))
            )}
          </div>
        </Section>
      ) : null}

      {state.selectedAnchorDocId ? (
        <Section
          title="Anchors"
          actions={
            <div className="flex items-center gap-1.5">
              <input
                aria-label="Anchor quote text"
                placeholder="Anchor quote text"
                value={state.anchorQuoteInput}
                onChange={(e) => documents.setAnchorQuoteInput(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <Button
                size="xs"
                variant="primary"
                onClick={() => void documents.createAnchor(state.selectedAnchorDocId!)}
              >
                Add anchor
              </Button>
            </div>
          }
        >
          {state.anchors.length === 0 ? (
            <p className="text-xs text-slate-400">No anchors on this document.</p>
          ) : (
            <ul className="space-y-2">
              {state.anchors.map((anchor) => (
                <li key={anchor.id} className="rounded border border-slate-800 bg-slate-950/70 p-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge
                        tone={
                          anchor.status === "resolved"
                            ? "success"
                            : anchor.status === "detached"
                              ? "danger"
                              : "info"
                        }
                      >
                        {anchor.status}
                      </Badge>
                      <span className="font-medium text-slate-100">“{anchor.quote}”</span>
                    </div>
                    <Button
                      size="xs"
                      onClick={() => void documents.resolveAnchor(anchor.id, anchor.status !== "resolved")}
                    >
                      {anchor.status === "resolved" ? "Reopen" : "Resolve"}
                    </Button>
                  </div>
                  {anchor.body ? <p className="mt-1 text-slate-400">{anchor.body}</p> : null}
                  {anchor.replies && anchor.replies.length > 0 ? (
                    <ul className="mt-1.5 space-y-1 border-l-2 border-slate-700 pl-2">
                      {anchor.replies.map((reply) => (
                        <li key={reply.id} className="text-[11px] text-slate-300">
                          <span className="font-medium text-slate-400">{reply.createdBy}:</span> {reply.body}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      aria-label={`Reply to ${anchor.id}`}
                      placeholder="Reply to anchor"
                      value={state.anchorReplyInputs[anchor.id] ?? ""}
                      onChange={(e) => documents.setAnchorReplyInput(anchor.id, e.target.value)}
                      className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                    <Button size="xs" onClick={() => void documents.replyToAnchor(anchor.id)}>
                      Reply
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}

      {state.merges.length > 0 ? (
        <Section title="Proposed merges">
          <ul className="space-y-1.5">
            {state.merges.map((merge) => (
              <li key={merge.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/60 px-2 py-1.5 text-xs">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={merge.status === "applied" ? "success" : merge.status === "rejected" ? "danger" : "warn"}>
                      {merge.status}
                    </Badge>
                    <span className="font-medium text-slate-200">{merge.summary || merge.id}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {merge.sourceDocumentId} v{merge.sourceVersionNo} {"->"} {merge.targetDocumentId} v{merge.targetBaseVersionNo}
                  </div>
                </div>
                {merge.status === "proposed" ? (
                  <div className="flex items-center gap-1">
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={() => void documents.applyMerge(merge.id, merge.targetBaseSha256)}
                    >
                      Apply
                    </Button>
                    <Button size="xs" variant="danger" onClick={() => void documents.rejectMerge(merge.id)}>
                      Reject
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  )
}
