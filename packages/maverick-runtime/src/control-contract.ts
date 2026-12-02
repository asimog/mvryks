/**
 * Declarative TypeBox schemas and route table for the Maverick Runtime Control Server.
 * Mirrors `src/runtime/contract.ts` without introducing Effect TS into Maverick.
 */

import { Type, type Static, type TSchema } from "typebox";
import { Value } from "typebox/value";

export const ActorRoleSchema = Type.Union([Type.Literal("owner"), Type.Literal("staff")]);
export const McpExposureSchema = Type.Union([
  Type.Literal("codemode"),
  Type.Literal("deferred"),
  Type.Literal("direct"),
]);
export const StreamingBehaviorSchema = Type.Union([
  Type.Literal("steer"),
  Type.Literal("followUp"),
]);

export const SkillDescriptorSchema = Type.Object({
  name: Type.String({ minLength: 1 }),
  description: Type.String(),
  location: Type.String(),
});

export const ClarificationSchema = Type.Object({
  question: Type.String(),
  reason: Type.String(),
});

export const AssembledContextSchema = Type.Object({
  profileId: Type.Optional(Type.String()),
  instructions: Type.Optional(Type.String()),
  skills: Type.Optional(Type.Array(SkillDescriptorSchema)),
  promptSections: Type.Optional(Type.Record(Type.String(), Type.String())),
  clarifications: Type.Optional(Type.Array(ClarificationSchema)),
  allowedCapabilities: Type.Optional(Type.Array(Type.String())),
  recommendedCapabilities: Type.Optional(Type.Array(Type.String())),
  activeCapabilities: Type.Optional(Type.Array(Type.String())),
});

export const CreateSessionBodySchema = Type.Object({
  actorHandle: Type.String({ minLength: 1 }),
  actorRole: Type.Optional(ActorRoleSchema),
  workspaceCwd: Type.String({ minLength: 1 }),
  matterId: Type.Optional(Type.String()),
  assignmentId: Type.Optional(Type.String()),
  workerId: Type.Optional(Type.String()),
  profileId: Type.Optional(Type.String()),
  agentDir: Type.Optional(Type.String()),
  sharedAgentDir: Type.Optional(Type.String()),
  sessionId: Type.Optional(Type.String()),
  noExtensions: Type.Optional(Type.Boolean()),
  noSession: Type.Optional(Type.Boolean()),
  mcpExposure: Type.Optional(McpExposureSchema),
  mcpServerUrl: Type.Optional(Type.String()),
  mcpServerHeaders: Type.Optional(Type.Record(Type.String(), Type.String())),
  assembledContext: Type.Optional(AssembledContextSchema),
  allowedCapabilities: Type.Optional(Type.Array(Type.String())),
  recommendedCapabilities: Type.Optional(Type.Array(Type.String())),
  sdkDocsDir: Type.Optional(Type.String()),
  replacePrimary: Type.Optional(Type.Boolean()),
});
export type CreateSessionBody = Static<typeof CreateSessionBodySchema>;

export const UpdateContextBodySchema = Type.Object({
  assembledContext: Type.Optional(AssembledContextSchema),
});

export const ExpandToolsBodySchema = Type.Object({
  capabilities: Type.Array(Type.String({ minLength: 1 }), { minItems: 1 }),
  reason: Type.Optional(Type.String()),
});

export const ForkSessionBodySchema = Type.Object({
  entryId: Type.Optional(Type.String()),
  cwd: Type.Optional(Type.String()),
  targetCwd: Type.Optional(Type.String()),
  agentDir: Type.Optional(Type.String()),
});

export const SubmitRunBodySchema = Type.Object({
  prompt: Type.Optional(Type.String()),
  message: Type.Optional(Type.String()),
  streamingBehavior: Type.Optional(StreamingBehaviorSchema),
  wait: Type.Optional(Type.Boolean()),
});

export const MessageBodySchema = Type.Object({
  message: Type.Optional(Type.String()),
  text: Type.Optional(Type.String()),
});

export const SetCredentialBodySchema = Type.Object({
  apiKey: Type.String({ minLength: 1 }),
  sharedAgentDir: Type.Optional(Type.String()),
});

