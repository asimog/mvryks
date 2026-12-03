import type { ComponentType } from "react"
import type { ConversationCard } from "./cards.ts"

export interface DesktopTabContribution {
  readonly id: string
  readonly label: string
  readonly component: string
  readonly area?: string
  readonly order?: number
}

export interface DesktopCardContribution {
  readonly kind: string
  readonly component: string
}

export interface DesktopNavItemContribution {
  readonly id: string
  readonly label: string
  readonly area: string
  readonly order?: number
  readonly short?: string
}

export interface DesktopFeatureContribution {
  readonly id: string
  readonly tabs?: ReadonlyArray<DesktopTabContribution>
  readonly cards?: ReadonlyArray<DesktopCardContribution>
  readonly navItems?: ReadonlyArray<DesktopNavItemContribution>
  readonly commands?: ReadonlyArray<string>
}

export interface FeatureTabProps {
  readonly tabId: string
  readonly label: string
}

export interface FeatureCardProps {
  readonly card: ConversationCard
}

export type FeatureTabComponent = ComponentType<FeatureTabProps>
export type FeatureCardComponent = ComponentType<FeatureCardProps>
