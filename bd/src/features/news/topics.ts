/** What an article is about, by its words, and whether it is a good moment to write. */
export const TOPICS = {
  trouble: "Trouble",
  opening: "Opening or growing",
  launch: "Launch or campaign",
  money: "Money or new owners",
  people: "New people",
  award: "Award",
  mention: "Only mentioned",
  other: "Other news",
} as const;
export type Topic = keyof typeof TOPICS;

// Trouble first: "closes its new store" is no reason to congratulate.
const RULES: [Topic, RegExp][] = [
  [
    "trouble",
    /\b(clos(es|ed|ing|ure)( down)?|shut(s|ting)? (down|its)|liquidat\w+|administrat(ion|ors)|bankrupt\w*|insolven\w+|chapter 11|receivership|lawsuit|sued|sues|suing|charged|court|fined|recall\w*|lay-?offs?|laid off|job cuts|dies|died|death|dead|killed|fatal|injur\w+|crash\w*|fire|blaze|robbery|robbed|theft|stolen|burglar\w*|ram-raid|assault\w*|stabb\w+|shooting|police|breach|hacked|scam|fraud|investigat\w+|alleg\w+|accus\w+|misleading|underpa\w+|strike|boycott|apolog\w+|backlash|warning)\b/i,
  ],
  [
    "opening",
    /\b(opens?|opened|opening|new (store|shop|location|clinic|studio|site|flagship|gym|outlet)s?|expan(d|ds|ded|ding|sion)|flagship|pop-?up|rollout)\b/i,
  ],
  [
    "money",
    /\b(rais(es|ed|ing) (\$|a?\$|capital|funding)|funding|invest(s|ed|ment|or|ors)|acquir(es|ed|ing)|acquisition|merg(es|ed|er)|takeover|stake|new owners?)\b/i,
  ],
  [
    "launch",
    /\b(launch(es|ed|ing)?|unveils?|debuts?|campaign|rebrand\w*|collaborat\w+|partners? with|partnership|new (range|collection|line|product|app|website))\b/i,
  ],
  [
    "people",
    /\b(appoint(s|ed|ment)|names? new|hires?|hired|joins? as|new (ceo|chief|head|director|manager|cmo))\b/i,
  ],
  [
    "award",
    /\b(awards?|awarded|wins?|winner|won|finalists?|named (one|among|best))\b/i,
  ],
];

export const topicOf = (title: string, text: string): Topic => {
  const both = `${title} ${text}`;
  return RULES.find(([, rule]) => rule.test(both))?.[0] ?? "other";
};
export const isTopic = (value: string): value is Topic =>
  Object.hasOwn(TOPICS, value);
