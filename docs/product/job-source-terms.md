# Job source terms

Checked on 1 January 2027 on the publishers' own pages. Code: `apps/api/app/domains/jobs/source_policy.py` and
`apps/web/src/lib/jobSources.ts`. Check again every six months, and before a new source is switched on.

| Source | What the terms ask | How the site follows them |
|---|---|---|
| Remotive | Name and link back; no sign-up before the listing; no Google Jobs or other boards | Original link open to everyone; left out of Google Jobs and the sitemap; at most 4 fetches a day |
| Himalayas | Name and link; only on own sites; no Google Jobs or other boards, feeds or JobPosting data; remove expired jobs | Same; unseen jobs expire |
| Remote OK | Name and a followed link back; no logo | Original link open to everyone, without nofollow |
| Jobicy | Redistribution allowed; credit and link to the source | Original link open to everyone |
| Remote First Jobs (RSS) | Name and link to their page; no feed or dataset; no Google Jobs markup on the free plan | Original link open to everyone; named by board; left out of Google Jobs and the sitemap |
| We Work Remotely | RSS for reading | Left out of Google Jobs and the sitemap |
| NoDesk, Real Work From Anywhere (RSS) | No terms about the feed found | Treated like Remote First Jobs |
| Bundesagentur, JobTech (CC0), NAV, USAJOBS | Public employment services' open interfaces | Source named |
| Greenhouse, Lever, Ashby, Workable and other employer boards | Public interfaces meant to show an employer's openings | Employer and original posting kept; robots.txt respected |
| Adzuna, Working Nomads | Need a written agreement | Off |
| SmartRecruiters | robots.txt excludes other crawlers | Off |

Jobs of a source that has stopped answering for `JOB_UNSEEN_EXPIRY_DAYS` expire in the nightly maintenance.
