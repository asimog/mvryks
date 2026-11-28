# MAVERICK — COMPLETE ARCHITECTURE AND IMPLEMENTATION PROMPT

## CLI-FIRST LEGAL APPLICATION, PI SDK AGENT HARNESS, ONE PUBLIC CLI, MULTIPLE TYPED INTERFACES

You are the senior software architect and implementation engineer for **Maverick**, a local-first, agent-native legal workspace for lawyers and their staff (munshis).

Your task is to inspect, design, and incrementally implement the architecture described below in the existing `mvryks` and `maverick` repositories.

Do not begin with a broad rewrite. Inspect the actual source code, identify what already works, preserve sound architecture, and implement small, testable stages.

The objective is:

**One legal application. One application backend. One public CLI. One canonical capability implementation. One separate agent runtime using the Pi SDK. Multiple interfaces connected through explicit, typed boundaries.**

The lawyer and munshi should work through familiar desktop and workspace interfaces. The agent should operate inside the same legal workspace and use the same application capabilities.

---

# PART I — ARCHITECTURAL DECISIONS

## 1. The architecture we are building

There are two separate processes, but only one legal application backend.

### A. `mvryks` — the application backend

`mvryks` is the legal application and the authority for all legal data and operations.

It uses:
- TypeScript.
- Effect TS.
- One long-lived application service.
- One canonical application capability layer.
- One public CLI named `mvryks`.
- Typed interfaces for other clients.

It owns legal application state, business rules, permissions, approvals, persistence, jobs and audit history.

### B. Maverick — the agent runtime

Maverick is a separate TypeScript process built on the **Pi SDK**.

It uses the Pi SDK as its agent engine and harness. Do not reduce Pi to a simple model API or basic tool-calling loop.

Maverick owns:
- Agent execution.
- Model and provider integration.
- Agent sessions.
- Agent conversation history.
- Context assembly.
- Agent roles and delegation.
- Subagents.
- Agent tools.
- Skills and agent instructions.
- Code mode.
- Agent extensions.
- MCP client connections.
- Agent lifecycle and execution state.
- AG-UI event streaming.

Maverick does not own legal application records, legal permissions, approvals or legal persistence.

### C. One public CLI

The only public application CLI is:

```bash
mvryks
```

It must provide commands for both the legal application and agent operations.

For example:

```bash
mvryks status

mvryks matter list
mvryks matter get MAT-001
mvryks document list --matter MAT-001

mvryks agent status
mvryks agent session list
mvryks agent session show SESSION_ID
mvryks agent run --matter MAT-001
mvryks agent abort RUN_ID
```

These are illustrative command names, not a final CLI specification.

The CLI may communicate with the Maverick runtime through its internal typed control interface.

Do not expose a separate `pi` or `maverick` CLI to lawyers.

Pi's terminal interface is not Maverick's desktop interface.

### D. One legal backend does not mean one process

Keep the application and agent runtime as separate processes:

```text
                  ELECTRON
                     |
                     |
              React application
                     |
          +----------+----------+
          |                     |
          v                     v
   Application path        Agent path
          |                     |
          v                     v
       MVRYKS               MAVERICK
   Effect TS service      TypeScript server
          |                     |
          |                  Pi SDK
          |                     |
          +----------+----------+
                     |
              Approved application
                 capabilities
```

The important distinction:

- `mvryks` is the only legal application backend.
- Maverick is a separate agent execution service.
- Pi SDK runs inside the Maverick process.
- Maverick is not another legal application backend.
- There is one public CLI: `mvryks`.
- The two processes communicate through explicit contracts.

Do not collapse these responsibilities into one application process merely to reduce the number of processes.

---

## 2. Fundamental ownership rules

These rules are mandatory.

1. `mvryks` owns the legal application.
2. Maverick owns agent execution.
3. Pi SDK provides the agent engine and harness capabilities.
4. `mvryks` owns legal data and legal authority.
5. The application capability layer has one implementation per operation.
6. The `mvryks` CLI is the first-class application interface.
7. Every meaningful application capability must be operable through the CLI.
8. The agent runtime is separate from the legal application backend.
9. MCP is a standard interoperability protocol, not the internal application architecture.
10. AG-UI carries agent interaction and streaming events.
11. CopilotKit integrates agent interaction into React.
12. Electron is the desktop shell and secure process/interface boundary.
13. React is an application client, not an application backend.
14. Effect TS coordinates application services, concurrency, jobs and workers.
15. Workers perform specialised operations under application authority.
16. No interface may bypass application authorization.
17. No agent framework may become the authority for legal records.
18. No interface may implement a second version of application business logic.
19. Prefer existing Pi capabilities over rebuilding them.
20. Prefer executable architecture tests over documentation-only rules.

---

# PART II — REPOSITORY AND REFERENCE RESEARCH

## 3. Stage 0: Inspect before changing anything

Inspect the actual repositories and current implementation.

Do not infer architecture from folder names or documentation.

Inspect at least:

### `mvryks`

- `src/services/`
- `src/services/AppLayer.ts`
- `src/cli/`
- `src/mcp/`
- `src/desktop/`
- Electron main process.
- React frontend.
- Persistence modules.
- Effect services and layers.
- Existing application API.
- Worker implementations.
- Job coordination.
- Process supervision.
- Authentication and permissions.
- Existing tests.
- Existing documentation.

### Maverick

- Agent runtime entrypoint.
- Pi SDK dependency and version.
- Any vendored Pi source or fork.
- `DefaultResourceLoader` configuration.
- `AgentSession` creation and lifecycle.
- `SessionManager`.
- `SettingsManager`.
- Model and credential configuration.
- Built-in tools.
- Extension loading.
- Skills and prompt loading.
- MCP client integration.
- Code mode.
- Tool search.
- Subagent implementation.
- Context assembly.
- AG-UI endpoint and event adapter.
- Existing HTTP or RPC interfaces.
- Packaging and Windows startup.

### Trace real execution paths

Determine:

1. Whether application services are genuinely shared.
2. Whether CLI commands call canonical application services.
3. Whether the CLI supports reliable machine operation.
4. Whether `mvryks` can run as one long-lived service.
5. Whether interfaces independently construct application instances.
6. Whether MCP duplicates capability definitions.
7. Whether Electron duplicates application logic.
8. Whether React accesses persistence directly.
9. Whether workers have clear ownership.
10. Whether Effect TS is used consistently.
11. Whether Maverick is a separate process.
12. Whether Pi SDK is being used as a complete harness or only partially.
13. Which Pi CLI features are not loaded by the SDK configuration.
14. Whether AG-UI events have correct semantics.
15. Whether agent sessions can recover after frontend disconnection.
16. Whether CopilotKit is integrated correctly.
17. Whether the installed application can work without a source repository.

Do not assume documentation is accurate until you verify the code.

## 4. Mandatory external reference exploration

Study the official documentation and relevant implementations before selecting or changing dependencies.

### A. Pi SDK and complete harness

Read:

- https://docs.pi.dev/latest/sdk
- https://docs.pi.dev/latest/extensions
- https://docs.pi.dev/latest/packages
- https://docs.pi.dev/latest/skills
- https://docs.pi.dev/latest/settings
- https://docs.pi.dev/latest/cli
- https://github.com/earendil-works/pi-coding-agent

Study the current SDK source and its exported TypeScript declarations.

Inspect:

- `createAgentSession`
- `createAgentSessionRuntime`
- `AgentSession`
- `AgentSessionRuntime`
- `SessionManager`
- `SettingsManager`
- `DefaultResourceLoader`
- `ResourceLoader`
- `AuthStorage`
- `ModelRegistry`
- Tool factories.
- Extension factories.
- Session persistence and restoration.
- Context files.
- Skills.
- Prompt templates.
- Themes.
- Model configuration.
- Built-in CLI extensions.

Do not assume upstream documentation exactly describes a vendored fork or installed version.

### B. Pi application prior art

Study:

https://github.com/shengxiao20/pi-app

Also inspect the current Pi Native App package and source.

The current Pi App implementation is especially relevant because it moved from Pi RPC and Tauri to:

- Pi SDK embedded in a Node.js service.
- AG-UI for agent event streaming.
- A React browser client.
- A session registry.
- A custom AG-UI event adapter.
- Separate HTTP routes for session and workspace operations.
- MCP, code mode and tool search extensions.

Study its architecture, but do not copy it wholesale.

Inspect:
- SDK initialization.
- Session registry.
- Resource loading.
- MCP, code mode and tool search registration.
- AG-UI event mapping.
- HTTP and SSE lifecycle.
- Session persistence.
- Abort handling.
- Extension feedback.
- Packaging.

Identify what is reusable and what must be different for Maverick's legal application.

### C. Standard MCP protocol

Read:

