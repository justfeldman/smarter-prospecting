/** Sites many businesses share. A page there is not a business's own website. */
const SHARED =
  /(^|\.)(facebook|instagram|twitter|x|tiktok|youtube|linkedin|pinterest|linktr|linkin|beacons|bit|goo|google|yelp|yp|pagesjaunes|yellowpages|hotfrog|canpages|cylex|vagaro|fresha|booksy|squareup|gorendezvous|janeapp|mindbodyonline|setmore|calendly|etsy|amazon|ebay|wa|t|tripadvisor|canada411|kijiji|groupon|truelocal|localsearch|womo|wordofmouth|startlocal|aussieweb|oneflare|hipages|gumtree|whereis|timely|gettimely|kitomba|shortcuts|bookwell|classpass|hotdoc|healthengine|yalwa|localize123|momence|wellnessliving|clubworx|glofox|phorest|eventbrite|depop|tinyurl|beautisoftware|acuityscheduling|auspost|makeonlinebooking|jotform|vigyr|gymcatch|thelott|bookeo|naturaltherapypages|westfield|stockland|apple|myaccount\.clubfit)\.(com|com\.au|net\.au|ca|ee|co|ly|gl|bio|me|to|app|canada-advisor\.ca)$|(^|\.)(g\.page|bio\.site|msha\.ke|forms\.gle|mndbdy\.ly)$/;

/** What identifies a website: quillmont.example for shop.quillmont.example/en. */
export function siteOf(website: string | null): string | null {
  const host = /^(?:https?:\/\/)?([^/?#]+)/i.exec(website ?? "")?.[1];
  const site = host
    ?.toLowerCase()
    .replace(
      /^(www|stores?|shop|locations?|en|fr|m)\.(?!(com|net)\.au$)(?=[^.]+\.)/,
      "",
    );
  return site &&
    /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(site) &&
    !SHARED.test(site)
    ? site
    : null;
}
