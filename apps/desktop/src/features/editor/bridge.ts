import { useEffect } from "react"
import { asRecord } from "../../shared/forms"
import type { EditorModel } from "./store"

/**
 * Allowlisted effect #2: bridges window `postMessage` events from the sandboxed
 * Euro-Office iframe host (`mvryks-eo/dirty`, `mvryks-eo/save-request`) into EditorModel.
 */
export function EditorBridgeListener(props: {
  readonly editor: EditorModel
  readonly activeToken: string | null
}) {
  const { editor, activeToken } = props

  useEffect(() => {
    if (!activeToken) return
    const onMessage = (event: MessageEvent) => {
      const data = asRecord(event.data)
      if (data.doc !== activeToken) return
      if (data.type === "mvryks-eo/dirty") {
        editor.setDirty(Boolean(data.modified))
      }
      if (data.type === "mvryks-eo/save-request") {
        const buffer = data.bytes
        if (buffer instanceof ArrayBuffer) {
          const requestId = typeof data.requestId === "string" ? data.requestId : undefined
          const source = event.source
          void editor.saveBytes(activeToken, buffer).then((outcome) => {
            if (requestId && source && typeof (source as Window).postMessage === "function") {
              ;(source as Window).postMessage(
                {
                  type: "mvryks-eo/save-result",
                  doc: activeToken,
                  requestId,
                  ok: outcome.ok,
                  ...(outcome.ok ? { result: outcome.result } : { error: outcome.error })
                },
                "*"
              )
            }
          })
        }
      }
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [editor, activeToken])

  return null
}

export function postEditorSaveCommand(iframe: HTMLIFrameElement | null, token: string): void {
  iframe?.contentWindow?.postMessage(
    {
      type: "mvryks-eo/command",
      doc: token,
      requestId: `cmd-${Date.now()}`,
      command: "save"
    },
    "*"
  )
}
