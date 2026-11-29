import {
  type CapabilitySummary,
  listCapabilities
} from "../capabilities/catalogue.ts"

export type CapabilityMetadata = CapabilitySummary

export const CAPABILITY_REGISTRY: ReadonlyArray<CapabilityMetadata> = listCapabilities()
