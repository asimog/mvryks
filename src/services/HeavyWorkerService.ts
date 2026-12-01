import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { spawn } from "node:child_process"
import { StorageError } from "../domain/errors.ts"

export type HeavyWorkerKind = "echo" | "crash" | "sleep"

export interface HeavyWorkerResult {
  readonly kind: HeavyWorkerKind
  readonly exitCode: number | null
  readonly stdout: string
  readonly stderr: string
  readonly timedOut: boolean
  readonly durationMs: number
}

const workerScript = (kind: HeavyWorkerKind): string => {
  switch (kind) {
    case "echo":
      return 'process.stdout.write(JSON.stringify({ok:true,pid:process.pid}))'
    case "crash":
      return 'process.stderr.write("intentional worker crash"); process.exit(3)'
    case "sleep":
      return "setTimeout(() => process.stdout.write('done'), 60_000)"
  }
}

/**
 * Runs crash-prone document/OCR-style work outside the mvryks process. The caller wraps this in
 * JobService so a worker crash or timeout is recorded as a failed job, never a daemon crash.
 */
export class HeavyWorkerService extends Context.Service<
  HeavyWorkerService,
  {
    readonly run: (input: {
      readonly kind: HeavyWorkerKind
      readonly timeoutMs?: number
    }) => Effect.Effect<HeavyWorkerResult, StorageError>
  }
>()("mvryks/HeavyWorkerService") {
  static readonly layer: Layer.Layer<HeavyWorkerService> = Layer.succeed(HeavyWorkerService, {
    run: (input) =>
      Effect.tryPromise({
        try: () =>
          new Promise<HeavyWorkerResult>((resolve, reject) => {
            const startedAt = Date.now()
            const timeoutMs = Math.max(50, input.timeoutMs ?? 10_000)
            const child = spawn(process.execPath, ["-e", workerScript(input.kind)], {
              stdio: ["ignore", "pipe", "pipe"],
              windowsHide: true
            })
            let stdout = ""
            let stderr = ""
            let timedOut = false
            const timer = setTimeout(() => {
              timedOut = true
              child.kill("SIGKILL")
            }, timeoutMs)
            child.stdout?.on("data", (chunk) => {
              stdout += String(chunk)
            })
            child.stderr?.on("data", (chunk) => {
              stderr += String(chunk)
            })
            child.once("error", (err) => {
              clearTimeout(timer)
              reject(err)
            })
            child.once("exit", (code) => {
              clearTimeout(timer)
              resolve({
                kind: input.kind,
                exitCode: code,
                stdout,
                stderr,
                timedOut,
                durationMs: Date.now() - startedAt
              })
            })
          }),
        catch: (err) =>
          new StorageError({
            operation: "HeavyWorkerService.run",
            detail: err instanceof Error ? err.message : String(err)
          })
      })
  })
}
