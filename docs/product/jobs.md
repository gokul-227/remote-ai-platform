# Jobs

[Member guide](member-guide.md) › Jobs

Jobs come from two places: roles posted by members, and remote jobs imported from external job boards
([job ingestion](job-ingestion.md)). Public job pages can be read without an account; you need an account
to apply.

## How to search for jobs

1. Open **Jobs › Search jobs**. It lists every job, remote, hybrid and on-site; each says which, and from
   where you can work ("Remote · from Europe", "Hybrid · Berlin, Germany"). Pick a collection to filter the results. Members can reopen saved searches and see profile matches. Network jobs appear when available.
2. Type a title, skill or company. Put words in quotes for an exact phrase.
3. Use the quick filters (Remote, Past week, Has salary, Easy Apply only, Visa sponsorship) or **Filters**
   (on wide screens in the left panel, on smaller screens behind **All filters**).
4. **Apply now** opens the application; when it is sent, **See it in your job tracker** opens **Jobs › Job
   tracker**, where you follow it.
5. Open **Jobs for you** to see roles ranked against your profile.

### Filters

**Filters** offers: sort order, date posted, workplace type, location (country code or city), experience
level, job type, salary (has salary, minimum, maximum, currency and period), company, title, applicants
and network (under 10 applicants, in your network), benefits, industry, job function, skills, how to apply
(Easy Apply on the platform, or on the company or board site), visa sponsorship, time zone, language of
the posting and job board. Active filters appear as chips you can remove.

### How to save a search

Turn on **Job alert** to save the current filters. Turn it off to keep the search without alerts. Reopen it from **Recent job searches**, or open **Jobs › Job alerts** to see every saved search, open it, pause or turn on its alert, or delete it; the match alert is set there too. An alert
covers the same jobs as the search on screen: every workplace unless the search picks one (searches saved
before every workplace was listed keep their remote-only alerts). It counts jobs that are new on the site since the last alert (an imported job
is new from when we first stored it, if its posting is at most a week old), names the newest five, newest first,
each linked to its public job page, and links to the search; both open signed out. Each job is in one alert
only, there is no email when nothing is new, and every alert email has a one-click unsubscribe link.

A **match alert** (under **Recommended for you**) tells you, daily or weekly, about new jobs that match your
profile at a score you choose (60% to 90% or more). Each alert counts the new jobs above that score and names
the best three; jobs you dismissed or already applied to are left out, and a job is never in two alerts. It
goes through your notification settings for job alerts, like saved-search alerts; **Turn off** stops it
(`GET`/`PUT /api/v1/jobs/saved-searches/match-alert`).

### Job preferences

**Jobs › Job preferences** (or **Set preferences** above the results) stores the job titles, locations,
workplace (remote only, hybrid or remote, any), minimum salary and job types you want.

## Reading a job and your match

Select a job to see the full description, skills, experience, time zone and compensation. **How you
match** explains your match score from your skills, experience, role, time zone, availability, rate and
remote preference, with an adjustment for posting language. Complete your profile to get a score. Imported jobs show their source board.

Open a job page to see the company, role, terms and description. **How you match** shows which skills match and which are missing from your profile when a match is available. **Similar jobs** lists up to three other roles with a shared skill. On phones, the available apply and save buttons stay above the bottom navigation. On a job your own organization posted, you see **View applicants** and **Manage posting** instead of the apply buttons.

**Check my CV for this job** (on a job page, once your CV is uploaded on your profile) reads your own CV and
scores it 0-100 for this job: whether applicant tracking systems can read its text (a scanned PDF is flagged),
whether it has Summary, Experience, Education and Skills sections and contact details, its length, and which of
the job's skills it mentions. It lists concrete fixes, such as a skill that is on your profile but missing from
your CV. It is free, uses no AI and stores nothing (`POST /api/v1/jobs/{id}/ats-check`).