- https://modelcontextprotocol.io/
- https://github.com/modelcontextprotocol/typescript-sdk
- https://ts.sdk.modelcontextprotocol.io/

Investigate the current official TypeScript SDK and its package structure.

The current SDK repository has separate server and client packages. Verify the current stable release and migration guidance before installing anything.

Study:

- MCP servers.
- MCP clients.
- Tools.
- Resources.
- Prompts.
- Standard Schema support.
- Stdio transport.
- Streamable HTTP transport.
- Authentication.
- Connection lifecycle.
- Capability negotiation.
- Error handling.
- Cancellation and long-running tasks where supported.
- Security requirements.

### D. MCP Apps

Read:

- https://github.com/modelcontextprotocol/ext-apps
- https://apps.extensions.modelcontextprotocol.io/
- https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/extensions/apps/overview.mdx

Study MCP Apps as a separate, optional MCP extension.

Understand:

- `ui://` resources.
- Tool-to-UI linkage.
- `_meta.ui.resourceUri`.
- App and model tool visibility.
- Sandboxed iframe rendering.
- Bidirectional communication.
- AppBridge.
- React hooks for MCP Apps.
- Host compatibility.
- Security and permission requirements.

Do not confuse MCP Apps with AG-UI or CopilotKit.

### E. AG-UI

Read:

- https://docs.ag-ui.com/
- https://github.com/ag-ui-protocol/ag-ui

Use the current stable AG-UI specification after verifying the installed SDK version.

Study:
- Run lifecycle.
- Text messages.
- Tool calls.
- Tool results.
- State snapshots and deltas.
- Activity events.
- Subagent events.
- Custom events.
- HTTP and SSE transport.
- Cancellation.
- Error handling.
- Event ordering.
- Reconnection and replay limitations.

### F. CopilotKit

Read:

- https://docs.copilotkit.ai/
- https://github.com/CopilotKit/CopilotKit

Study:
- AG-UI integration.
- React agent interfaces.
- Chat components.
- `useAgent`.
- Human-in-the-loop.
- Generative UI.
- Shared state.
- Frontend tools.
- Custom React components.
- Agent state and event handling.

CopilotKit is an agent interaction integration layer. It must not own Maverick's complete legal workspace.

### G. Effect TS

Read:

- https://effect.website/
- https://effect.website/docs/
- https://github.com/Effect-TS/effect

Inspect the actual Effect version already installed in `mvryks`.

Do not blindly apply Effect 3 package instructions to Effect 4, or vice versa.

Effect 4 has a different package layout. Several formerly separate packages are now modules inside `effect`. Verify exact exports and stability against the installed version.

Investigate the following capabilities and modules where available:

| Area | Effect capability to investigate |
|---|---|
| Core | `effect` |
| Dependency injection | `Layer`, `Context` |
| Validation and schemas | `effect/Schema` |
| CLI | `effect/cli` |
| HTTP server and client | `effect/http` |
| HTTP API contracts | `effect/http-api` |
| RPC | `effect/rpc` |
| SQL | `effect/sql` |
| Workflows | `effect/workflow` |
| Clustering | `effect/cluster` |
| Scheduling | `Schedule` and related modules |
| Concurrency | Fibers, queues, semaphores |
| Resource lifecycle | `Scope`, `acquireRelease` |
| AI integrations | `effect/ai`, where suitable |
| Testing | Effect test utilities and current Vitest integration |

Investigate platform packages and drivers that match the installed version and runtime, including:

- `@effect/platform-node`
- `@effect/platform-bun`
- `@effect/sql-sqlite-node`
- Other SQL drivers only if justified.
- `@effect/opentelemetry`
- Current Effect testing packages.

Do not install every package just because it exists.

For each candidate, establish:
- Whether it is needed.
- Whether it is stable.
- Whether the installed version supports it.
- Whether an existing module already provides the function.
- Whether it introduces a second lifecycle or abstraction.

### H. MCP versus Effect MCP

Investigate both:

1. The official Model Context Protocol TypeScript SDK.
2. The MCP implementation and APIs available in the installed Effect version.

Compare:
- Current MCP protocol version support.
- Client support.
- Server support.
- Standard transports.
- MCP Apps support.
- Authentication.
- Error handling.
- Interoperability.
- Type safety.
- Maintenance and upgrade path.

**Default architectural direction:** use the standard MCP protocol and prefer the official MCP TypeScript SDK for external interoperability. Use Effect to coordinate its lifecycle and wrap its operations in application services where appropriate.

Do not select an Effect-specific MCP implementation merely because `mvryks` uses Effect.

If the Effect implementation has a demonstrated advantage, verify that it supports the required current MCP specification and features. Do not create protocol incompatibility or two competing MCP implementations.

### Stage 0 deliverable

Before implementation, produce:

1. Existing architecture map.
2. Actual process map.
3. Existing application capability map.
4. Existing CLI coverage.
5. Pi SDK feature audit.
6. Pi CLI feature versus SDK feature comparison.
7. Effect version and package audit.
8. MCP SDK versus Effect MCP comparison.
9. AG-UI and CopilotKit integration audit.
10. Security and process-boundary audit.
11. Identified architectural problems.
12. Proposed first implementation slice.

Do not begin a broad rewrite.

---

# PART III — MVRYKS APPLICATION BACKEND

## 5. Application ownership

`mvryks` is the only legal application backend.

It owns:

- Clients.
- Matters.
- Parties.
- Proceedings.
- Hearings.
- Documents and files.
- Tasks.
- Legal research records.
- Evidence and factual records.
- Accepted facts.
- Chronology records.
- Workflows.
- Permissions.
- Actor identity.
- Approvals.
- Audit history.
- Application configuration.
- Application persistence.
- Application business rules.
- Job records and lifecycle.
- Application capability discovery.

The application must remain independent of any particular interface or agent framework.

It must not depend on:

- Pi.
- Maverick's agent framework.
- Pydantic AI.
- CopilotKit.
- AG-UI.
- MCP.
- React.
- Electron.

These systems may consume application capabilities. They must not own them.

### Legal authority

All legal application operations must pass through `mvryks`.

Maverick must not write directly to the legal database.

React must not write directly to the legal database.

Workers must not independently decide legal permissions or create an alternative source of truth.

`mvryks` remains responsible for authorization, validation, persistence and audit.

## 6. One long-lived application service

Run `mvryks` as one long-lived application service.

The service should:

- Start once.
- Initialise application layers.
- Initialise persistence.
- Register application capabilities.
- Start required workers.
- Start or supervise Maverick.
- Accept requests from connected interfaces.
- Coordinate background jobs.
- Manage concurrency.
- Report health.
- Support controlled shutdown.
- Recover from worker failures where possible.

Do not make each interface construct a complete application instance for ordinary operations.

The application must also be able to run without Electron.

The CLI must be able to connect to or start the application service.

## 7. Process ownership

Use this ownership model:

```text
ELECTRON
  |
  +-- Launches or connects to mvryks
  |
  +-- Uses secure desktop communication
  |
  +-- Displays React UI
  |
  +-- Does not independently supervise Maverick


MVRYKS PROCESS
  |
  +-- Effect application composition
  |
  +-- Application capability layer
  |
  +-- Persistence
  |
  +-- Application API
  |
  +-- Public CLI
  |
  +-- MCP server adapter
  |
  +-- Job coordination
  |
  +-- Worker supervision
  |
  +-- Maverick process supervision


MAVERICK PROCESS
  |
  +-- Pi SDK embedded
  |
  +-- Agent sessions
  |
  +-- Context assembly
  |
  +-- Agent roles and delegation
  |
  +-- Pi extensions
  |
  +-- Skills and prompts
  |
  +-- MCP clients
  |
  +-- Code mode
  |
  +-- Tool search
  |
  +-- AG-UI endpoint
```

`mvryks` owns the lifecycle of Maverick and application workers.

Electron must not independently start and supervise another copy of Maverick.

Electron may launch the `mvryks` service when the desktop application starts. It must use the service's defined lifecycle and connection contract.

The CLI must also work without Electron.

A crash in Maverick must not crash `mvryks`.

A crash in a specialised worker must not crash the main application unnecessarily.

## 8. Effect TS application composition

Use Effect TS as the primary application composition and coordination system.

Use Effect for:

- Dependency management.
- Application layers.
- Service composition.
- Typed errors.
- Concurrency.
- Fibers and interruption.
- Resource and scope management.
- Queues and coordination.
- Scheduling.
- Worker supervision where appropriate.
- Structured logging.
- Tracing and observability.
- HTTP and typed APIs where suitable.
- CLI composition.
- SQL integration where appropriate.

Do not introduce another orchestration framework when Effect provides the required functionality.

Do not confuse Effect fibers with operating-system process isolation.

Use separate processes when a capability needs:

