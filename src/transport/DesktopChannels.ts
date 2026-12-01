/**
 * Desktop IPC projection.
 *
 * Capability channels are generated from the capability contract (one writer).
 * Only the agent runtime channels, which are not capabilities, are maintained here.
 */
import {
  CAPABILITY_CHANNEL_MAP,
  CAPABILITY_DESKTOP_CHANNELS
} from "./desktop-channels.generated.ts"

/** Runtime control channels backed by agent endpoints, not capabilities. */
export const AGENT_DESKTOP_CHANNELS = [
  "mvryks:maverick:start",
  "mvryks:maverick:prompt",
  "mvryks:agent:submitRun",
  "mvryks:agent:abortRun",
  "mvryks:maverick:abort",
  "mvryks:maverick:newSession",
  "mvryks:maverick:state",
  "mvryks:maverick:stop"
] as const

export { CAPABILITY_CHANNEL_MAP }

export const desktopChannels = [
  ...CAPABILITY_DESKTOP_CHANNELS,
  ...AGENT_DESKTOP_CHANNELS
] as const

export type DesktopChannel = (typeof desktopChannels)[number]

export type CapabilityDesktopChannel = keyof typeof CAPABILITY_CHANNEL_MAP

export const isCapabilityDesktopChannel = (channel: DesktopChannel): channel is CapabilityDesktopChannel =>
  Object.prototype.hasOwnProperty.call(CAPABILITY_CHANNEL_MAP, channel)
