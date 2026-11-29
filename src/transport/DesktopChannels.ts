export const desktopChannels = [
  "mvryks:workspace:status",
  "mvryks:workspace:init",
  "mvryks:actor:list",
  "mvryks:client:list",
  "mvryks:client:create",
  "mvryks:matter:list",
  "mvryks:matter:open",
  "mvryks:matter:context",
  "mvryks:matter:assign",
  "mvryks:today:queue",
  "mvryks:note:add",
  "mvryks:note:list",
  "mvryks:task:assign",
  "mvryks:task:status",
  "mvryks:task:reschedule",
  "mvryks:task:list",
  "mvryks:hearing:upsert",
  "mvryks:hearing:list",
  "mvryks:document:register",
  "mvryks:document:list",
  "mvryks:document:history",
  "mvryks:document:sync",
  "mvryks:document:resolvePath",
  "mvryks:document:saveBytes",
  "mvryks:document:exportPdf",
  "mvryks:maverick:start",
  "mvryks:maverick:prompt",
  "mvryks:maverick:abort",
  "mvryks:maverick:newSession",
  "mvryks:maverick:state",
  "mvryks:maverick:stop"
] as const

export type DesktopChannel = (typeof desktopChannels)[number]

export const CAPABILITY_CHANNEL_MAP = {
  "mvryks:workspace:status": { capability: "workspace.status", actorRequired: false, emptyPayload: true },
  "mvryks:workspace:init": { capability: "workspace.init", actorRequired: false, emptyPayload: false },
  "mvryks:actor:list": { capability: "actor.list", actorRequired: true, emptyPayload: true },
  "mvryks:client:list": { capability: "client.list", actorRequired: true, emptyPayload: true },
  "mvryks:client:create": { capability: "client.create", actorRequired: true, emptyPayload: false },
  "mvryks:matter:list": { capability: "matter.list", actorRequired: true, emptyPayload: true },
  "mvryks:matter:open": { capability: "matter.open", actorRequired: true, emptyPayload: false },
  "mvryks:matter:context": { capability: "matter.context", actorRequired: true, emptyPayload: false },
  "mvryks:matter:assign": { capability: "matter.assign", actorRequired: true, emptyPayload: false },
  "mvryks:today:queue": { capability: "today.queue", actorRequired: true, emptyPayload: true },
  "mvryks:note:add": { capability: "note.add", actorRequired: true, emptyPayload: false },
  "mvryks:note:list": { capability: "note.list", actorRequired: true, emptyPayload: false },
  "mvryks:task:assign": { capability: "task.assign", actorRequired: true, emptyPayload: false },
  "mvryks:task:status": { capability: "task.status", actorRequired: true, emptyPayload: false },
  "mvryks:task:reschedule": { capability: "task.reschedule", actorRequired: true, emptyPayload: false },
  "mvryks:task:list": { capability: "task.list", actorRequired: true, emptyPayload: false },
  "mvryks:hearing:upsert": { capability: "hearing.upsert", actorRequired: true, emptyPayload: false },
  "mvryks:hearing:list": { capability: "hearing.list", actorRequired: true, emptyPayload: false },
  "mvryks:document:register": { capability: "document.register", actorRequired: true, emptyPayload: false },
  "mvryks:document:list": { capability: "document.list", actorRequired: true, emptyPayload: false },
  "mvryks:document:history": { capability: "document.history", actorRequired: true, emptyPayload: false },
  "mvryks:document:sync": { capability: "document.sync", actorRequired: true, emptyPayload: false },
  "mvryks:document:resolvePath": { capability: "document.resolvePath", actorRequired: true, emptyPayload: false },
  "mvryks:document:saveBytes": { capability: "document.saveBytes", actorRequired: true, emptyPayload: false },
  "mvryks:document:exportPdf": { capability: "document.exportPdf", actorRequired: true, emptyPayload: false }
} as const

export type CapabilityDesktopChannel = keyof typeof CAPABILITY_CHANNEL_MAP

export const isCapabilityDesktopChannel = (channel: DesktopChannel): channel is CapabilityDesktopChannel =>
  Object.prototype.hasOwnProperty.call(CAPABILITY_CHANNEL_MAP, channel)