- Stronger fault isolation.
- Independent resource limits.
- External executable integration.
- Native library isolation.
- Browser process management.
- Heavy OCR or conversion workloads.
- Independent restart behaviour.

The main application service owns and coordinates these workers.

Workers execute specialised work. They do not become independent application backends.

## 9. Effect package selection

Do not turn the application into a collection of unnecessary Effect packages.

Inspect the installed version and choose only what the architecture requires.

Likely areas to use or evaluate:

- Core Effect services and layers.
- Effect Schema for validation and typed contracts.
- Effect CLI for the `mvryks` command interface.
- Effect HTTP or HTTP API for application transport.
- Effect RPC for selected internal typed communication if useful.
- Effect SQL for persistence integration if it fits the existing database layer.
- Effect queues, schedules and scopes for jobs and lifecycle.
- Effect workflow only if durable workflow behaviour is genuinely required.
- Effect cluster only if distributed coordination is genuinely required.
- Effect AI only if it adds a real capability not already provided by Pi.

Avoid using both HTTP API and RPC for every operation.

Choose one appropriate transport for each boundary.

Pin versions when using unstable Effect APIs. Add tests around those APIs.

---

# PART IV — ONE CAPABILITY IMPLEMENTATION, MANY INTERFACES

## 10. Application capability layer

This is the most important application boundary.

The application capability layer defines what `mvryks` can do.

Every capability must have:

- One canonical name.
- One typed input contract.
- One typed output contract.
- Defined errors.
- Authorization requirements.
- Approval requirements.
- Audit requirements where applicable.
- One implementation.
- A CLI command.
- Discoverable metadata.
- Tests.

Examples:

```text
workspace.status

client.list
client.get
client.create
client.update

matter.list
matter.get
matter.create
matter.update
matter.open
matter.get_context

document.list
document.get
document.create
document.update
document.open_in_editor

document.ocr.submit
document.ocr.status
document.ocr.get_result

browser.session.create
browser.session.navigate
browser.session.capture
browser.session.close

research.search
research.get_source
research.save_result

task.list
task.create
task.complete

hearing.list
hearing.create

approval.request
approval.get
approval.resolve
```

These names are illustrative. Inspect existing domain naming conventions.

Do not create unnecessary abstractions around every function.

A capability is an application operation, not merely a wrapper around a function.

The capability layer must not depend on the CLI, React, MCP or Pi.

## 11. One canonical contract, multiple adapters

Every interface must call the same capability implementation.

```text
                   CAPABILITY CONTRACT
                           |
                           v
                 APPLICATION SERVICE
                           |
             +-------------+-------------+
             |             |             |
             v             v             v
            CLI         MCP adapter   Typed API
             |             |             |
             +-------------+-------------+
                           |
                           v
                  CANONICAL CAPABILITY
                           |
                           v
                    APPLICATION RULES
                           |
                           v
                       DATABASE
```

React, Electron, CLI and agents must not implement separate business rules.

The CLI, typed application client and MCP adapter must all use the same application services.

Do not make React or Electron spawn a shell command for every operation.

For ordinary desktop operations, use the typed application transport.

The CLI is an interface to the application, not the owner of business logic.

## 12. Typed contracts and interface boundaries

Define explicit typed contracts at every process and protocol boundary.

At minimum, establish:

### Application capability contract

Defines:
- Capability name.
- Input.
- Output.
- Errors.
- Permissions.
- Approval requirements.
- Audit requirements.
- Job behaviour.

### Application transport contract

Defines:
- Requests.
- Responses.
- Authentication.
- Actor identity.
- Error mapping.
- Timeouts.
- Cancellation.
- Versioning.

### Maverick runtime control contract

Defines:
- Runtime health.
- Start and stop.
- Agent session creation.
- Session resume.
- Session listing.
- Session branching.
- Agent run submission.
- Steering and follow-up.
- Abort and cancellation.
- Run status.
- Session disposal.
- Runtime errors.

### Agent event contract

Use AG-UI for agent interaction and event streaming.

Do not turn AG-UI into the application API.

### MCP contract

Use the standard MCP protocol for agent-to-application interoperability.

Do not make MCP the internal application service architecture.

### Desktop contract

Define secure Electron IPC and process communication.

Do not let Electron become another application backend.

### Schema ownership

There must be one canonical schema definition for each operation.

Investigate whether the existing Effect Schema definitions can serve as the canonical contracts and be safely translated to JSON Schema and MCP tool schemas.

If not, choose a suitable shared schema source and use it consistently.

Do not manually maintain separate versions of the same schema for:
- CLI.
- Application API.
- MCP.
- React.
- Maverick.

Generate or adapt schemas from the canonical definitions where practical.

Do not create a second domain model merely to satisfy a transport library.

## 13. The capability catalogue

Create one canonical, machine-readable capability catalogue.

It must describe each available application capability.

Record:

- Capability name.
- Description.
- Input schema.
- Output schema.
- Error definitions.
- Required permissions.
- Approval requirements.
- Execution type.
- Long-running job support.
- Cancellation support.
- Related skill, if any.
- CLI command.
- Availability and status.

The catalogue is the discovery source for interfaces and agents.

Do not maintain separate, manually duplicated capability catalogues for CLI, MCP, React and Maverick.

Support discovery by category, keyword and capability name.

Example categories:

```text
workspace
clients
matters
documents
document-processing
ocr
browser
research
drafting
tasks
hearings
filing
administration
```

Provide commands such as:

```bash
mvryks capabilities list

mvryks capabilities search "extract text from scanned PDF"

mvryks capabilities describe document.ocr.submit
```

The catalogue must work for humans and machines.

Do not expose every capability to every user or agent by default.

Discovery must respect availability and permissions.

## 14. Application capabilities beyond CRUD

The application will need:

- Document editors.
- OCR.
- PDF processing.
- File conversion.
- Browser automation.
- Legal research.
- Document comparison.
- Extraction.
- Indexing.
- Search.
- Draft generation.
- Court and filing workflows.
- Background processing.

These must be application capabilities.

Distinguish between the capability and the implementation that performs the work.

Example:

```text
Capability:
document.ocr.submit

Owner:
mvryks

Implementation:
OCR worker

Input:
Document identifier and OCR options

Output:
Job identifier and status
```

The OCR worker performs recognition.

`mvryks` owns the job, permissions, input, output, provenance and lifecycle.

Another example:

```text
Capability:
document.open_in_editor

Owner:
mvryks

Implementation:
EuroOffice integration

Input:
Document identifier

Output:
Editor session information
```

The application owns document identity, versions and permissions.

The editor is a specialised implementation.

Another example:

```text
Capability:
browser.session.navigate

Owner:
mvryks

Implementation:
Browser automation worker

Input:
Session identifier and destination

Output:
Navigation result
```

The browser worker does not become the legal application.

Every meaningful application capability must have a CLI operation.

Long-running capabilities must support job inspection, cancellation and result retrieval.

Do not force an interactive visual operation into an unsuitable command. Provide a CLI operation that starts, controls or inspects it.

---

# PART V — THE `MVRYKS` CLI

## 15. CLI-first development and operation

The `mvryks` CLI is the first-class application interface.

Every application capability must be designed and implemented with a usable CLI command.

The CLI supports:
- Lawyers and staff who need command access.
- Developers.
- Scripts.
- Automation.
- Testing.
- Agent operations.
- Headless application operation.

### Human mode

Examples:

```bash
mvryks status

mvryks client list
mvryks client get CLIENT_ID

mvryks matter list
mvryks matter get MATTER_ID
mvryks matter create

mvryks document list --matter MATTER_ID

mvryks document ocr submit --document DOCUMENT_ID

mvryks browser session create --matter MATTER_ID
```

### Machine mode

Support structured, non-interactive operation.

```bash
mvryks matter get MATTER_ID --json

mvryks document ocr submit \
  --document DOCUMENT_ID \
  --json

mvryks matter create --input matter.json --json
```

Requirements:

- Stable command names.
- Predictable arguments.
- JSON output.
- Predictable errors.
- Meaningful exit codes.
- Non-interactive operation.
- Help and command discovery.
- Input validation.
- Timeouts and cancellation where applicable.
- Support for long-running jobs.
- Consistent output schemas.
- No requirement to parse terminal formatting.

The CLI must be usable without Electron.

Do not put separate business logic in CLI handlers.

CLI commands must call canonical application capabilities.

### Agent CLI commands

Use the same CLI for agent operations:

```bash
mvryks agent status

mvryks agent session list
mvryks agent session get SESSION_ID
mvryks agent session fork SESSION_ID

mvryks agent run --matter MATTER_ID
mvryks agent run status RUN_ID
mvryks agent run abort RUN_ID
```

The CLI should call the Maverick runtime's typed control contract.

It must not invoke the Pi CLI as a subprocess.

