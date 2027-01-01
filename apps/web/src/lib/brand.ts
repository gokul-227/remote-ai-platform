/**
 * Brand identity (owner decision 2027-01-01): the owner's logo (light and dark versions, cut out by
 * tools/brand/generate.mjs), accent blue #0866FF (white on it 4.8:1), system fonts. Use sky (#5AA7FF) for
 * accent text on dark surfaces. Values mirror tools/brand/tokens.json (a test keeps them in step).
 */
export const BRAND = {
  name: "Remote AI Platform",
  tagline: "Connect. Find work. Get work done.",
  blue: "#0866FF",
  blueHover: "#0055DC",
  navy: "#102A43",
  charcoal: "#080809",
  mist: "#F0F2F5",
  sky: "#5AA7FF",
  dark: "#1C1C1D",
} as const;

/** Our public page on LinkedIn: in the footer and in the structured data. */
export const LINKEDIN_URL = "https://www.linkedin.com/company/remote-ai-platform/";

/** schema.org Organization for the operator of the site (home page). */
export function organizationJsonLd(siteUrl: string, contactEmail?: string | null) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: BRAND.name,
    url: `${siteUrl}/`,
    logo: { "@type": "ImageObject", url: `${siteUrl}/icons/icon-512.png`, width: 512, height: 512 },
    sameAs: [LINKEDIN_URL],
    ...(contactEmail
      ? { contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: contactEmail } }
      : {}),
  };
}

/** schema.org WebSite (the site name Google shows in results). */
export function websiteJsonLd(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: BRAND.name,
    url: `${siteUrl}/`,
    publisher: { "@id": `${siteUrl}/#organization` },
    inLanguage: "en",
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${siteUrl}/remote-jobs?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

/** schema.org BreadcrumbList from [name, path] pairs. */
export function breadcrumbJsonLd(siteUrl: string, trail: [string, string][]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map(([name, path], i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: `${siteUrl}${path}`,
    })),
  };
}
