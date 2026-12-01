import type { CitationResolver, CourtAdapter } from "../../../../src/extensions/sdk.ts"

export const supremeCourtOfIndia: CourtAdapter = {
  id: "in.supreme-court",
  contract: "court.adapter",
  jurisdiction: "India",
  courts: ["Supreme Court of India", "High Court", "District Court", "Tribunal"],
  conventions: {
    citation: "AIR|SCC year volume page",
    neutralCitation: "YYYY:INSC:NNN",
    partyOrder: "Petitioner v. Respondent"
  }
}

export const indiaCitationResolver: CitationResolver = {
  id: "in.citation",
  contract: "citation.resolver",
  jurisdiction: "India",
  conventions: ["AIR", "SCC", "INSC", "SCR"]
}
