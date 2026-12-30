/** The made-up business and article that the demo plays with, and the switch that keeps email off. */
import type { Company, Evidence } from "../src/data/model.ts";
import type { NewsItem } from "../src/features/news/suggest.ts";
import type { Country } from "../src/lib/countries.ts";

export const COMPANY: Company = {
  id: "demoquillmont",
  name: "Quillmont Activewear",
  country: "AU",
  segment: "store",
  activity: "sportswear_store",
  locations: 2,
  phone: null,
  website: "https://quillmont.example",
  email: "hello@quillmont.example",
  address: "1 Sample Street, Melbourne, 3000",
  city: "Melbourne",
  province: "VIC",
  lng: 144.9655,
  lat: -37.8145,
};
export const PERSON = {
  name: "Mara Quill",
  title: "Marketing Manager",
  email: "mara@quillmont.example",
};
/** What a check of their made-up home page would have found. */
export const EVIDENCE: Evidence[] = [
  ["metaTag", "connect.facebook.net/en_US/fbevents.js"],
  ["googleAds", "googletagmanager.com/gtag/js?id=AW-1"],
  ["shop", "cdn.shopify.com"],
  ["analytics", "googletagmanager.com/gtm.js"],
  ["video", "<video src="],
  ["instagram", "instagram.com/quillmont.example"],
].map(([kind, quote]) => ({
  kind: kind as Evidence["kind"],
  quote,
  url: "https://quillmont.example",
}));
export const SENDER = {
  name: "Kit Sample",
  email: "kit@samplestudio.example",
  business: "Sample Studio",
  address: "2 Sample Street, Toronto",
};
export const ARTICLE = {
  url: "https://news.example/quillmont",
  title: "Quillmont Activewear opens a second Melbourne store",
  publisher: "Sample Retail News",
  excerpt: "Quillmont Activewear (quillmont.example) opens its second store.",
};

export const demo: {
  /** From Run until Clear. No email leaves the page and nothing is saved. */
  isOn: boolean;
  article: NewsItem | null;
} = { isOn: false, article: null };

/** What the map was given for each country. Emptied when the businesses change. */
export const directory: Partial<Record<Country, string>> = {};