The same card answers **How does my resume match this job?** with the AI: what matches, what is missing and
what to change in your resume first. Every point quotes the job text or your resume; the server checks that
each quote really occurs there and drops any point that adds a number or claims a job skill your resume does not
show, and it never gives a score. It is one AI call from your weekly allowance; email addresses, phone numbers
and links are removed from your resume before it is sent, and the resume and job are passed as untrusted data.
The result is saved, so opening it again costs nothing; it is deleted when you upload a new resume and with your
account. A job whose description is too short to compare, a CV without readable text, a used-up allowance and an
AI outage each get their own message (`GET`/`POST /api/v1/jobs/{id}/resume-match`). Its evaluation set is
`resume_match` in `app/services/ai/evals.py`. Signed-out visitors see one line on the job page saying members can
use it.

**Tailor my profile for this job** (on a job page) asks the AI for clearer wording of your headline, summary and
experience descriptions for that job, using only what your profile already says. It is one AI call from your
weekly allowance. Suggestions are shown next to your current text; nothing changes until you accept one, and you
accept them one at a time. The server drops any suggestion that adds a number, date, employer or skill your
profile does not have, and tells you how many it left out; the job's text is passed to the AI as untrusted data.
The last suggestions for a job are kept so you can come back to them, with a log of which ones you accepted
(`POST`/`GET /api/v1/engineers/me/tailor/{job_id}`, `POST /api/v1/engineers/me/tailor/reports/{id}/apply/{n}`).

Use **Share or report** in the search detail panel to share a link or report a listing. Dismiss hides a result temporarily. **Show dismissed jobs** brings hidden results back.

In **Recommended jobs**, **Not relevant** hides a match. Staff see only totals per score band (shown,
saved or applied, not relevant) in the console under AI usage, to check that higher scores really are
better matches; no member or job is identified there.

## How to save a job

Select **Save** on a job. Saved jobs are listed in **Jobs › Saved jobs** and in the job tracker.

## How to apply

- **Easy Apply** applies on the platform:
  1. **Contact info**: the company sees your profile and contact email.
  2. **Resume**: your profile resume is used. Optionally attach up to 3 files from Files.
  3. **Additional questions**: answer the employer's screening questions, if any.
  4. **Review**: check your cover note, answers and attachments, then **Submit application**.
  **Draft with AI** under the cover note writes a draft from your profile and the job (one AI call from your
  weekly allowance; it asks before replacing text you wrote). The draft only fills the box: edit it, and nothing
  is sent until you submit. If the draft mentions a number or one of the job's skills that your profile does not
  have, it says so under the box so you can fix it (`POST /api/v1/applications/jobs/{id}/draft`).
- **Apply on original site** opens the external board. Imported jobs without an application link must be
  applied for on the original board.