Do not create a second public `maverick` CLI.

The exact command structure must follow existing conventions.

---

# PART VI — MAVERICK AGENT RUNTIME AND PI SDK

## 16. Use Pi SDK as the complete agent harness

This is an accepted architectural decision.

**Maverick Agent Runtime is a TypeScript application built on the Pi SDK.**

It is not a replacement for Pi's agent engine.

Do not rebuild Pi features that already exist.

Do not reduce Pi to:
- A basic model API wrapper.
- A simple tool-calling loop.
- A source of agent sessions only.
- A small SDK integration that Maverick must rebuild around.

Use Pi's existing agent architecture as fully as the SDK permits.

The SDK provides direct TypeScript access to the agent, sessions, tools, models and resources used by the CLI.

Use the SDK because Maverick needs:
- In-process TypeScript access.
- Direct access to agent state.
- Session and extension control.
- Custom tools and lifecycle hooks.
- Programmatic resource loading.
- A Node.js process boundary separate from `mvryks`.

Do not launch a separate Pi CLI process for normal agent execution.

Do not fork Pi or rebrand the Pi CLI unless inspection demonstrates a specific requirement that cannot be met through the SDK.

Pin the Pi SDK version.

Keep upgrades deliberate and tested.

## 17. SDK versus CLI: make the SDK provide the required harness features

The SDK and CLI are not identical.

The SDK provides the agent engine and core systems, but some CLI features are registered by the CLI host and are not automatically loaded into an SDK session.

The implementation must make the Maverick runtime a complete, configured Pi harness.

Do not assume that importing `createAgentSession()` automatically enables every CLI feature.

Audit every useful Pi feature and record:

1. Whether the SDK provides it.
2. Whether the CLI provides it.
3. Whether it is loaded automatically by the SDK.
4. Whether it needs an extension factory.
5. Whether Maverick needs a host adapter.
6. Whether it is intentionally not used.

### Required Pi capabilities

Investigate and use where appropriate:

- Agent loop and model interaction.
- Model and provider configuration.
- Authentication and credentials.
- Agent sessions.
- Session persistence.
- Session history.
- Session branching.
- Session resume.
- Context assembly.
- Compaction.
- System prompts.
- Project instructions.
- Context files.
- Skills.
- Prompt templates.
- Themes.
- Built-in tools.
- Custom tools.
- Extensions.
- Extension packages.
- Extension hooks.
- Extension lifecycle events.
- Extension commands.
- Input handlers.
- Tool registration.
- Tool execution events.
- Model selection.
- Thinking-level selection.
- Scoped models.
- Settings management.
- Resource loading.
- Resource reload.
- Session runtime.
- Cancellation and interruption.
- Code mode.
- Tool search.
- MCP.

Do not reimplement a feature merely because the CLI exposes it through a different interface.

If a CLI command is terminal-specific, provide an appropriate Maverick UI or typed runtime operation instead.

## 18. SDK initialization and built-in extensions

Use the Pi SDK's existing resource loader.

Investigate:

- `createAgentSession`
- `createAgentSessionRuntime`
- `AgentSession`
- `AgentSessionRuntime`
- `SessionManager`
- `SettingsManager`
- `DefaultResourceLoader`
- `ResourceLoader`
- `AuthStorage`
- `ModelRegistry`
- Built-in tool factories.
- Extension factories.

The SDK documentation identifies CLI built-in extensions that are not automatically loaded by SDK sessions.

Register the official factories where supported:

```ts
createCodemodeExtension()
createToolSearchExtension()
createMcpExtension()
```

Use `DefaultResourceLoader` with a controlled configuration.

Verify the exact API and extension registration requirements for the installed version.

The runtime must explicitly handle:

- Extension loading.
- Extension ordering.
- Extension conflicts.
- Extension errors.
- Extension shutdown.
- Resource reload.
- Session binding.
- MCP server startup.
- Tool activation.

For the documented SDK integration:

- Add the factories to `DefaultResourceLoader`'s `extensionFactories`.
- Enable `codemode` and `tool_search` through the correct settings or activation mechanism.
- Preserve other required default tools when adding them.
- Call `session.bindExtensions()` when required for extension startup and MCP connection setup.
- Confirm that MCP servers connect during the correct lifecycle event.

Do not merely import these factories and assume they are active.

Add automated tests proving they load and work.

## 19. Preserve Pi's context system

Use Pi's existing resource loader and context-building mechanisms.

Relevant source files to inspect include:

- `packages/coding-agent/src/core/resource-loader.ts`
- `packages/coding-agent/src/core/system-prompt.ts`
- `packages/coding-agent/src/core/skills.ts`

Verify these against the actual installed version.

Important behaviours to verify:

1. Project context files can be discovered from the working directory and parent directories.
2. Files such as `AGENTS.md` and `AGENTS.override.md` are recognised where supported.
3. Skill descriptions and locations can be included without loading every full skill into the prompt.
4. The agent can load full skill instructions when needed.
5. Prompt templates can be discovered and expanded.
6. Context sections are assembled through Pi's supported mechanisms.
7. The resource loader supports overrides and extensions.

Do not replace Pi's context builder without proving that the existing implementation cannot meet a requirement.

Do not maintain a second, competing context assembly system.

Maverick may provide additional structured legal context through a small extension or supported resource-loader hook.

## 20. Pi terminal UI is not the Maverick desktop UI

Do not use Pi's terminal UI as the main lawyer interface.

Pi's terminal UI uses its own terminal rendering system and UI components.

Maverick uses:
- Electron.
- React.
- CopilotKit.
- AG-UI.
- Custom React components.

Pi extensions that depend on terminal-only UI methods must be reviewed.

Where an extension needs user interaction, provide an appropriate Maverick UI integration rather than assuming Pi's terminal UI can render inside React.

Do not create two competing graphical workspaces.

---

# PART VII — MAVERICK EXTENSIBILITY AND PACKAGING

## 21. Pi packages and extensions

Understand the difference:

- A **package** distributes a collection of Pi resources.
- An **extension** adds executable behaviour to Pi.
- A **skill** provides instructions for a task.
- A **prompt** provides reusable prompt content.
- A **theme** changes the terminal interface.

A package can contain extensions, skills, prompts and themes.

Use Pi's existing resource and extension mechanisms.

Do not create an extension for every feature.

Use skills for instructional content and extensions only when executable behaviour is needed.

## 22. Bundled default Maverick packages

Maverick must ship with its standard packages.

The lawyer must not have to install Maverick's own capabilities manually.

Bundle and load default resources automatically.

Possible package boundaries:

```text
maverick-core
maverick-legal
maverick-documents
maverick-workspace
```

These are distribution boundaries, not separate legal authorities.

Use a controlled resource-loading configuration to load bundled packages.

Verify whether Pi's package manifest and resource loader can load the bundled resources without modifying Pi's core architecture.

Keep bundled official packages protected from ordinary user modification.

## 23. Maverick-owned package manager

Pi's package manager is for Pi resources.

Maverick needs a package manager because a Maverick package may contain more than Pi resources.

It may include:

- Pi extensions.
- Skills.
- Prompt templates.
- Application capability declarations.
- React components.
- UI contributions.
- Workflows.
- Forms.
- Dashboards.
- Integrations.
- Permissions.
- Settings.

Therefore:

**Maverick owns one application-wide package manager. Pi is one integration target of that manager.**

The package manager must:

1. Read a canonical Maverick package manifest.
2. Validate package identity and version.
3. Check compatibility.
4. Check requested permissions.
5. Install or update package resources.
6. Register Pi extensions with the Pi resource loader.
7. Register React components with approved UI slots.
8. Register application contributions through the correct application contract.
9. Enable or disable compatible contributions.
10. Remove packages without damaging legal records.
11. Maintain package status and version information.

Do not make Pi's package manager the owner of application-wide installation and permissions.

Do not create two competing package managers.

## 24. Protected core, official packages and lawyer extensions

Use this model:

### Layer 1 — Maverick Core

Protected:

- Legal workspace shell.
- Navigation.
- Matter workspace.
- Document viewer.
- Permissions integration.
- Extension host.
- Package manager.
- UI slot registry.
- Runtime supervision integration.

### Layer 2 — Official packages

Shipped and protected:

- Legal research.
- Chronology.
- Evidence review.
- Drafting.
- Filing.
- Hearing.
- Document processing.
- Matter workflows.

### Layer 3 — Lawyer extensions

Customisable:

- Custom tabs.
- Dashboards.
- Workflows.
- Tools.
- Templates.
- Forms.
- Integrations.
- Custom research views.

### Layer 4 — Personal workspace configuration

Customisable:

- Layout.
- Navigation.
- Panel positions.
- Visibility.
- Preferences.
- Custom fields.
- Extension settings.

