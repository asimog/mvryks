import { createContext, createElement, useContext, type ReactNode } from "react"

export interface ClientTransport {
  readonly invoke: (channel: string, payload?: unknown) => Promise<unknown>
}

export function defineCommand<TChannel extends string, TInput, TOutput>(
  transport: ClientTransport,
  channel: TChannel
): (input: TInput) => Promise<TOutput> {
  return async (input: TInput) => (await transport.invoke(channel, input)) as TOutput
}

export function defineEmptyCommand<TChannel extends string, TOutput>(
  transport: ClientTransport,
  channel: TChannel
): () => Promise<TOutput> {
  return async () => (await transport.invoke(channel)) as TOutput
}

export function createClientContext<TClient>() {
  const Context = createContext<TClient | null>(null)

  function Provider(props: { readonly client: TClient; readonly children: ReactNode }) {
    return createElement(Context.Provider, { value: props.client }, props.children)
  }

  function useClient(): TClient {
    const client = useContext(Context)
    if (!client) {
      throw new Error("ClientProvider is missing above this component")
    }
    return client
  }

  return { Provider, useClient } as const
}
