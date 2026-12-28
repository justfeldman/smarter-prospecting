import type {
  Company,
  FitSummary,
  Pipeline,
  RecordSummary,
  Stage,
} from "../../data/model.ts";
import { SEGMENT_KEYS, type Segment } from "../../lib/segments.ts";
import { STAGE_KEYS } from "../pipeline/stages.ts";

export type Tally = {
  found: number;
  checked: number;
  high: number;
  medium: number;
  low: number;
  unreadable: number;
  adTag: number;
  decisionMaker: number;
};
const EMPTY: Tally = {
  found: 0,
  checked: 0,
  high: 0,
  medium: 0,
  low: 0,
  unreadable: 0,
  adTag: 0,
  decisionMaker: 0,
};

export type Dashboard = {
  total: Tally;
  segments: [Segment, Tally][];
  stages: [Stage, number][];
  /** Soonest first. */
  followUps: { company: Company; date: string; stage: Stage }[];
};

/** Answers "where should we spend our time?" by counting. Nothing here is estimated. */
export function summarise(
  companies: readonly Company[],
  fits: Record<string, FitSummary>,
  records: Record<string, RecordSummary>,
  pipeline: Record<string, Pipeline>,
): Dashboard {
  const total = { ...EMPTY };
  const bySegment = new Map<Segment, Tally>();
  const followUps: Dashboard["followUps"] = [];
  for (const company of companies) {
    let own = bySegment.get(company.segment);
    if (!own) bySegment.set(company.segment, (own = { ...EMPTY }));
    const fit = fits[company.id];
    const state = pipeline[company.id];
    if (state?.stage && state.followUp && state.stage !== "notFit")
      followUps.push({ company, date: state.followUp, stage: state.stage });
    for (const tally of [total, own]) {
      tally.found++;
      if (fit?.status === "done") tally.checked++;
      if (fit?.status === "unavailable") tally.unreadable++;
      if (fit?.priority) tally[fit.priority]++;
      if (fit?.adTag) tally.adTag++;
      if (records[company.id]?.hasDecisionMaker) tally.decisionMaker++;
    }
  }
  const stages = Object.values(pipeline).map(({ stage }) => stage);
  return {
    total,
    segments: SEGMENT_KEYS.flatMap((key) => {
      const tally = bySegment.get(key);
      return tally ? [[key, tally] as [Segment, Tally]] : [];
    }),
    stages: STAGE_KEYS.map((key) => [
      key,
      stages.filter((stage) => stage === key).length,
    ]),
    followUps: followUps.sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}