Lawyers may customise their workspace without replacing legal authority, identity, permissions or the protected core.

## 25. UI extension system

Use a typed React slot registry.

Example slots:

```text
matter.sidebar
matter.tabs
matter.header.actions
matter.dashboard.widgets
document.viewer.tools
research.results.actions
```

A package may register a React component with an approved slot.

Do not allow arbitrary extensions to replace protected core components.

Layout changes can be immediate.

Enabling or disabling compatible extensions may be hot.

Installing or updating executable code requires validation and controlled activation.

Do not claim that every executable extension can be loaded or unloaded safely without restarting the relevant process.

## 26. Extension security

Pi extensions execute inside the Pi process and have the process's operating-system privileges.

They are not automatically sandboxed.

Therefore:

- Treat official bundled extensions as trusted code.
- Treat third-party and lawyer-installed executable extensions as untrusted until reviewed and authorised.
- Do not allow an ordinary matter folder to silently install executable extensions.
- Do not allow an unauthorised staff account to install executable code.
- Use a restricted process or sandbox for untrusted executable contributions.
- Give extensions only explicitly granted capabilities.
- Do not allow extensions to access legal persistence directly.
- Route legal operations through `mvryks`.
- Record package installation, update, enablement and removal.

A bad extension must not be able to corrupt the legal application.

## 27. Example package structure

A package may look like:

```text
research-assistant/
  manifest.json

  agent/
    pi-extension.ts
    skills/
      research-procedure.md

  application/
    capabilities.ts

  ui/
    ResearchTab.tsx
    ResearchResults.tsx

  permissions.json
```

The package manager registers:
- Pi contributions with the Pi SDK.
- Application contributions through the application contract.
- UI components with Maverick's React slot registry.

One package may contribute to multiple layers.

Do not duplicate business logic between those layers.

## 28. Optional third-party packages

Allow optional third-party or user-installed packages.

Keep them separate from bundled defaults.

Do not allow:
- An ordinary matter folder to silently install executable extensions.
- An unauthorised staff account to install executable code.
- A package to bypass application permissions.
- A package to replace the canonical legal workspace.
- A package to create a second legal database.

The package manager must show package origin, version, permissions and activation status.

---

# PART VIII — MATTER-AWARE AGENT WORKSPACE

## 29. Matter working directories

When a lawyer selects a matter, Maverick should:

1. Identify the matter.
2. Identify the current actor (lawyer or munshi).
3. Verify access through `mvryks`.
4. Resolve the matter's workspace directory.
5. Set Pi's working directory to that matter folder.
6. Load the matter's `AGENTS.md`.
7. Create or resume the correct Pi session.
8. Retrieve authorised structured matter context through `mvryks`.
9. Inject the structured context through a supported Pi context mechanism.

Example:

```text
MaverickWorkspace/
└── Matters/
    └── MAT-0042/
        ├── AGENTS.md
        ├── Documents/
        │   ├── Incoming/
        │   ├── Pleadings/
        │   ├── Orders/
        │   └── Evidence/
        ├── Research/
        ├── Drafts/
        └── Filed/
```

`AGENTS.md` contains matter-specific working instructions.

It must not become another database.

Do not create duplicate `matter.json`, `facts.md`, `chronology.md` or `parties.json` files when SQLite or the existing application persistence already owns that information.

The matter directory is a working filesystem area, not an alternative legal database.

## 30. Legal information ownership

Keep one canonical owner for each kind of information.

| Information | Canonical owner |
|---|---|
| Clients and matters | `mvryks` persistence |
| Parties and court details | `mvryks` persistence |
| Hearings and tasks | `mvryks` persistence |
| Accepted facts and chronology | `mvryks` persistence |
| Document identity and metadata | `mvryks` persistence |
| Permissions and approvals | `mvryks` application services |
| Original and working documents | Matter workspace, governed by `mvryks` |
| Matter instructions | Matter `AGENTS.md` |
| Agent conversations and history | Pi sessions, managed by Maverick |
| Agent execution state | Maverick |

Pi must not become the authority for legal records.

The agent may extract facts, propose changes and prepare drafts.

Maverick must control whether information becomes accepted or approved through `mvryks`.

## 31. Structured matter context

Do not put all legal information into `AGENTS.md`.

Create an application capability such as:

```text
matter.get_context
```

It should return only the information needed for the current task, subject to permissions.

Possible information:

- Matter identity.
- Current actor and access level.
- Court and case number.
- Parties.
- Matter status.
- Next hearing.
- Accepted facts and source references.
- Relevant documents.
- Open tasks.

Inject this as a separate context section through a small Pi extension or supported resource-loader hook.

Do not fork Pi's entire context assembly system.

Do not use the agent's working directory as a security boundary.

All file and application access must still be authorised.

## 32. Session ownership and isolation

Create and resume sessions with explicit context:

- Actor identity.
- Matter identity.
- Workspace directory.
- Session identity.
- Agent role.
- Applicable permissions.

Do not mix sessions across matters without an explicit, authorised cross-matter workflow.

Verify that two matters cannot leak:
- Documents.
- Instructions.
- Structured facts.
- Tool access.
- Session history.
- Temporary files.

A munshi's session must not inherit lawyer-only permissions.

## 33. Legal skills

Use skills for repeatable legal workflows.

Examples:

- Legal research.
- Case-law analysis.
- Citation verification.
- Document review.
- Chronology preparation.
- Legal drafting.
- Writ petitions.
- Bail applications.
- Commercial disputes.
- Filing checks.
- Document ingestion.
- OCR.
- Evidence review.

Load skills when relevant.

Do not load every skill's full instructions into every conversation.

Keep general skills separate from practice-specific skills and matter instructions.

Do not create one skill per matter by default.

Skills explain:
- When to use a capability.
- How to select the correct operation.
- Required inputs.
- Expected outputs.
- Workflow sequence.
- Important limitations.
- Approval requirements.
- How to verify results.

Skills are instructions and procedural knowledge.

They are not another implementation of application operations.

---

# PART IX — MCP AND AGENT INTEROPERABILITY

## 34. Standard MCP protocol

Use the standard Model Context Protocol for agent-to-application and external interoperability.

MCP is not:
- The legal application backend.
- The universal internal application API.
- The React/Electron application transport.
- A replacement for the capability layer.

Use the official MCP TypeScript SDK as the default standard protocol implementation unless repository research proves a better compatible option.

Use Effect to manage lifecycle and coordinate MCP operations where appropriate.

Do not force all internal application operations through MCP.

Do not create a private protocol and call it MCP.

## 35. MCP server ownership

The `mvryks` application may expose an MCP server adapter.

Its job is to expose selected application capabilities through standard MCP tools, resources and prompts.

```text
MAVERICK
   |
   v
Pi MCP client extension
   |
   v
Standard MCP protocol
   |
   v
MVRYKS MCP server adapter
   |
   v
Application capability layer
   |
   v
Application services
```

MCP tools must call canonical application capabilities.

Requirements:

- Use canonical capability definitions.
- Reuse input and output schemas.
- Enforce application authorization.
- Identify the requesting actor and service.
- Return structured results.
- Support errors.
- Support long-running job references.
- Avoid duplicate business logic.
- Avoid exposing every capability automatically.
- Use standard transport and protocol behaviour.
- Support appropriate authentication and connection lifecycle.

Initially expose only the capabilities required by the MVP.

Add more as the application grows.

## 36. MCP discovery and progressive disclosure

Do not expose every application capability to every agent by default.

Use the canonical capability catalogue.

Expose a small set of discovery operations, such as:

```text
capabilities.search
capabilities.describe
capabilities.get_help
```

The agent should discover capabilities when required.

For example, when it receives a scanned PDF, it searches for OCR capabilities and discovers:

```text
document.ocr.submit
document.ocr.status
document.ocr.get_result
```

It should not need every document, browser, research and filing tool in its context.

## 37. MCP Apps

Investigate and support MCP Apps where useful.

MCP Apps are an optional extension to MCP that allows an MCP server to provide an interactive UI resource.

They can support:
- Charts.
- Forms.
- Dashboards.
- Multi-step workflows.
- Interactive tool results.
- Progress views.

Use the standard MCP Apps extension and official `ext-apps` SDK where appropriate.

Understand the difference between:

1. An MCP tool that performs an operation.
2. A `ui://` resource that provides its interface.
3. The host that renders that interface.
4. The sandboxed communication bridge.

Use `_meta.ui.resourceUri` and the current specification.

Respect tool visibility:
- Model-visible tools.
- App-visible tools.
- Tools visible to both.

Do not expose app-only tools to the model.

Do not assume every MCP client supports MCP Apps.

Provide a standard text or structured-data fallback.

### MCP Apps versus Maverick's own UI

Do not make MCP Apps the owner of the legal workspace.

