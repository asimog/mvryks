import { _electron as electron, expect, test } from "@playwright/test"
import * as fs from "node:fs"
import { createRequire } from "node:module"
import * as os from "node:os"
import * as path from "node:path"

test("boots, initializes a temp workspace, and screenshots home", async ({ browserName: _browserName }, testInfo) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-e2e-"))
  const dbPath = path.join(tempDir, "mvryks.db")
  const runtimeFile = path.join(tempDir, "runtime.json")
  const workspaceRoot = path.join(tempDir, "workspace")
  const require = createRequire(import.meta.url)
  const electronPath = require("electron") as string

  const app = await electron.launch({
    executablePath: electronPath,
    args: [path.resolve("apps/desktop")],
    env: {
      ...process.env,
      MVRYKS_DB: dbPath,
      MVRYKS_RUNTIME_FILE: runtimeFile
    }
  })

  try {
    const window = await app.firstWindow()
    const pageErrors: Array<string> = []
    const consoleErrors: Array<string> = []
    window.on("pageerror", (error) => pageErrors.push(error.message))
    window.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text())
    })

    await window.waitForLoadState("domcontentloaded")
    const initButton = window.getByRole("button", { name: "Initialize" })
    const homeText = window.getByText("What would you like to work on?")
    await initButton.or(homeText).first().waitFor({ state: "visible", timeout: 120_000 })

    if (await initButton.isVisible()) {
      await window.getByLabel("Firm name").fill("E2E Chambers")
      await window.getByLabel("Workspace root").fill(workspaceRoot)
      await window.getByLabel("Owner name").fill("E2E Owner")
      await initButton.click()
    }

    await expect(homeText).toBeVisible({ timeout: 120_000 })

    const screenshot = testInfo.outputPath("home.png")
    fs.mkdirSync(path.dirname(screenshot), { recursive: true })
    await window.screenshot({ path: screenshot })
    await testInfo.attach("home", { path: screenshot, contentType: "image/png" })
    if (consoleErrors.length > 0) {
      await testInfo.attach("console-errors", { body: consoleErrors.join("\n"), contentType: "text/plain" })
    }
    expect(pageErrors).toEqual([])
  } finally {
    await app.close().catch(() => undefined)
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})
