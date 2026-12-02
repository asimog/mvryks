import { useStore } from "@mvryks/client-framework"
import { useRef } from "react"
import { useDesktopRuntime } from "../../client/context"
import { btn } from "../../shared/Section"
import { EditorBridgeListener, postEditorSaveCommand } from "./bridge"

export function EditorPane() {
  const { editor } = useDesktopRuntime()
  const { session, dirty, saving } = useStore(editor.store)
  const frameRef = useRef<HTMLIFrameElement | null>(null)

  return (
    <>
      <EditorBridgeListener editor={editor} activeToken={session?.token ?? null} />
      {session && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
          <div style={{ fontSize: 11, color: "#8b949e" }}>
            {session.document.title} · v{session.latestVersion.versionNo} · {session.readOnly ? "read-only" : "editing"}
            {session.adapterId ? ` · ${session.adapterId}` : ""}
            {dirty ? " · unsaved" : ""} {saving ? " · saving" : ""}
          </div>
          <button
            style={btn}
            onClick={() => postEditorSaveCommand(frameRef.current, session.token)}
          >
            Save version
          </button>
          <iframe
            key={session.token}
            ref={frameRef}
            title={session.document.title}
            src={session.url}
            sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads"
            style={{ flex: 1, border: "1px solid #2b333f", borderRadius: 6, background: "#11161d" }}
          />
        </div>
      )}
    </>
  )
}