Use MCP Apps for portable, server-contributed interactive experiences where interoperability is useful.

Use native React components and Maverick's UI slot registry for the canonical lawyer workspace.

CopilotKit and MCP Apps serve different purposes. Do not combine them into one UI architecture.

---

# PART X — PROGRESSIVE DISCLOSURE AND CODE MODE

## 38. Progressive disclosure for agents

Do not load every capability, tool definition and instruction into every agent prompt.

Use four levels.

### Level 1 — Core system instructions

Keep the system prompt small and stable.

It should explain:

- Maverick's role.
- The application ownership boundary.
- That `mvryks` owns legal data and operations.
- How to discover capabilities.
- How to load skills.
- How to execute capabilities.
- Permission and approval requirements.
- Provenance requirements.
- Error handling.
- Reporting and communication rules.

Do not put the complete application manual into the system prompt.

### Level 2 — Capability discovery

Provide a small number of discovery operations.

Examples:

```text
capabilities.search
capabilities.describe
capabilities.get_help
```

### Level 3 — Skills

Load specialised instructions only when relevant.

### Level 4 — Execution

After discovering a capability and loading relevant instructions, Maverick executes the operation through the approved interface.

The application validates and executes it.

Maverick inspects the result before continuing.

Do not invent tool names, arguments or results.

## 39. Code mode

Evaluate and use Pi's existing Code Mode.

Do not build a second code execution framework unless the existing implementation cannot meet a demonstrated requirement.

Code mode allows the agent to compose multiple capabilities using code rather than requiring a separate model tool for every small operation.

Example:

```ts
const matter = await mvryks.matter.get("123");

const documents = await mvryks.document.list({
  matterId: matter.id
});

const scannedDocuments = documents.filter(
  document => document.needsOcr
);

for (const document of scannedDocuments) {
  await mvryks.document.ocr.submit({
    documentId: document.id
  });
}
```

The code composes existing capabilities.

It does not implement them again.

## 40. Code mode safety

- Use a controlled execution environment.
- Expose only approved application capabilities.
- Enforce permissions on every operation.
- Do not expose raw database access.
- Do not expose unrestricted host filesystem access.
- Do not expose unrestricted shell access.
- Restrict network access.
- Apply execution limits.
- Support cancellation.
- Record execution activity.
- Return structured results.
- Support human approval for sensitive operations.
- Use application transactions when multiple changes must succeed or fail together.

Do not introduce code mode before the capability contract and authorization system are reliable.

Start with read-only operations.

Add controlled write operations later.

Keep ordinary direct tools available during initial testing. Do not immediately force code-only operation.

Do not create a second application SDK with duplicated business logic.

The typed capability client must be a client of the canonical application capabilities.

The CLI remains the universal command-line interface.

Code mode is a way for agents to compose application operations programmatically. It is not a replacement for the CLI.

---

# PART XI — AG-UI AND COPILOTKIT

## 41. AG-UI — agent interaction and streaming

AG-UI connects Maverick's agent execution to the React frontend.

It is not the application API.

It does not own legal data or application capabilities.

Maverick exposes an AG-UI-compatible endpoint.

The frontend receives agent events through AG-UI.

Use standard AG-UI events wherever possible.

Support the applicable event families:

- Run lifecycle.
- User messages.
- Agent messages.
- Incremental text.
- Tool call start.
- Tool call arguments.
- Tool call completion.
- Tool results.
- State updates where appropriate.
- Activity updates.
- Subagent events.
- Errors.
- Interruptions.
- Human approval requests and outcomes.
- Custom events where needed.

The frontend must be able to display:

- What the agent is doing.
- Which capability or tool it is using.
- Tool arguments where appropriate.
- Tool results.
- Success and failure states.
- Subagent activity.
- Current progress.
- Streaming responses.
- Approval requests.

Do not expose private internal reasoning or hidden chain-of-thought.

AG-UI is a communication protocol, not a legal event store.

## 42. Pi-to-AG-UI adapter

Build a dedicated adapter between Pi events and AG-UI events.

Do not assume every Pi event has a direct AG-UI equivalent.

Study Pi App's event mapping as prior art.

Explicitly map and test:

- Run start.
- Run finish.
- Run error.
- Assistant message start.
- Text deltas.
- Assistant message completion.
- Tool execution start.
- Tool arguments.
- Tool execution completion.
- Tool results.
- Abort and interruption.
- Extension notifications.
- Subagent events.
- Human approval interactions.
- Custom activity events.

Preserve correct event ordering.

Do not claim that a tool completed successfully before Pi reports its result.

Do not expose hidden internal reasoning.

If an event has no suitable standard AG-UI equivalent, use an appropriate custom event or a separate typed API.

Document the mapping in code tests rather than maintaining a large duplicate event manual.

## 43. AG-UI recovery

Do not depend on a continuously connected frontend.

Support:

- Frontend disconnection.
- Reconnection.
- Agent run status.
- Controlled cancellation.
- Session recovery.
- Application restart.
- Maverick restart where possible.

Do not rely on an AG-UI connection as the only record of agent activity.

Maverick owns agent sessions and execution state.

`mvryks` owns application jobs and legal operation status.

AG-UI carries live events.

React displays current state.

Test whether event replay or stream resumption is supported by the selected implementation. If not, provide a separate status and history retrieval mechanism.

## 44. CopilotKit — React agent integration

Use CopilotKit to integrate the AG-UI agent experience into React.

CopilotKit may provide:

- Chat interface.
- Streaming responses.
- Tool-call display.
- Agent activity.
- Human-in-the-loop interactions.
- Agent state integration.
- Generative UI.

CopilotKit does not own:

- Application business logic.
- Legal data.
- Persistence.
- Authorization.
- Agent execution.
- Application capabilities.
- The entire Maverick workspace.

Keep Maverick's overall UI under our control.

Use custom React components for:

- Matter workspace.
- Document editor.
- Research results.
- Evidence review.
- Chronology.
- Drafting.
- Approval screens.
- Legal document comparison.
- Matter activity.
- Dashboards.
- Custom extension tabs.

Use approved components for generative UI.

Do not allow arbitrary model-generated JavaScript to execute in the privileged React application.

CopilotKit is the agent interaction layer, not the owner of the entire application UI.

---

# PART XII — ELECTRON AND REACT

## 45. Electron

Electron is the desktop shell.

It manages:

- Desktop startup.
- Connection to the application service.
- Secure IPC.
- Desktop-specific functionality.
- Frontend-to-backend connections.
- Graceful application shutdown.

`mvryks` owns the lifecycle of Maverick and application workers.

Electron must not implement application capabilities.

Electron must not duplicate backend process supervision.

Do not make the architecture depend on Electron-specific utility processes if `mvryks` can supervise the required processes itself.

## 46. React communication paths

React uses two distinct paths.

### Application path

```text
React
   |
   v
Electron IPC or typed application transport
   |
   v
mvryks application service
   |
   v
Application capability layer
```

This handles legal application operations.

Use typed requests and responses.

### Agent path

```text
React + CopilotKit
   |
   v
AG-UI
   |
   v
Maverick
   |
   v
Pi SDK
```

This handles prompts, agent responses, streaming, tool activity and agent lifecycle.

Maverick accesses legal capabilities through MCP or another explicitly approved typed application interface.

Do not make React use MCP for ordinary application operations.

Do not make React spawn CLI commands for ordinary desktop operations.

The CLI and React are different interfaces to the same application capabilities.

---

# PART XIII — JOBS, WORKERS AND RECOVERY

## 47. Long-running operations

Capabilities such as OCR, browser automation, indexing and document conversion may take a long time.

The application must support asynchronous jobs.

Example:

```bash
mvryks document ocr submit --document 123
```

Result:

```json
{
  "jobId": "job-456",
  "status": "queued"
}
```

Then:

```bash
mvryks jobs get job-456
mvryks jobs cancel job-456
mvryks jobs result job-456
```

The exact command format must follow existing conventions.

The application must provide:

- Job identity.
- Status.
- Progress where available.
- Result references.
- Errors.
- Cancellation.
- Retry policy where safe.
- Audit information.
- Ownership.
- Permissions.

Use Effect TS to coordinate jobs and workers.

Use separate processes for capabilities that require process isolation.

The main application service remains responsible for job lifecycle and application authority.

Do not allow worker processes to create independent legal records or bypass authorization.

## 48. Worker examples

Potential workers include:

- OCR.
- PDF processing.
- Document conversion.
- Browser automation.
- Indexing.
- Heavy document extraction.
- External native applications.

A worker performs specialised work.

`mvryks` owns:
- Job identity.
- Permissions.
- Inputs.
- Outputs.
- Provenance.
- Status.
- Cancellation.
- Retry policy.
- Audit history.

Workers must not become independent application backends.

## 49. Recovery and reconnection

