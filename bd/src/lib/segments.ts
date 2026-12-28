/** The kinds of business we sell ad creative to, by the source's own categories. */
export const SEGMENTS = {
  store: {
    label: "Online stores and brands",
    opener:
      "How many new ads did you make last month, and what stopped you making more?",
    categories: [
      "clothing_store",
      "womens_clothing_store",
      "mens_clothing_store",
      "childrens_clothing_store",
      "fashion_and_apparel_store",
      "fashion_boutique",
      "designer_clothing",
      "clothing_company",
      "apparel_manufacturer",
      "lingerie_store",
      "sportswear_store",
      "shoe_store",
      "luggage_store",
      "fashion_accessories_store",
      "jewelry_store",
      "jewelry_and_watches_manufacturer",
      "beauty_supply_store",
      "beauty_product_supplier",
      "cosmetics_and_fragrance_store",
      "hair_supply_store",
      "vitamin_and_supplement_store",
      "health_food_store",
      "pet_store",
      "furniture_store",
      "home_goods_store",
      "home_decor_store",
      "mattress_store",
      "linen_store",
      "lighting_store",
      "sporting_goods_store",
      "outdoor_store",
      "bike_store",
      "toy_store",
      "baby_gear_and_nursery_store",
      "coffee_roastery",
    ],
  },
  medspa: {
    label: "Med spas and aesthetics",
    opener:
      "Which treatments are you advertising now, and how often do you change the videos?",
    categories: [
      "medical_spa",
      "laser_hair_removal",
      "skin_care_and_makeup",
      "aesthetic_medicine",
      "plastic_and_reconstructive_surgery",
    ],
  },
  agency: {
    label: "Marketing agencies",
    opener:
      "How many new ads do your clients need each month, and who edits them?",
    categories: [
      "advertising_agency",
      "marketing_agency",
      "internet_marketing_service",
      "social_media_agency",
      "media_agency",
    ],
  },
  fitness: {
    label: "Gyms and studios",
    opener:
      "What are you running for your next membership push, and where does the footage come from?",
    categories: [
      "gym",
      "yoga_studio",
      "pilates_studio",
      "boxing_class",
      "boxing_gym",
      "kickboxing_club",
      "cycling_class",
      "barre_class",
    ],
  },
  /** Companies saved before the app moved to these segments. */
  other: { label: "Other", opener: null, categories: [] },
} as const satisfies Record<
  string,
  { label: string; opener: string | null; categories: readonly string[] }
>;

export type Segment = keyof typeof SEGMENTS;
export const SEGMENT_KEYS = Object.keys(SEGMENTS) as Segment[];

const BY_CATEGORY = new Map<string, Segment>(
  SEGMENT_KEYS.flatMap((key) =>
    SEGMENTS[key].categories.map((category): [string, Segment] => [
      category,
      key,
    ]),
  ),
);
export const CATEGORIES = [...BY_CATEGORY.keys()];
export const segmentOf = (category: string): Segment =>
  BY_CATEGORY.get(category) ?? "other";

/** From here on a business is a chain, which seldom buys from a new supplier. */
export const CHAIN = 31;
export const REACH = {
  one: { label: "One location", from: 1 },
  few: { label: "2 to 10", from: 2 },
  many: { label: "11 to 30", from: 11 },
  chain: { label: "31 or more", from: CHAIN },
} as const;
export type Reach = keyof typeof REACH;
export const REACH_KEYS = Object.keys(REACH) as Reach[];
export const reachOf = (locations: number): Reach =>
  REACH_KEYS.findLast((key) => locations >= REACH[key].from) ?? "one";

export const PROVINCES: Record<string, string> = {
  AB: "Alberta",
  BC: "British Columbia",
  MB: "Manitoba",
  NB: "New Brunswick",
  NL: "Newfoundland and Labrador",
  NS: "Nova Scotia",
  NT: "Northwest Territories",
  NU: "Nunavut",
  ON: "Ontario",
  PE: "Prince Edward Island",
  QC: "Quebec",
  SK: "Saskatchewan",
  YT: "Yukon",
};
