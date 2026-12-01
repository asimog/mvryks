#!/usr/bin/env node
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeStdio from "@effect/platform-node/NodeStdio"
import * as Layer from "effect/Layer"
import * as McpServer from "effect/ai/McpServer"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { makeAppLayer } from "../services/AppLayer.ts"
import { makeMvryksMcpRegistrations, MVRYKS_MCP_PROTOCOLS } from "./server.ts"

const dbPath = process.env.MVRYKS_DB || path.join(os.homedir(), ".mvryks", "mvryks.db")
const actorHandle = process.env.MVRYKS_ACTOR?.trim()
if (!actorHandle) {
  console.error(
    "mvryks MCP: MVRYKS_ACTOR is required. The stdio server will not default to owner authority."
  )
  process.exit(1)
}
const envAssignmentId = process.env.MVRYKS_ASSIGNMENT_ID?.trim() || undefined

fs.mkdirSync(path.dirname(dbPath), { recursive: true })

const appLayer = makeAppLayer(dbPath)
const registrations = makeMvryksMcpRegistrations(actorHandle, undefined, {
  ...(envAssignmentId !== undefined ? { envAssignmentId } : {}),
  restrictUnscopedByDefault: process.env.MVRYKS_MCP_RESTRICT_UNSCOPED !== "0"
}).pipe(Layer.provide(appLayer))

const serverLayer = McpServer.layerStdio({
  name: "mvryks",
  version: "0.1.0",
  instructions:
    "mvryks legal workspace MCP server. All operations execute under the configured human actor's authority and Matter assignments.",
  protocols: MVRYKS_MCP_PROTOCOLS,
  registrations
}).pipe(Layer.provide(NodeStdio.layer))

Layer.launch(serverLayer).pipe(NodeRuntime.runMain)