Support:

- Frontend disconnection.
- Frontend reconnection.
- Application restart.
- Maverick restart.
- Worker restart.
- Long-running job recovery.
- Current job status.
- Agent session recovery.
- Agent run status.
- Controlled cancellation.
- Graceful shutdown.

Ownership:

- `mvryks` owns application jobs and legal operation status.
- Workers own temporary execution state.
- Maverick owns agent sessions and agent execution state.
- AG-UI carries live events.
- React displays current state.

Do not duplicate legal application state inside Maverick.

---

# PART XIV — LOCAL-FIRST, WINDOWS AND LAN

## 50. Local-first operation

Preserve local-first and offline-first operation.

The initial implementation should work on one Windows computer without requiring:

- A cloud service.
- Docker.
- A remote database.
- A continuously running internet connection.

Prefer existing SQLite persistence unless there is a demonstrated need to change it.

Do not introduce another database without a clear requirement.

Do not introduce distributed infrastructure prematurely.

## 51. Installed application packaging

Maverick must work as an installed Windows application.

The lawyer must not have to run the application from a source repository.

Bundle:

- `mvryks` application runtime.
- Maverick runtime.
- Pi SDK and required runtime dependencies.
- Default Maverick packages.
- Default skills.
- Default extensions.
- Required native dependencies.
- React frontend.
- Application assets.

Keep user-specific settings and sessions in the user's application-data directory.

Keep the Matter workspace in a user-selected location.

Do not depend on a `.maverick` directory existing in the installed application's working directory.

Do not store machine-specific paths, credentials or private user settings in a shared Matter workspace.

The package must work after installation without a source checkout.

## 52. LAN and shared workspace readiness

The architecture must support future lawyer and munshi collaboration over a local network.

The initial implementation can focus on one computer.

Do not create architectural assumptions that prevent LAN deployment.

Intended future model:

```text
LAWYER COMPUTER
  |
  +-- mvryks application service
  |
  +-- Maverick agent runtime
  |
  +-- Shared application data
  |
  +-- Workers


MUNSHI COMPUTER
  |
  +-- Electron / React
  |
  +-- mvryks CLI
  |
  +-- Connects to lawyer's mvryks service
```

The application must authenticate clients and enforce role-based permissions.

Do not expose the application service directly to an untrusted network.

Keep transport, identity and authorization boundaries explicit.

Do not implement distributed multi-user complexity prematurely.

First establish the local architecture and a working same-machine vertical slice.

Then prove a simple two-Windows-PC shared-workspace workflow.

---

# PART XV — SECURITY AND AUTHORITY

## 53. Security requirements

All interfaces and execution environments must follow application authority.

Requirements:

- No direct database writes from Maverick.
- No direct legal database writes from React.
- No worker bypass of application authorization.
- No unrestricted code execution.
- No unrestricted shell access.
- No unrestricted filesystem access.
- No implicit approval for sensitive legal operations.
- No agent assumption that a tool call succeeded without confirmation.
- Sensitive operations must have appropriate audit records.
- Every operation must execute under an identifiable actor or service identity.
- Every matter access must be checked.
- Every tool call must use an authorised capability.
- Every approval must be recorded by the application.
- Extension permissions must be explicit.
- Package installation and activation must be controlled.

The application must enforce permissions independently of agent instructions.

A system prompt is not a security boundary.

A working directory is not a security boundary.

A TypeScript type is not a security boundary.

A successful tool call is not proof that an application operation was authorised.

The application must validate the actual request at runtime.

## 54. Actor identity

Support explicit actor identity.

At minimum, distinguish:

- Lawyer.
- Munshi or legal assistant.
- Agent.
- Application service.
- Worker.

A munshi must not inherit lawyer-only permissions.

An agent must not inherit unrestricted permissions from the person who started it.

Every operation must carry an identifiable actor or service identity.

The application decides what that identity may do.

---

# PART XVI — IMPLEMENTATION STAGES

## 55. Implementation rules

Do not implement the entire architecture in one change.

Use narrow, testable slices.

Before each stage:
- Inspect the relevant code.
- Identify the current owner.
- Identify the actual gap.
- State the intended change.
- Identify affected contracts.
- Identify tests.

After each stage:
- Run tests.
- Run type checking.
- Run linting and architecture checks.
- Verify the real process boundary where applicable.
- Report implemented features separately from planned features.

Do not introduce new architecture merely to satisfy a theoretical future requirement.

Do not rewrite working code without evidence.

### Stage 0 — Repository and reference audit

Complete the research and inspection described in Part II.

Produce the architecture map, feature audit and first-slice recommendation.

Do not make broad code changes.

### Stage 1 — Establish `mvryks` as the application owner

- Identify canonical services.
- Establish the application capability boundary.
- Ensure `mvryks` can run as a long-lived service.
- Establish Effect TS application composition.
- Preserve existing domain models.
- Preserve existing persistence.
- Identify worker ownership.
- Remove duplicated application authority where proven necessary.

### Stage 2 — Establish the one public CLI

- Ensure every application capability has a CLI command.
- Add reliable JSON input and output.
- Add predictable errors and exit codes.
- Add command and capability discovery.
- Add job status and cancellation commands.
- Add the `mvryks agent` command namespace.
- Ensure the CLI can operate without Electron.
- Ensure the CLI calls canonical services.

Do not make the CLI the owner of business logic.

### Stage 3 — Establish canonical contracts and capability catalogue

- Define canonical capability metadata.
- Define input and output schemas.
- Define errors.
- Define permissions.
- Define approvals.
- Link capabilities to CLI commands.
- Provide search and describe operations.
- Establish schema generation or adapters for other interfaces.

Prove that the same capability contract is used by the CLI and application API.

### Stage 4 — Establish the typed application transport

- Define the application request/response contract.
- Define authentication and actor identity.
- Define error mapping.
- Define cancellation and timeout behaviour.
- Connect React and Electron through the typed interface.
- Ensure the interface calls canonical application services.
- Avoid subprocess-per-operation CLI calls.

### Stage 5 — Establish the Maverick process and Pi SDK integration

- Build Maverick as a separate TypeScript process.
- Embed Pi SDK.
- Pin the Pi SDK version.
- Use `DefaultResourceLoader`.
- Load bundled default resources.
- Register the required Pi built-in extensions.
- Enable MCP, code mode and tool search as appropriate.
- Create and resume sessions.
- Support explicit actor identity.
- Select the matter working directory.
- Load matter `AGENTS.md`.
- Keep Pi's normal session and context mechanisms.

Do not implement agent roles, complex delegation or a custom package manager before basic session execution works.

### Stage 6 — Establish the Maverick runtime control contract

Define and test:

- Runtime health.
- Start and stop.
- Session creation.
- Session resume.
- Session listing.
- Session branching.
- Run submission.
- Steering.
- Follow-up.
- Abort.
- Cancellation.
- Run status.
- Session disposal.

Expose the required operations through the single `mvryks` CLI.

Do not expose a separate public Maverick CLI.

### Stage 7 — Establish matter context and isolation

- Implement `matter.get_context`.
- Identify the actor.
- Verify matter access.
- Set the correct working directory.
- Load matter instructions.
- Inject structured context through Pi's supported mechanism.
- Verify matter isolation.
- Verify session-to-matter association.
- Verify source references.

### Stage 8 — Establish document capabilities

- List authorised documents.
- Read documents.
- Search documents.
- Preserve original files.
- Maintain document identity and provenance.
- Expose document operations through CLI.
- Expose selected operations to Maverick through MCP.

Do not give Pi direct access to the legal database.

### Stage 9 — Establish standard MCP interoperability

- Use the official MCP TypeScript SDK unless Stage 0 establishes a better compatible option.
- Implement the `mvryks` MCP adapter.
- Expose selected canonical capabilities.
- Reuse capability schemas.
- Enforce application permissions.
- Support structured results and errors.
- Support long-running job references.
- Test with an independent MCP client.
- Test MCP connection and shutdown.
- Verify current protocol compatibility.

Investigate MCP Apps separately.

Do not make MCP the application API.

### Stage 10 — Establish progressive disclosure and skills

- Keep the system prompt small.
- Add capability discovery.
- Add on-demand skills.
- Add prompt templates.
- Add matter instructions.
- Add role-specific agent instructions.
- Expose selected capabilities through MCP.
- Do not expose everything by default.

### Stage 11 — Establish controlled code mode

Only after the capability and security boundaries are stable.

- Enable Pi's existing code mode.
- Provide an approved typed capability client.
- Restrict execution.
- Enforce authorization.
- Add execution limits.
- Add cancellation.
- Record execution activity.
- Test multi-capability workflows.
- Start read-only.
- Add controlled writes only after approval gates work.

### Stage 12 — Establish worker coordination

