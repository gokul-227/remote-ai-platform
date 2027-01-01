/**
 * Known search-engine, social-preview and SEO crawlers, by user agent. Used to keep the error
 * reporter off for them (F005): a crawler's errors are not a visitor's, it should not see or
 * follow the error-tracking host, and it should not download the SDK.
 */
const CRAWLER =
  /bot\b|bot\/|crawler|spider|crawling|slurp|mediapartners|adsbot|googleother|google-inspectiontool|google-extended|feedfetcher|facebookexternalhit|facebookcatalog|embedly|quora link preview|outbrain|pinterest|vkshare|w3c_validator|whatsapp|telegrambot|discordbot|slackbot|linkedinbot|twitterbot|applebot|bingpreview|yandex|baiduspider|duckduckbot|sogou|exabot|petalbot|ahrefs|semrush|mj12bot|dotbot|bytespider|gptbot|claudebot|ccbot|perplexitybot|lighthouse|chrome-lighthouse|headlesschrome/i;

export function isCrawler(userAgent: string | null | undefined): boolean {
  return !!userAgent && CRAWLER.test(userAgent);
}
