/** Generated capability domain: Capability Discovery. */
import { defineExecutable } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { CapabilitiesListInputSchema, GenericArrayOutputSchema, CapabilitiesSearchInputSchema, CapabilitiesDescribeInputSchema, CapabilityDescriptorOutputSchema } from "../schemas.ts";
import { listCapabilities, searchCapabilities, describeCapabilityEffect } from "../capability-registry.ts";
import * as Effect from "effect/Effect";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Capability Discovery
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "capabilities.list",
      category: "capabilities",
      description: "List available mvryks capabilities",
      inputSchema: CapabilitiesListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks capabilities list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      Effect.sync(() =>
        listCapabilities({
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(actor ? { actorRole: actor.role } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "capabilities.search",
      category: "capabilities",
      description: "Search capabilities by keyword",
      inputSchema: CapabilitiesSearchInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks capabilities search",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      Effect.sync(() =>
        searchCapabilities(input.query, actor ? { actorRole: actor.role } : undefined)
      )
  ),
  defineExecutable(
    {
      name: "capabilities.describe",
      category: "capabilities",
      description: "Describe a single capability, permissions, and Draft 2020-12 / Draft-07 JSON Schemas",
      inputSchema: CapabilitiesDescribeInputSchema,
      outputSchema: CapabilityDescriptorOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks capabilities describe",
      mcpExposedByDefault: false
    },
    ({ input, actor }) => describeCapabilityEffect(input.name, actor)
  ),





];
