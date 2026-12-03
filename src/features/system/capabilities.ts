import { defineRuntime } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { serviceStartContract, serviceStatusContract, serviceStopContract, systemStatusContract } from "./contract.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineRuntime(serviceStartContract),
  defineRuntime(serviceStatusContract),
  defineRuntime(serviceStopContract),
  defineRuntime(systemStatusContract),
]

