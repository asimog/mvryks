import type { ReactNode } from "react"

export interface ConversationCardAction {
  readonly id: string
  readonly label: string
  readonly capability: string
  readonly payload?: unknown
  readonly requiresApproval?: boolean
}

export interface ConversationCard {
  readonly id: string
  readonly feature: string
  readonly kind: string
  readonly payload: unknown
  readonly actions: ReadonlyArray<ConversationCardAction>
  readonly deepLink?: string
}

export type CardRenderer = (card: ConversationCard) => ReactNode

export interface CardRegistry {
  readonly register: (kind: string, renderer: CardRenderer) => void
  readonly render: (card: ConversationCard, fallback?: CardRenderer) => ReactNode
  readonly kinds: () => ReadonlyArray<string>
}

export function createCardRegistry(): CardRegistry {
  const renderers = new Map<string, CardRenderer>()

  return {
    register: (kind, renderer) => {
      renderers.set(kind, renderer)
    },
    render: (card, fallback) => {
      const renderer = renderers.get(card.kind)
      if (renderer) return renderer(card)
      if (fallback) return fallback(card)
      return null
    },
    kinds: () => [...renderers.keys()]
  }
}