export type ControlRouteName =
  | "health"
  | "shutdown"
  | "events"
  | "sessions.list"
  | "sessions.create"
  | "sessions.get"
  | "sessions.delete"
  | "sessions.context"
  | "sessions.tools.expand"
  | "sessions.new"
  | "sessions.fork"
  | "sessions.runs.submit"
  | "sessions.steer"
  | "sessions.followUp"
  | "sessions.abort"
  | "runs.get"
  | "runs.pause"
  | "runs.abort"
  | "credentials.list"
  | "credentials.set"
  | "credentials.remove";

export interface MatchedControlRoute {
  readonly name: ControlRouteName;
  readonly params: Record<string, string>;
}

interface RouteDef {
  readonly name: ControlRouteName;
  readonly method: "GET" | "POST" | "PUT" | "DELETE";
  readonly segments: ReadonlyArray<string>;
}

const CONTROL_ROUTE_TABLE: ReadonlyArray<RouteDef> = [
  { name: "health", method: "GET", segments: ["health"] },
  { name: "shutdown", method: "POST", segments: ["shutdown"] },
  { name: "events", method: "GET", segments: ["events"] },
  { name: "sessions.list", method: "GET", segments: ["sessions"] },
  { name: "sessions.create", method: "POST", segments: ["sessions"] },
  { name: "sessions.get", method: "GET", segments: ["sessions", ":id"] },
  { name: "sessions.delete", method: "DELETE", segments: ["sessions", ":id"] },
  { name: "sessions.context", method: "POST", segments: ["sessions", ":id", "context"] },
  { name: "sessions.tools.expand", method: "POST", segments: ["sessions", ":id", "tools", "expand"] },
  { name: "sessions.new", method: "POST", segments: ["sessions", ":id", "new-session"] },
  { name: "sessions.fork", method: "POST", segments: ["sessions", ":id", "fork"] },
  { name: "sessions.runs.submit", method: "POST", segments: ["sessions", ":id", "runs"] },
  { name: "sessions.steer", method: "POST", segments: ["sessions", ":id", "steer"] },
  { name: "sessions.followUp", method: "POST", segments: ["sessions", ":id", "follow-up"] },
  { name: "sessions.abort", method: "POST", segments: ["sessions", ":id", "abort"] },
  { name: "runs.get", method: "GET", segments: ["runs", ":runId"] },
  { name: "runs.pause", method: "POST", segments: ["runs", ":runId", "pause"] },
  { name: "runs.abort", method: "POST", segments: ["runs", ":runId", "abort"] },
  { name: "credentials.list", method: "GET", segments: ["credentials"] },
  { name: "credentials.set", method: "PUT", segments: ["credentials", ":providerId"] },
  { name: "credentials.remove", method: "DELETE", segments: ["credentials", ":providerId"] },
];

export function matchControlRoute(method: string, pathname: string): MatchedControlRoute | null {
  const parts = pathname
    .split("/")
    .filter((segment) => segment.length > 0);
  for (const def of CONTROL_ROUTE_TABLE) {
    if (def.method !== method || def.segments.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let matched = true;
    for (let i = 0; i < def.segments.length; i++) {
      const pattern = def.segments[i]!;
      const raw = parts[i]!;
      if (pattern.startsWith(":")) {
        try {
          params[pattern.slice(1)] = decodeURIComponent(raw);
        } catch {
          matched = false;
          break;
        }
      } else if (pattern !== raw) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return { name: def.name, params };
    }
  }
  return null;
}

export function validateBody<S extends TSchema>(
  schema: S,
  value: unknown,
): { readonly ok: true; readonly value: Static<S> } | { readonly ok: false; readonly reason: string } {
  if (Value.Check(schema, value)) {
    return { ok: true, value: value as Static<S> };
  }
  const errors = Value.Errors(schema, value);
  const first = errors[0];
  const reason = first
    ? `Validation failed at ${first.instancePath || "<root>"}: ${first.message}`
    : "Request body failed schema validation";
  return { ok: false, reason };
}