Free accounts can send a limited number of applications per rolling 7 days; see
[plans and limits](account.md#plans-and-limits).

## The job tracker

**Jobs › Job tracker** brings together saved jobs and applications in tabs: **Saved**, **In progress**,
**Applied**, **Interview**, **Offer** and **Archived**. It opens on the most urgent tab with something in it
(invitations, then offers, interviews, applications). When the employer hires you, the application shows as an
**Offer**. From an application you can:

- read your cover note, and **edit your proposal** until the employer starts reviewing it;
- **message the hiring team** once they are reviewing, interviewing or have made an offer: the conversation is
  with the person who scheduled your interview, otherwise the organisation's owner
  (`POST /api/v1/applications/{id}/contact`);
- **withdraw** the application, or **turn down an offer** with a reason shared with the organisation; the
  organisation is notified either way;
- **decline an invitation** to apply, with a reason shared with the organization.
- **prepare for the interview** (in **View details**): the AI lists 8 to 10 likely questions for the job, why
  each is likely, an answer outline built from your profile, and preparation tips. It is one AI call from your
  weekly allowance and is saved, so it is still there when you come back. An outline that mentions a number or
  a job skill your profile does not have is marked **Check**
  (`POST`/`GET /api/v1/applications/{id}/interview-prep`).
- **practise the interview** (in **View details**): choose 3, 5 or 8 questions; the AI asks them one at a time,
  you answer in writing and get feedback on each answer (what worked, what to improve, a score from 1 to 5),
  then a summary. A session counts as one AI call of your weekly allowance; the feedback and summary calls are
  platform calls, capped per session (`MOCK_INTERVIEW_TOKEN_CAP`, question count + 2 calls) and per day
  (`MOCK_INTERVIEWS_PER_DAY` new sessions). Answers are kept for you only (and in your data export), never
  logged. An unfinished session resumes where you left it (`/api/v1/interviews/practice/*`).

Status reflects activity recorded on the platform. For external applications, the platform does not know
what happens after you leave.

**Follow-up reminders**: when an employer has not reviewed or answered an Easy Apply application after 7 days,
you get one reminder to follow up (once per application; never after the employer has responded). Choose 3, 5,
7 or 14 days, or never, in **Settings › Notifications**; the reminder arrives in the app, by email or by push
according to your settings for **Applications and invitations** (daily worker task
`applications.follow_up_reminders`).

**Career insights** (Jobs › Career insights) summarises your matches, applications and current work.

## Hiring

### Working for several organisations

If you can hire for more than one organisation (owner, admin or recruiter), the hiring screens (overview,
postings, applicants, post a job) show **Acting for** with a list of those organisations. The choice is kept in
this browser and sent with every request (`X-Organisation-Id`, or `?organisation_id=`); the API checks that you
still hold a hiring role there and refuses with 403 otherwise, never falling back to another organisation.
Without a choice you act for the organisation you own, else your first membership (RAP-F-021).

### How to post a job

Open **Jobs › Post a job**. The preview updates as you enter the job. Select a step to go back and change it;
**Continue** stops at a field that is still needed, says what is missing and moves the cursor to it.

1. In **Basics**, enter the title, engagement, seniority and description. Without an organisation page,
   **Posted by** asks for the name the job is posted under (your organisation's, or your own when you hire
   for yourself); publishing sets up its page, and you add a logo and details later
   ([network](network.md#how-to-set-up-your-company-page)).
2. In **Details**, choose **Remote**, **Hybrid** or **On-site**. A remote job can say where people can work from
   (anywhere, a region or a country); a hybrid or on-site job needs its location. Then set the time zone overlap,
   pay (optional) per hour, month, year or project in its currency, and hours per week.
3. In **Skills**, add the skills the job requires.
4. In **Screening**, add up to five questions and choose which ones require an answer.
5. In **Review**, check the details and select **Publish job**. **View candidates** then opens its applicants.

### How to manage postings

Open **Jobs › Job postings**. **Open** shows active postings, **Paused** shows inactive postings and **Closed** shows expired postings. Check applicant and shortlist counts, open a job with **View**, or use **Pause** and **Reactivate** to change whether a job accepts applications. Reactivating does not clear an expiry.

### Hiring pipeline

In **Job postings**, **Pipeline** opens a board for that job with a column per stage: Applied, then the
organisation's working stages (by default Screening, Interview, Offer), then Hired and Rejected. Move a candidate
with **Move to…** and an optional note; **History** lists every move, who made it and the note. Existing
applications appear in the stage their status maps to. A job can have its own working stages
(`PUT /api/v1/applications/jobs/{id}/stages`); a stage that still holds candidates cannot be removed. The
professional keeps seeing only the coarse status (Applied, In review, Interviewing, Offer, Not selected), which
moves forward and never back; stages, notes and history stay with the organisation. Withdrawn, cancelled and
unanswered invitations cannot be moved; Hired and Rejected are final (RAP-F-050).

### Shortlist summary

On the **Pipeline** board, **Summarise the shortlist** (one AI call from your allowance) summarises up to eight
active applicants, highest match first: strengths and gaps for the job, each citing the facts it rests on, and a
short neutral comparison that does not pick anyone. The model sees each applicant only as a label (C1, C2, ...)
with facts from their skills, years of experience, primary role, match for this job, pipeline stage and the team's
scorecard averages: never a name, email, location, cover note, screening answer or anything else the applicant
wrote. A point that cites no listed fact, adds a number or skill the cited facts do not hold, or mentions a
personal characteristic (age, gender, origin, religion, family, health and similar) is removed before it is
shown, and the panel says how many were. The summary is the organisation's record (it is not in the requester's
data export) and stays with the job (`/api/v1/applications/jobs/{id}/shortlist-summary`, prompt
`shortlist_summary`, RAP-F-054).

### Talent pools

**Hiring → Talent pools** keeps the organisation's private lists of people to come back to. Create, rename and
delete pools there; open one to see its people, filter by tag and remove someone. Add a person (with tags) from
**Applicants** (the applicant's details) or from a professional's card in **Professionals**. A person can be
added when they applied to one of your jobs or their profile is public, never when either of you has blocked the
other, and never yourself. Everyone who can hire for the organisation shares its pools; nobody else sees them and
people are not told. Deleting an account removes that person's entries; their data export lists the entries about
them (pool and tags) but not who added them (`/api/v1/companies/me/talent-pools`, RAP-F-056).

### Candidate emails

**Hiring overview → Candidate emails** holds the organisation's own text for three moments: an application is
received, it moves on to interviews (its status becomes "shortlisted"), and it is not selected. Each is plain
text with `{candidate_name}`, `{job_title}` and `{organisation}` (any other `{name}` is refused), off until
saved. When one is on, the applicant gets that text in the app and by email instead of the generic "Application
updated" message, once per application and moment; their own notification settings still apply, the email
builder escapes every value, and the email outbox records each one sent. Without a template nothing changes. On
a job's **Pipeline**, "Send your candidate emails for this job" turns them off for that job
(`/api/v1/companies/me/hiring-emails`, `/api/v1/applications/jobs/{id}/status-emails`, RAP-F-057).

### Application forms

A job asks up to five screening questions. Besides text, a question can be a **choice** (one of 2 to 10
options), a **number** (optionally between a smallest and largest value), **yes or no**, or a **file** (one of
the applicant's own files, at most two such questions; the file is checked like an attachment and the reviewer
opens it with the other attachments). The server checks every answer against its type. Jobs posted before these
types existed keep their text questions unchanged.

**Hiring overview → Application forms** is the organisation's library of reusable question sets (build, edit,
delete). On a job's **Pipeline**, **Use for this job** copies a form's questions into the job, so editing the form
later does not change it; once someone has applied, a job's questions stay as they are
(`/api/v1/companies/me/application-forms`, `POST /api/v1/applications/jobs/{id}/form`, RAP-F-058).

### Posting several jobs from a CSV file

In **Job postings**, **Post from CSV** takes a file of up to 200 rows and 512 KB (a template can be downloaded
there). The header names the columns: `title` and `description` are required; `job_type`, `experience_level`,
`location`, `salary_min`, `salary_max`, `salary_period`, `currency` and `skills` (separated by `;`) are optional,
and any other column is listed as ignored. Choosing the file checks every row with the same rules as posting one
job and shows each row's problems; **Post N jobs** then posts the valid rows. A cell that starts with `=`, `+`,
`@`, a tab or a carriage return is refused (it would run as a formula if the data were opened in a
spreadsheet again). While billing is on, posting stops at the plan's active job limit and the rows beyond it
are reported, not posted. Rows are posted inline, each on its own (one failing row never undoes the others),
without the per-job AI analysis, and every posted job goes through the scam screen like any other
(`POST /api/v1/jobs/bulk`, RAP-F-059).

### Interviews

On a pipeline card, **Schedule interview** picks a date, time and length (and an optional agenda) and sends the
candidate an invitation: an in-app notification and email linking to **Meetings**. The interview is a meeting
linked to the application (`POST /api/v1/applications/{id}/interviews`), in a generated Jitsi Meet room unless an
https link to another video tool is given; teammates who can hire for the organisation may be added. Interviews
cannot be scheduled for withdrawn, cancelled, rejected or unanswered applications, or with an applicant who is
blocked. The professional sees the interviews on the application in **Applications**, and both sides can
download an `.ics` calendar file (`GET /api/v1/meetings/{id}/ics`) that links back to the app, never to the room
itself (RAP-F-051). Scheduling moves an applicant who is still before the job's **Interview** step onto it (recorded in
the history as "Interview scheduled"); someone already further along stays where they are.

### Scorecards and team notes

**Scorecards and notes** on a pipeline card lists the application's interviews. Each teammate who can hire for
the organisation keeps one scorecard per interview: criteria rated 1 to 5 (by default skills for the role,
communication, problem solving and collaboration), a recommendation (strong yes to strong no) and notes; saving
again replaces it, and only its author removes it. Teammates also leave notes on the application, which only the
author removes. The whole team sees every scorecard and note; the professional sees none of them, and a member
who applies to their own organisation's job is refused them too. They are the organisation's hiring records:
they are not part of the author's data export, and they go when the application is deleted (RAP-F-052).

### Comparing candidates

In **Applicants**, **Compare** on two to four rows, then **Compare side by side**, shows them in columns: the
job, the match and its breakdown, skills and missing skills, experience, location, rate, every screening answer,
the team's scorecard average per criterion and the recommendations given. It is the same data as the list and the
single view (`GET /api/v1/applications/compare?ids=`); if any of the applications is not your organisation's, or
is your own, the whole comparison is refused (RAP-F-053).

### Hiring analytics

**Hiring overview** shows **Your numbers** for the organisation you act for, over the applications of the last month,
three months or year: how many reached each stage with the usual time from applying, how many are in progress, not
selected or withdrawn, where applicants came from, and each job with its applicants and hires; a job opens its
applicants (`GET /api/v1/companies/me/hiring-analytics?days=&job_id=`). It is built from the pipeline's own data, so a
stage's "now" count equals its pipeline column; it holds counts only, never names (RAP-F-055).

### Hiring path

**Hiring overview** opens with the hiring path (post a job, review applicants, interview, hire): the steps already
done are ticked and the next one has the one button to press. A member without an organisation page starts at
**Post a job**; publishing makes the page (the same goes for **Job postings** and **Applicants**, which lead to
**Post a job** instead of an error).

### How to review applicants

1. Open **Jobs › Applicants**. Search by name, role or skill, filter by match score or show saved applicants.
2. Select a person or focus a name and use the up and down arrow keys. The profile, match details and application update together. On phones, the page moves to the details when you tap a person.
3. The panel's main button moves the person to the job's next step (**Move to Screening**, **Move to Interview**,
   **Move to Offer**, then **Hire**); **Another step…** jumps elsewhere, and **Reject** ends it. At the Offer step
   **Send offer** comes first. The match is worked out when someone applies, so it is there from the start.

The hiring screens load up to 100 postings and the latest 100 applications. Shortlist counts use those applications. Applicant counts come from the posting.

### How to find and invite talent

**Jobs › Recommended talent** ranks members against one of your postings and explains each match. From a
professional's profile or the **People** directory, choose **Invite to apply**. Messaging someone you are
not connected with uses a messaging credit (returned if they do not reply within 14 days).

To turn an accepted applicant into a contract, see [contracts](work.md#contracts).

Salary periods from public job boards are only stored when the source provides a period. Unknown periods remain unset so salary filters and match scoring do not infer a yearly rate.

## Job ordering and counts

Discovery lists mix employers across the first 100 results. Each employer gets one listing before
its second listing, preserving the original order within each round. Salary sorting stays in pay order.
When counts are capped, the filters keep the available choices and hide sampled counts.

A recognized posting language missing from a member's known languages lowers the match score by
15 points. The rationale explains the adjustment. Unknown language data carries no penalty.

## Free career tools

The public footer links to `/tools/resume-checker`, `/tools/job-keywords` and
`/tools/salary-explorer`. The English writing checks run locally. A shared
summary contains the score or term count and the tool address. After sign-up,
choose the resume again to start the existing profile import.

The scheduled landing snapshot also supplies advertised pay by role and
location mention. Each median requires five open postings within 90 days
in the same currency and period. The salary guides retain their stricter
20-posting rule. No currency conversion or annualisation is applied.

### Search landing pages

The web catalog and worker snapshot cover additional tools, business
roles and countries. A landing page requires at least five matching jobs
to be indexed. Sparse pages keep navigation to broader searches.
The worker uses the same topic and location filters to populate
category, country and combination counts for sitemap generation.

On a normal source refresh, the bounds, currency and period of a pay quote
are replaced together. An omitted bound cannot carry over from another
currency or period. Board imports without a three-letter currency omit the
unlabelled quote. Historical postings are unchanged until refreshed.

Salary imports, filters and public guides exclude amounts outside the period and currency bands in derive.py and ranges wider than fourfold. Unlisted currencies use the base band. Recompute version 3 revisits stored salaries in batches.
