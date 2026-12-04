import { createClientContext } from "@mvryks/client-framework"
import type { ReactNode } from "react"
import type { MvryksBridge } from "../../shared/ipc"
import { createDocumentsModel, type DocumentsModel } from "../features/documents/store"
import { createEditorModel, type EditorModel } from "../features/editor/store"
import { createFirmModel, type FirmModel } from "../features/firm/store"
import { createHomeModel, type HomeModel } from "../features/home/store"
import { createMattersModel, type MattersModel } from "../features/matters/store"
import { createReviewTablesModel, type ReviewTablesModel } from "../features/review-tables/store"
import { createSettingsModel, type SettingsModel } from "../features/settings/store"
import { createTasksModel, type TasksModel } from "../features/tasks/store"
import { createThreadsModel, type ThreadsModel } from "../features/threads/store"
import { createVerificationModel, type VerificationModel } from "../features/verification/store"
import { createDesktopCommands, type DesktopCommands } from "./desktopCommands"
import { createSessionModel, type SessionModel } from "./session"

export interface DesktopRuntime {
  readonly bridge: MvryksBridge
  readonly commands: DesktopCommands
  readonly session: SessionModel
  readonly home: HomeModel
  readonly firm: FirmModel
  readonly tasks: TasksModel
  readonly threads: ThreadsModel
  readonly matters: MattersModel
  readonly documents: DocumentsModel
  readonly reviewTables: ReviewTablesModel
  readonly verification: VerificationModel
  readonly editor: EditorModel
  readonly settings: SettingsModel
}

export function createDesktopRuntime(bridge: MvryksBridge): DesktopRuntime {
  const commands = createDesktopCommands(bridge)
  const session = createSessionModel(bridge, commands)
  const home = createHomeModel()
  const matters = createMattersModel(commands, session)
  const reviewTables = createReviewTablesModel(commands, session)
  const verification = createVerificationModel(commands, session)
  const threads = createThreadsModel(commands, session)
  const settings = createSettingsModel(commands, session)

  let documentsRef: DocumentsModel | null = null
  const editor = createEditorModel(bridge, commands, session, {
    onSaved: async (actor, scope) => {
      await documentsRef?.refresh(actor, scope)
    }
  })

  const documents = createDocumentsModel(bridge, commands, session, {
    openDocument: (documentId, readOnly, mode) => editor.openDocument(documentId, readOnly, mode)
  })
  documentsRef = documents

  const refreshMatterAll = async (actor: string, matterId: string) => {
    await Promise.all([
      matters.refresh(actor, matterId),
      documents.refresh(actor, { scopeKind: "matter", matterId }),
      reviewTables.refresh(actor, matterId),
      verification.refresh(actor, matterId),
      editor.refreshAdapters(actor)
    ])
  }

  const firm = createFirmModel(commands, session, {
    onMatterMutated: (actor, matterId) => matters.refresh(actor, matterId)
  })
  const tasks = createTasksModel(commands, session, {
    onMatterMutated: (actor, matterId) => matters.refresh(actor, matterId)
  })

  session.lifecycle.subscribe((event) => {
    switch (event.type) {
      case "coreRefreshed":
        home.setDashboard(event.payload.dashboard)
        tasks.setTasks(event.payload.tasks)
        threads.setThreads(event.payload.threads)
        matters.setAgenda(event.payload.agenda)
        break
      case "firmArea":
        void firm.refresh(event.actor)
        void documents.refresh(event.actor, { scopeKind: "firm" })
        void settings.refreshExtensions(event.actor)
        break
      case "personalArea":
        void documents.refresh(event.actor, { scopeKind: "personal" })
        break
      case "optionsArea":
        void settings.refreshExtensions(event.actor)
        break
      case "settingsArea":
        void settings.refreshProviders()
        break
      case "beforeMatterSwitch":
        void editor.closeActiveSession()
        documents.clearHistory()
        break
      case "matterActive":
        void refreshMatterAll(event.actor, event.matterId)
        break
    }
  })

  return {
    bridge,
    commands,
    session,
    home,
    firm,
    tasks,
    threads,
    matters,
    documents,
    reviewTables,
    verification,
    editor,
    settings
  }
}

const Context = createClientContext<DesktopRuntime>()

export function DesktopClientProvider(props: { readonly runtime: DesktopRuntime; readonly children: ReactNode }) {
  return <Context.Provider client={props.runtime}>{props.children}</Context.Provider>
}

export const useDesktopRuntime = Context.useClient