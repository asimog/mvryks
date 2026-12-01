import {
  CAPABILITY_CHANNEL_MAP,
  CAPABILITY_DESKTOP_CHANNELS
} from "../../../src/transport/desktop-channels.generated.ts"
import {
  AGENT_DESKTOP_CHANNELS,
  type CapabilityDesktopChannel,
  type DesktopChannel
} from "../../../src/transport/DesktopChannels.ts"

export {
  AGENT_DESKTOP_CHANNELS,
  CAPABILITY_CHANNEL_MAP,
  CAPABILITY_DESKTOP_CHANNELS,
  type CapabilityDesktopChannel,
  type DesktopChannel
}

export type DesktopCapabilityName = (typeof CAPABILITY_CHANNEL_MAP)[CapabilityDesktopChannel]["capability"]

const CHANNEL_BY_CAPABILITY = Object.fromEntries(
  Object.entries(CAPABILITY_CHANNEL_MAP).map(([channel, meta]) => [meta.capability, channel])
) as Readonly<Record<DesktopCapabilityName, CapabilityDesktopChannel>>

export function capabilityChannel<TName extends DesktopCapabilityName>(capability: TName): CapabilityDesktopChannel {
  return CHANNEL_BY_CAPABILITY[capability]
}

export const AGENT_CHANNELS = {
  start: AGENT_DESKTOP_CHANNELS[0],
  prompt: AGENT_DESKTOP_CHANNELS[1],
  submitRun: AGENT_DESKTOP_CHANNELS[2],
  abortRun: AGENT_DESKTOP_CHANNELS[3],
  abort: AGENT_DESKTOP_CHANNELS[4],
  newSession: AGENT_DESKTOP_CHANNELS[5],
  state: AGENT_DESKTOP_CHANNELS[6],
  stop: AGENT_DESKTOP_CHANNELS[7]
} as const
