/** Cross-feature surface for the matters feature. */
export { MatterService } from "./service.ts"
export { MatterTypeService } from "./matterTypes.ts"
export { PracticeAreaService } from "./practiceAreas.ts"
export type {
  ContextMatterRecord,
  MatterHeaderRecord,
  MatterLegalContextRecord,
  SetMatterLegalContextInput,
  TaxonomySeed
} from "./service.ts"
export type { MatterTypeRecord } from "./matterTypes.ts"
export type { PracticeAreaRecord } from "./practiceAreas.ts"
export {
  MatterAssignInputSchema,
  MatterAssignmentListOutputSchema,
  MatterCloseInputSchema,
  MatterContextOutputSchema,
  MatterLegalContextSetInputSchema,
  MatterListOutputSchema,
  MatterResolveContextInputSchema,
  MatterSummaryOutputSchema,
  MatterTypeCreateInputSchema,
  MatterTypeUpdateInputSchema,
  MatterUnassignOutputSchema,
  OpenMatterInputSchema,
  PracticeAreaCreateInputSchema,
  PracticeAreaUpdateInputSchema
} from "./schemas.ts"