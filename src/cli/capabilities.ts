export interface CapabilityMetadata {
  readonly name: string
  readonly category:
    | "system"
    | "service"
    | "workspace"
    | "staff"
    | "client"
    | "matter"
    | "note"
    | "task"
    | "hearing"
    | "calendar"
    | "document"
    | "audit"
    | "jobs"
    | "agent"
    | "capabilities"
  readonly cliCommand: string
  readonly description: string
  readonly actorRequired: boolean
  readonly ownerOnly: boolean
  readonly inputFields: ReadonlyArray<string>
}

export const CAPABILITY_REGISTRY: ReadonlyArray<CapabilityMetadata> = [
  {
    name: "system.status",
    category: "system",
    cliCommand: "mvryks status",
    description: "Show workspace metadata, database path, and active service/Maverick status",
    actorRequired: false,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "today.queue",
    category: "system",
    cliCommand: "mvryks today",
    description: "Show combined upcoming calendar and open tasks queue for the actor",
    actorRequired: true,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "service.start",
    category: "service",
    cliCommand: "mvryks service start",
    description: "Start the long-lived headless mvryks application service",
    actorRequired: false,
    ownerOnly: false,
    inputFields: ["port", "foreground"]
  },
  {
    name: "service.status",
    category: "service",
    cliCommand: "mvryks service status",
    description: "Check whether the headless mvryks service is running for the target database",
    actorRequired: false,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "service.stop",
    category: "service",
    cliCommand: "mvryks service stop",
    description: "Gracefully stop the running mvryks service daemon",
    actorRequired: false,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "workspace.init",
    category: "workspace",
    cliCommand: "mvryks workspace init",
    description: "Initialize a new mvryks workspace and owner identity",
    actorRequired: false,
    ownerOnly: false,
    inputFields: ["firmName", "rootPath", "ownerHandle", "ownerDisplayName", "ownerEmail"]
  },
  {
    name: "workspace.status",
    category: "workspace",
    cliCommand: "mvryks workspace status",
    description: "Show initialized workspace metadata",
    actorRequired: false,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "actor.createStaff",
    category: "staff",
    cliCommand: "mvryks staff add",
    description: "Create a new staff identity (owner only)",
    actorRequired: true,
    ownerOnly: true,
    inputFields: ["handle", "displayName", "email"]
  },
  {
    name: "actor.list",
    category: "staff",
    cliCommand: "mvryks staff list",
    description: "List workspace users",
    actorRequired: true,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "actor.activate",
    category: "staff",
    cliCommand: "mvryks staff activate",
    description: "Activate a staff user (owner only)",
    actorRequired: true,
    ownerOnly: true,
    inputFields: ["userId"]
  },
  {
    name: "actor.deactivate",
    category: "staff",
    cliCommand: "mvryks staff deactivate",
    description: "Deactivate a staff user (owner only)",
    actorRequired: true,
    ownerOnly: true,
    inputFields: ["userId"]
  },
  {
    name: "client.create",
    category: "client",
    cliCommand: "mvryks client create",
    description: "Create a contact and client record",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["name", "kind", "email", "phone", "notes", "referenceCode"]
  },
  {
    name: "client.get",
    category: "client",
    cliCommand: "mvryks client get",
    description: "Get a client record by ID",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["clientId"]
  },
  {
    name: "client.list",
    category: "client",
    cliCommand: "mvryks client list",
    description: "List clients in the workspace",
    actorRequired: true,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "matter.open",
    category: "matter",
    cliCommand: "mvryks matter open",
    description: "Open a new Matter (client-linked or notes-first)",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["title", "clientId", "summary"]
  },
  {
    name: "matter.get",
    category: "matter",
    cliCommand: "mvryks matter get",
    description: "Get an authorized Matter by ID or slug",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId"]
  },
  {
    name: "matter.list",
    category: "matter",
    cliCommand: "mvryks matter list",
    description: "List Matters visible to the acting user",
    actorRequired: true,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "matter.context",
    category: "matter",
    cliCommand: "mvryks matter context",
    description: "Get full structured context bundle for an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId"]
  },
  {
    name: "matter.summarize",
    category: "matter",
    cliCommand: "mvryks matter summarize",
    description: "Generate a structured summary for an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId"]
  },
  {
    name: "matter.assign",
    category: "matter",
    cliCommand: "mvryks matter assign",
    description: "Assign a staff user to a Matter (owner only)",
    actorRequired: true,
    ownerOnly: true,
    inputFields: ["matterId", "user"]
  },
  {
    name: "matter.unassign",
    category: "matter",
    cliCommand: "mvryks matter unassign",
    description: "Remove a staff assignment from a Matter (owner only)",
    actorRequired: true,
    ownerOnly: true,
    inputFields: ["matterId", "user"]
  },
  {
    name: "matter.assignments",
    category: "matter",
    cliCommand: "mvryks matter assignments",
    description: "List staff assignments on an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId"]
  },
  {
    name: "matter.close",
    category: "matter",
    cliCommand: "mvryks matter close",
    description: "Close a Matter with optional disposition (owner only)",
    actorRequired: true,
    ownerOnly: true,
    inputFields: ["matterId", "disposition"]
  },
  {
    name: "matter.archive",
    category: "matter",
    cliCommand: "mvryks matter archive",
    description: "Archive a Matter (owner only)",
    actorRequired: true,
    ownerOnly: true,
    inputFields: ["matterId"]
  },
  {
    name: "matter.folder",
    category: "matter",
    cliCommand: "mvryks matter folder",
    description: "Resolve the local folder path for an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId"]
  },
  {
    name: "note.add",
    category: "note",
    cliCommand: "mvryks note add",
    description: "Add a working note to an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId", "title", "body"]
  },
  {
    name: "note.list",
    category: "note",
    cliCommand: "mvryks note list",
    description: "List notes on an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId"]
  },
  {
    name: "task.assign",
    category: "task",
    cliCommand: "mvryks task assign",
    description: "Assign a task on an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId", "title", "description", "assignee", "dueAt"]
  },
  {
    name: "task.list",
    category: "task",
    cliCommand: "mvryks task list",
    description: "List tasks on an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId"]
  },
  {
    name: "task.status",
    category: "task",
    cliCommand: "mvryks task status",
    description: "Update status of a task (open, in_progress, done, cancelled)",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["taskId", "status"]
  },
  {
    name: "task.reschedule",
    category: "task",
    cliCommand: "mvryks task reschedule",
    description: "Reschedule or clear a task due date (assignor or owner only)",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["taskId", "dueAt"]
  },
  {
    name: "task.today",
    category: "task",
    cliCommand: "mvryks task today",
    description: "List open and in-progress tasks visible to the actor",
    actorRequired: true,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "hearing.add",
    category: "hearing",
    cliCommand: "mvryks hearing add",
    description: "Schedule a new court hearing on an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId", "forum", "scheduledAt", "purpose", "caseNumber", "outcome"]
  },
  {
    name: "hearing.update",
    category: "hearing",
    cliCommand: "mvryks hearing update",
    description: "Update an existing court hearing on an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["id", "matterId", "forum", "scheduledAt", "purpose", "caseNumber", "outcome"]
  },
  {
    name: "hearing.list",
    category: "hearing",
    cliCommand: "mvryks hearing list",
    description: "List hearings for an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId"]
  },
  {
    name: "hearing.recordOutcome",
    category: "hearing",
    cliCommand: "mvryks hearing outcome",
    description: "Record the outcome of a scheduled hearing",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["hearingId", "outcome"]
  },
  {
    name: "calendar.upcoming",
    category: "calendar",
    cliCommand: "mvryks calendar upcoming",
    description: "Show upcoming hearings and task due dates visible to the actor",
    actorRequired: true,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "document.register",
    category: "document",
    cliCommand: "mvryks document register",
    description: "Register, import, or create a tracked document from content or Euro-Office template",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId", "relativePath", "title", "docType", "sourcePath", "content", "template"]
  },
  {
    name: "document.list",
    category: "document",
    cliCommand: "mvryks document list",
    description: "List tracked documents on an authorized Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId"]
  },
  {
    name: "document.history",
    category: "document",
    cliCommand: "mvryks document history",
    description: "Inspect version history and SHA-256 hashes for a document",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["documentId"]
  },
  {
    name: "document.sync",
    category: "document",
    cliCommand: "mvryks document sync",
    description: "Sync document SHA-256 from disk and record a new version if changed",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["documentId"]
  },
  {
    name: "document.resolvePath",
    category: "document",
    cliCommand: "mvryks document path",
    description: "Resolve the absolute local file path for a tracked document",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["documentId"]
  },
  {
    name: "document.exportPdf",
    category: "document",
    cliCommand: "mvryks document export-pdf",
    description: "Export a tracked document to PDF synchronously or asynchronously via JobService",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["documentId", "targetRelativePath", "async"]
  },
  {
    name: "audit.listRecent",
    category: "audit",
    cliCommand: "mvryks audit list",
    description: "List recent global audit events (owner only)",
    actorRequired: true,
    ownerOnly: true,
    inputFields: ["limit"]
  },
  {
    name: "jobs.list",
    category: "jobs",
    cliCommand: "mvryks jobs list",
    description: "List background jobs visible to the actor",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId", "status", "limit"]
  },
  {
    name: "jobs.get",
    category: "jobs",
    cliCommand: "mvryks jobs get",
    description: "Inspect a background job by ID",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["jobId"]
  },
  {
    name: "jobs.cancel",
    category: "jobs",
    cliCommand: "mvryks jobs cancel",
    description: "Cancel a queued or running job",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["jobId"]
  },
  {
    name: "jobs.result",
    category: "jobs",
    cliCommand: "mvryks jobs result",
    description: "Read the parsed result of a succeeded job",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["jobId"]
  },
  {
    name: "agent.status",
    category: "agent",
    cliCommand: "mvryks agent status",
    description: "Show Maverick supervisor and active RPC session status",
    actorRequired: false,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "agent.start",
    category: "agent",
    cliCommand: "mvryks agent start",
    description: "Start a supervised Maverick session under an explicit actor and optional Matter",
    actorRequired: true,
    ownerOnly: false,
    inputFields: ["matterId", "workspaceCwd", "agentDir", "noExtensions", "noSession"]
  },
  {
    name: "agent.stop",
    category: "agent",
    cliCommand: "mvryks agent stop",
    description: "Stop the active Maverick runtime session",
    actorRequired: false,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "agent.newSession",
    category: "agent",
    cliCommand: "mvryks agent new-session",
    description: "Reset the active Maverick runtime into a fresh session",
    actorRequired: false,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "agent.run",
    category: "agent",
    cliCommand: "mvryks agent run",
    description: "Submit a prompt to the supervised Maverick runtime",
    actorRequired: false,
    ownerOnly: false,
    inputFields: ["prompt", "matterId", "workspaceCwd", "agentDir"]
  },
  {
    name: "agent.abort",
    category: "agent",
    cliCommand: "mvryks agent abort",
    description: "Abort the active Maverick turn",
    actorRequired: false,
    ownerOnly: false,
    inputFields: []
  },
  {
    name: "agent.session.list",
    category: "agent",
    cliCommand: "mvryks agent session list",
    description: "List Maverick JSONL sessions for the workspace or all directories",
    actorRequired: false,
    ownerOnly: false,
    inputFields: ["cwd", "agentDir", "all"]
  },
  {
    name: "agent.session.show",
    category: "agent",
    cliCommand: "mvryks agent session show",
    description: "Show metadata and entries for a Maverick session by ID or path",
    actorRequired: false,
    ownerOnly: false,
    inputFields: ["sessionId", "cwd", "agentDir"]
  },
  {
    name: "agent.session.fork",
    category: "agent",
    cliCommand: "mvryks agent session fork",
    description: "Fork an existing Maverick session into a new session file",
    actorRequired: false,
    ownerOnly: false,
    inputFields: ["sessionId", "cwd", "targetCwd", "agentDir"]
  },
  {
    name: "capabilities.list",
    category: "capabilities",
    cliCommand: "mvryks capabilities list",
    description: "List available mvryks capabilities",
    actorRequired: false,
    ownerOnly: false,
    inputFields: ["category"]
  },
  {
    name: "capabilities.search",
    category: "capabilities",
    cliCommand: "mvryks capabilities search",
    description: "Search capabilities by keyword",
    actorRequired: false,
    ownerOnly: false,
    inputFields: ["query"]
  },
  {
    name: "capabilities.describe",
    category: "capabilities",
    cliCommand: "mvryks capabilities describe",
    description: "Describe a single capability and its inputs",
    actorRequired: false,
    ownerOnly: false,
    inputFields: ["name"]
  }
]
