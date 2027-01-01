/**
 * Crawlers that collect text for AI training or sell SEO data. They asked for most of the job pages on 1 January
 * 2027 (about two a second) and bring no visitors, which slowed the site for members. They may read everything
 * except the single job pages. Search engines and the AI search crawlers (OAI-SearchBot, ChatGPT-User,
 * Claude-SearchBot, PerplexityBot) are not listed: they send people here.
 */
export const BULK_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "CCBot",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
  "SemrushBot",
  "AhrefsBot",
  "MJ12bot",
  "DotBot",
  "DataForSeoBot",
];
