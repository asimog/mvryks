import type { MvryksBridge } from "../../shared/ipc"
import {
  capabilityCommand,
  capabilityEmptyCommand,
  type CapabilityCommandName
} from "./commands"

export interface DesktopCommands {
  readonly call: <Output = unknown>(name: CapabilityCommandName, input?: unknown) => Promise<Output>
  readonly empty: <Output = unknown>(name: CapabilityCommandName) => Promise<Output>
}

export const createDesktopCommands = (bridge: MvryksBridge): DesktopCommands => ({
  call: async <Output = unknown>(name: CapabilityCommandName, input?: unknown) => {
    if (input === undefined) {
      return await capabilityEmptyCommand<Output>(bridge, name)()
    }
    return await capabilityCommand<unknown, Output>(bridge, name)(input)
  },
  empty: <Output = unknown>(name: CapabilityCommandName) => capabilityEmptyCommand<Output>(bridge, name)()
})