/** Workspace sections still to be built, in tab order. Shown by PlannedModule. */
export interface PlannedSection {
  title: string;
  milestone: number;
  summary: string;
  contents: string[];
}

export const PLANNED_SECTIONS: Record<string, PlannedSection> = {
  research: {
    title: "Live Research",
    milestone: 2,
    summary: "Run research on this company and watch findings arrive.",
    contents: [
      "Progress through each research step",
      "Findings grouped by topic, each with its source and confidence",
      "History of earlier runs",
    ],
  },
  peers: {
    title: "Peer Analysis",
    milestone: 3,
    summary: "See how this company compares with similar businesses.",
    contents: [
      "Growth, margin and leverage against the peer median",
      "The peer group and why each company is in it",
      "Gaps that suggest a financing or treasury need",
    ],
  },
  qualification: {
    title: "Prospect Qualification",
    milestone: 3,
    summary: "Explain the fit score and record the decision to pursue.",
    contents: [
      "Weighted criteria behind the fit score",
      "Evidence and open questions for each criterion",
      "Risks to clear before outreach",
    ],
  },
  contacts: {
    title: "Key Contacts",
    milestone: 4,
    summary: "Identify who makes or influences the banking decision.",
    contents: [
      "Decision makers with title and role in the decision",
      "Source and date for every contact detail",
      "Suggested order of approach",
    ],
  },
  outreach: {
    title: "Outreach Email",
    milestone: 4,
    summary: "Draft an email grounded in the research on this company.",
    contents: [
      "Editable draft addressed to a chosen contact",
      "The findings each statement relies on",
      "Copy to your own email client; nothing is sent from here",
    ],
  },
};
