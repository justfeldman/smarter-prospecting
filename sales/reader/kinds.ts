/**
 * The kinds of business we look for: where the directory keeps them, and how to open a call.
 * Add a kind here and it appears on the page.
 */
export const KINDS = {
  home: {
    label: "Home and furniture",
    tags: [
      '["shop"~"^(furniture|bed|interior_decoration|houseware|household_linen|lighting|curtain|kitchen)$"]',
    ],
    whom: "brands",
    ask: "How many new ads did you make last month, and what stopped you making more?",
  },
  fashion: {
    label: "Fashion, beauty and gifts",
    tags: [
      '["shop"~"^(clothes|shoes|jewelry|cosmetics|bag|perfumery|gift|baby_goods|toys)$"]',
    ],
    whom: "brands",
    ask: "How many new ads did you make last month, and what stopped you making more?",
  },
  sport: {
    label: "Sport, pets and outdoors",
    tags: [
      '["shop"~"^(sports|outdoor|bicycle|pet|nutrition_supplements|surf)$"]',
    ],
    whom: "brands",
    ask: "How many new ads did you make last month, and what stopped you making more?",
  },
  medspa: {
    label: "Med spas and beauty clinics",
    tags: [
      '["shop"="beauty"]',
      '["healthcare:speciality"~"dermatology|plastic_surgery"]',
    ],
    whom: "clinics",
    ask: "Which treatments are you advertising now, and how often do you change the videos?",
  },
  fitness: {
    label: "Gyms and studios",
    tags: [
      '["leisure"="fitness_centre"]',
      '["sport"~"^(yoga|pilates|crossfit)$"]',
    ],
    whom: "gyms and studios",
    ask: "What are you running for your next membership push, and where does the footage come from?",
  },
} as const;
export type Kind = keyof typeof KINDS;
export const KIND_KEYS = Object.keys(KINDS) as [Kind, ...Kind[]];

export const COUNTRIES = {
  AU: "Australia",
  CA: "Canada",
  US: "United States",
} as const;
export type Country = keyof typeof COUNTRIES;
export const COUNTRY_KEYS = Object.keys(COUNTRIES) as [Country, ...Country[]];
