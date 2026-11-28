#!/usr/bin/env node
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as os from "node:os"
import * as path from "node:path"
import { runServiceDaemon } from "./Server.ts"

const parsePort = (raw: string | undefined): number => {
  if (!raw || raw.trim().length === 0) return 0
  const parsed = Number.parseInt(raw.trim(), 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

const dbPath = process.env.MVRYKS_DB?.trim() || path.join(os.homedir(), ".mvryks", "mvryks.db")
const port = parsePort(process.env.MVRYKS_PORT)
const runtimeFile = process.env.MVRYKS_RUNTIME_FILE?.trim()
const token = process.env.MVRYKS_SERVICE_TOKEN?.trim()
const maverickCliPath = process.env.MVRYKS_MAVERICK_CLI?.trim()

runServiceDaemon({
  dbPath,
  port,
  ...(runtimeFile ? { runtimeFile } : {}),
  ...(token ? { token } : {}),
  ...(maverickCliPath ? { maverickCliPath } : {})
}).pipe(NodeRuntime.runMain)
