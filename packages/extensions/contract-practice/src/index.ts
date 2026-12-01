import type { ContractTypeProvider } from "../../../../src/extensions/sdk.ts"

export const commercialContractTypes: ContractTypeProvider = {
  id: "mvryks.contract-practice.types",
  contract: "contract.type",
  contractTypes: ["NDA", "MSA", "SaaS subscription", "Services", "Employment"]
}
