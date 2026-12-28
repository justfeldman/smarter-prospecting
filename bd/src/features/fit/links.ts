/** Meta's public list of ads that are running. It may not be read by machine, so we link to it. */
export const adLibraryUrl = (name: string) =>
  `https://www.facebook.com/ads/library/?${new URLSearchParams({
    active_status: "active",
    ad_type: "all",
    country: "CA",
    q: name,
    search_type: "keyword_unordered",
  })}`;

export const linkedInUrl = (name: string) =>
  `https://www.linkedin.com/search/results/people/?${new URLSearchParams({
    keywords: `${name} marketing`,
  })}`;