Start with one resource-heavy capability, such as OCR.

- Implement the application capability.
- Implement its worker.
- Coordinate it through Effect TS.
- Expose it through the CLI.
- Support job status.
- Support cancellation.
- Test worker failure and recovery.
- Test application restart.

Then apply the same pattern to other specialised workers.

### Stage 13 — Establish AG-UI and CopilotKit

- Build the Pi-to-AG-UI adapter.
- Connect Maverick to React through AG-UI.
- Use CopilotKit for agent interaction.
- Stream messages, tools and results.
- Display tool activity.
- Support interruption.
- Support reconnection and status recovery.
- Keep application operations on the application path.
- Keep the canonical legal workspace in custom React components.

### Stage 14 — Establish Maverick package management and UI extensions

- Define a canonical package manifest.
- Bundle official default packages.
- Load official packages automatically.
- Register Pi contributions.
- Register React UI contributions.
- Add approved UI slots.
- Add package validation.
- Add versioning.
- Add enable and disable operations.
- Add controlled installation and removal.
- Enforce extension permissions.
- Test removal without damage to legal records.

### Stage 15 — Windows packaging and LAN verification

- Bundle the application and runtime.
- Keep user data outside the installation directory.
- Keep the Matter workspace user-selected.
- Test installation on a clean Windows machine.
- Test operation without a source repository.
- Test process restart.
- Test local offline operation.
- Test a lawyer and munshi using two Windows PCs over the same LAN.
- Verify actor identity and permissions.

Do not implement every stage in one change.

---

# PART XVII — REQUIRED ARCHITECTURE TESTS

## 56. Application ownership tests

At minimum:

1. Every capability has one implementation.
2. Every capability has a CLI operation.
3. CLI calls the canonical capability implementation.
4. MCP calls the canonical capability implementation.
5. Electron does not implement legal business rules.
6. React does not access persistence directly.
7. Workers cannot bypass application authorization.
8. Maverick cannot write directly to legal persistence.
9. Skills do not duplicate application implementations.
10. Code mode cannot bypass application permissions.
11. AG-UI does not implement legal application operations.
12. CopilotKit does not own application logic.
13. Long-running jobs can be inspected and cancelled.
14. Worker failures do not crash the main application unnecessarily.
15. Frontend disconnection does not destroy an active application job.
16. Agent runs can recover from frontend disconnection.
17. Application restart and shutdown are controlled.

## 57. Pi harness tests

Verify:

1. Pi SDK is embedded in the Maverick process.
2. No Pi CLI process is started for normal agent execution.
3. Sessions can be created.
4. Sessions can be resumed.
5. Sessions can be forked where supported.
6. Sessions use the correct matter working directory.
7. Context files load correctly.
8. Skills load when needed.
9. Prompt templates work.
10. Model selection works.
11. Credentials load from the correct user-data location.
12. Built-in tools are available as intended.
13. MCP extension is loaded.
14. Code mode is loaded and active.
15. Tool search is loaded and active.
16. Extension ordering is deterministic.
17. Extension shutdown and cleanup work.
18. Resource reload behaves correctly.
19. Agent cancellation works.
20. The installed package works without a source repository.

## 58. Matter isolation and legal security tests

Verify:

1. Two matters cannot leak context or documents into each other.
2. A munshi cannot perform lawyer-only operations.
3. Matter instructions load from the correct folder.
4. Sessions resume under the correct matter and actor.
5. Extracted facts retain source references.
6. Original documents remain unchanged.
7. Code mode cannot bypass permissions.
8. Approval gates work.
9. An agent cannot write directly to legal persistence.
10. A package cannot bypass application authorization.
11. A worker cannot bypass application authorization.
12. Cross-matter access requires explicit permission.

## 59. Process and interface tests

Verify:

1. `mvryks` can run without Electron.
2. `mvryks` starts and supervises Maverick.
3. Maverick failure does not crash `mvryks`.
4. Worker failure does not unnecessarily crash `mvryks`.
5. The single public CLI can inspect agent runtime status.
6. React uses the typed application transport.
7. React uses AG-UI for agent events.
8. Electron does not create a duplicate supervisor.
9. MCP interoperability works with an independent MCP client.
10. MCP Apps have a safe fallback when unsupported.
11. AG-UI event ordering and semantics are correct.
12. Frontend disconnection does not lose canonical application state.
13. Application restart and shutdown are controlled.
14. The application works after installation.
15. Lawyer and munshi can complete the first shared-workspace workflow on two Windows PCs over the same LAN.

Test real process-to-process communication.

Do not rely only on mocked service calls.

Do not treat successful compilation as proof of architectural correctness.

---

# PART XVIII — DOCUMENTATION AND ENGINEERING RULES

## 60. Documentation ownership

Documentation must have clear ownership.

One kind of truth must have one canonical owner.

Do not create duplicate:
- Roadmaps.
- Architecture documents.
- Capability catalogues.
- Status documents.
- Implementation inventories.
- Package inventories.

Prefer:
- Executable contracts.
- Typed schemas.
- Architecture tests.
- CLI help.
- Package manifests.
- Source code.

Documentation should explain decisions and boundaries, not duplicate implementation details.

## 61. Engineering constraints

- Preserve the existing TypeScript architecture where sound.
- Preserve Effect TS for application coordination.
- Preserve separate `mvryks` and Maverick processes.
- Preserve local-first operation.
- Prefer SQLite and existing persistence unless there is demonstrated need to change.
- Use Pi SDK as the complete agent harness.
- Do not introduce another agent runtime without a demonstrated need.
- Do not rebuild Pi features unnecessarily.
- Do not make MCP the universal application protocol.
- Do not make AG-UI the application API.
- Do not make CopilotKit the owner of the entire UI.
- Do not make the CLI the owner of business logic.
- Do not put every capability in the system prompt.
- Do not expose every capability to every agent by default.
- Do not introduce code execution before permissions are enforced.
- Do not create unnecessary abstractions.
- Do not create duplicate documentation for the same source of truth.
- Do not introduce another database without demonstrated need.
- Do not make a broad rewrite.
- Do not change working architecture without evidence.

Prefer small coherent changes.

Prefer architecture tests, typed contracts and executable interfaces over documentation-only rules.

---

# PART XIX — COMPLETION REPORT

## 62. Required completion report

When a stage or implementation task is complete, report:

1. Existing architecture and identified problems.
2. Final process ownership.
3. Application capability architecture.
4. Long-lived service implementation.
5. Effect TS composition and package choices.
6. CLI command coverage.
7. Capability catalogue.
8. Typed application contracts.
9. MCP adapter and protocol version.
10. MCP Apps status, if implemented.
11. Electron and React integration.
12. Maverick runtime integration.
13. Pi SDK version and features used.
14. Pi CLI features reproduced through SDK configuration.
15. Pi extensions and packages loaded.
16. Skills and progressive disclosure.
17. Code mode status.
18. AG-UI integration and event mapping.
19. CopilotKit integration.
20. Worker coordination.
21. Files changed.
22. Tests executed and results.
23. Remaining limitations.
24. What remains unverified.

Separate:
- Implemented features.
- Partially implemented features.
- Planned features.
- Unverified features.

Do not claim that a boundary is enforced if it only exists in documentation.

Do not report a capability as complete unless its implementation, CLI operation and tests work.

Do not report an agent feature as complete merely because the agent can answer a question.

---

# FINAL ARCHITECTURAL ACCEPTANCE CRITERIA

**One legal application. One application backend. One public CLI. One capability implementation. One legal authority. One separate agent runtime. Multiple typed interfaces.**

`mvryks` owns the legal application.

Effect TS coordinates application services, jobs and workers.

The `mvryks` CLI is the first interface for every application capability and the only public CLI.

Maverick is a separate agent runtime built on the Pi SDK.

Pi supplies the agent engine, sessions, tools, context, skills, extensions and harness capabilities.

Maverick configures the SDK to load the required Pi features, including code mode, tool search and MCP.

Maverick owns agent execution and its own package integration.

Maverick does not own legal records or legal permissions.

MCP exposes selected application capabilities through a standard protocol.

MCP Apps may provide portable interactive tool interfaces where useful.

Skills teach agents when and how to use capabilities.

Code mode lets agents compose capabilities through a controlled typed interface.

AG-UI streams agent activity.

CopilotKit integrates agent interaction into React.

Electron provides the desktop shell and secure communication.

React provides the user interface.

Workers perform specialised operations under application authority.

Every capability has one owner and one implementation.

Every interface uses the correct canonical contract.

The architecture must remain simple enough to understand, test, extend and operate.

**Final instruction: Inspect first. Verify the Pi SDK and Effect versions. Study the reference implementations. Report the real gaps. Implement one narrow vertical slice at a time. Do not perform a broad rewrite or invent a second application backend.**
