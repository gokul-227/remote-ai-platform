"""Known crawlers and scripted clients by user agent (F065).

Analytics counts people: signed-in members, or browsers that ran our script. A request whose
user agent names a crawler, a link-preview fetcher, a headless browser or an HTTP library (or has
no user agent at all) is not a person, even when it runs JavaScript (search engines render pages).
"""

import re

_CRAWLER = re.compile(
    r"bot\b|bot/|crawl|spider|slurp|archiver|scrap|fetch|preview|externalhit|facebookcatalog|"
    r"embedly|quora link|pinterest|vkshare|w3c_validator|lighthouse|pagespeed|gtmetrix|"
    r"headlesschrome|phantomjs|puppeteer|playwright|selenium|"
    r"python-|requests/|httpx|aiohttp|curl/|wget/|okhttp|go-http-client|java/|axios/|node-fetch|"
    r"libwww|postman|insomnia|monitor|uptime|statuscake|pingdom",
    re.IGNORECASE,
)


def is_known_crawler(user_agent: str | None) -> bool:
    return not (user_agent or "").strip() or bool(_CRAWLER.search(user_agent or ""))
