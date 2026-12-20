# The desk

How the desk finds cases. The weekly routine around it is in [operations.md](operations.md#the-desks-weekly-run); what counts as a case is in [data-model.md](data-model.md#what-counts-as-a-case).

## The funnel

Most AI layoff news is not a doorman case. Many large cuts fund AI investment or restructure a company, and AI does not take over the cut roles' work, so there is no automatic door. A doorman case needs AI doing a role's visible task. The desk narrows the news in stages, cheapest first:

| Stage | Who | Cost | Does |
|---|---|---|---|
| 1. Sweep | Code, and DeepSeek search | $0.00075 per DeepSeek search; the rest free | Fetches news searches (`desk/queries.ts`) from Google News, GDELT, Hacker News and DeepSeek; merges duplicates |
| 2. Triage | Jev | Fractions of a cent per lead | Judges each headline: is it a named organisation's AI-linked reduction, what kind of news, how AI relates to the roles, which roles, which organisation, how many |
| 3. Priority | Code | Free | Weighs Jev's answers into a doorman priority (`doormanPriority` in `desk/triage.ts`) and groups leads by organisation |
| 4. Assessment | Agent (DeepSeek Flash, D-021) | About $0.03 per organisation | Researches the lead and rates its doorman fit from 0 to 3, using `desk/prompts/assess.md` |
| 5. Drafting | Agent (DeepSeek Flash) | About $0.07 per case | Writes the case from the sources' numbered sentences (`desk/prompts/draft.md`), citing sentences by number; code copies each cited sentence in as the quote |
| 6. Checks | Jev and code | Under $0.001 per case | The [publishing checks](engineering.md#publishing-checks); failures go back to the writer once, then are removed |
| 7. Review | DeepSeek search, an agent, Jev and code | $0.02 to $0.10 per case | Each published case: news since its last check and readers' error reports, [below](#following-up-a-case) |

Commands:

```sh
node desk/sweep.ts --size full --days 30 --sources gnews,gdelt,hn,deepseek --budget 0.30
node desk/assess.ts --top 4 --budget-each 0.35 --budget 1.50
node desk/draft.ts --assessment .desk-runs/<run>/assessments/<org>.json --budget 1.50 --publish
```

A backfill looks further back for named organisations. Each `--query` replaces the standard searches; Google News accepts windows of years. A prefix picks the edition: `no:`, `sv:` or `da:`, and English without one:

```sh
node desk/sweep.ts --days 1100 --sources gnews --budget 0.30 --query 'Klarna AI assistant customer service staff' --query '...'
node desk/assess.ts --only 'klarna,salesforce' --top 2 --budget 1.00
```

The first backfill (2026-10-21) searched ten organisations. The assessor rated four for drafting. Three passed every check: CBA, Klarna and Salesforce. Duolingo stopped at the quote check, because one cited sentence was not on the archived copy of its source. IBM was rated watch, and Atlassian and Lufthansa were rejected, because no source names the tasks AI took over.

The second backfill (2026-10-21) added Nordic searches and European banks. ING (anti-money-laundering checks) and Duolingo were published. Duolingo had stopped at the quote check twice because of a bug, not the source: a tag between a link and the full stop left a space behind ("filings ."), so the quote did not match. The match now drops spaces next to punctuation on both sides (`src/lib/quotes.ts`). Allianz Partners was rated watch. Telenor was rejected only because its Norwegian stories could not be opened through Google News' redirect links; it is worth a search by hand. Göteborgs-Posten, Commerzbank, Danske Bank and Paf were rejected, because no source names the work AI took over.

## DeepSeek search (2026-10-21)

Google News gives each story as a redirect link. Fetching one returns a page of script with no publisher address, so the assessor could not open Telenor's Norwegian coverage. DeepSeek's Search API returns each result's real address, publisher and date, takes `lang:` and `after:` operators, and costs $0.00075 per search that finds something. `desk/deepseek.ts` is its door: each request reserves its price against the run's budget, an empty or refused request is settled at nothing, and a request with no answer is counted as possibly charged and not resent. The key is `DEEPSEEK_API_KEY`, from the environment or the Keychain item Conductor keeps it in.

The same seven Nordic searches through DeepSeek alone gave 135 leads with publisher addresses, and four new organisations the Google News round had not surfaced: Telenor Norge with 16 reports, Dinero, Intrum and Uber. Telenor's own press release, a primary source, was among them. The assessor rated Telenor, Dinero and Intrum watch and rejected Uber. Results include low-quality machine-translated aggregators, so the assessor still filters.

`node desk/search.ts 'query lang:no after:2024-01-01'` searches by hand; `--fetch <url>` returns a page as Markdown, with its punctuation escaped (`\.`), so text from it is not yet used for quote checks.

`node desk/weekly.ts --budget 3` runs every stage in order ([operations.md](operations.md#the-desks-weekly-run)). Each command takes a `--budget` in dollars for the whole run. Every Jev and Claude call reserves its most possible cost against it before it starts, and a call that would pass it is refused (`desk/budget.ts`). Stopping a command with Ctrl-C stops the Claude processes it started.

Archiving uses Save Page Now with Jan's archive.org keys, read from the Keychain (service `archive.org`, accounts `s3-access` and `s3-secret`) at the moment of use. Without them, anonymous saving is tried, and it often fails.

Runs are written to `.desk-runs/`, which git ignores, because leads are unconfirmed claims about named companies. The sweep moves runs older than 30 days to the Trash.

## Why each stage asks what it asks

- **Jev selects, code finds.** Jev is weak at reading numbers and long lists of names out of text. Code finds every capitalised name and every number in a headline, and Jev picks the organisation and the headcount from those candidates. `src/lib/leads.ts` holds the candidate finders.
- **Mechanism decides more than size.** A cut of 30,000 that funds AI investment scores below a cut of 45 where a voice bot answers the calls. `mechanismWeight` gives "AI does the roles' work" full weight and "cuts fund AI" little.
- **Roles that deal with people carry the most hidden work.** `roleWeight` ranks customer-facing roles first.
- **The assessor rates the question, not the outcome.** A change that holds up is as useful to the ledger as one that fails. The assessor rates how clearly a case shows "what else was the person doing?"
- **Quotes are checked against the page.** `src/lib/quotes.ts` matches a quote word for word against the fetched page, ignoring only markup, case, spacing and typographic marks.

## Following up a case

Most coverage stops on the day of the cut, so the review is the part of the desk the ledger exists for. `desk/review.ts` reviews one case; the weekly run reviews every case ([operations.md](operations.md#the-desks-weekly-run)).

1. **Find.** Code searches each of the case's watch queries through DeepSeek from a week before its last check, and adds the week's news about the organisation and any links readers sent. Pages the case already cites are left out, and so is a searched page with no date, since every source is dated. At most eight pages are read.
2. **Read.** Each page is fetched (or its Wayback copy) and split into sentences. A link a reader sent has no headline or date, so they come from the page itself (`src/lib/page-facts.ts`).
3. **Decide.** An agent (DeepSeek Flash) sees the case as it stands, each statement with its quote and its place (`next[1][0]`), the new pages, and any error reports (`desk/prompts/review.md`). It answers with what to add, what to remove and why, fields to change, new open questions, and an answer to each report.
4. **Check.** Every added statement passes the same checks as a new case (`desk/checks.ts`); failures go back to the agent once, then are dropped. A removal that writes a correction needs a second judge (see [engineering.md](engineering.md#publishing-checks)). The new sources the additions cite are archived, and each quote must be on the archived copy. Together they must include one primary source or two independent reports, as a new case's sources must; otherwise the new material waits for a later week.
5. **Trim.** When the case would pass its limit of 15 statements, Jev rates how much a reader needs each sentence (`neededQuestion` in `desk/statement-check.ts`), and code removes the least needed until it fits (`trimForLength`). It takes a sentence only from the end of its paragraph, because later sentences lean on earlier ones, so a paragraph shrinks from its end. It skips a removal that would leave a name or a "this" hanging elsewhere, and keeps at least one sentence in each section. The agent removes only what its news supersedes.
6. **Apply.** Code applies the answer to the case (`desk/review-apply.ts`) and renders it with the same renderer as a new case. A case read back and rendered again is the same file, so the diff holds only what the review changed. The case checks run before it is written.

When nothing new is found, a case that is due by the schedule gets a new `lastChecked` date and nothing else; one that is not due is left alone. A correction's words are written by code, from what was removed or changed, so a reader's report or a model never writes text on the page. A case over its limit is trimmed at its next review, whether or not news was found.

### What the first reviews showed (2026-11-12)

Dry runs on CBA, Konecta and Telenor, $0.02 to $0.10 each.

| Finding | Consequence |
|---|---|
| A reading point stores its source, not a quote. The first version showed the agent that source's first sentence as the point's quote, and the agent removed CBA's reading point as unsupported, with a correction | Reading points are shown with their source and no quote, and cannot be removed as unsupported. A sentence goes as unsupported only when Jev agrees |
| Given a CommBank release on self-service, the agent added it as news; with the rule that news is about the cut roles, their work or the system that took it over, it added nothing | The prompt says what counts as news for a case |
| Konecta's review added two Italian reports (a hundred staff moving to Turin, 1,500 more redundancies expected) and trimmed background to stay within 15 statements | Follow-up works across languages, with the quote kept in the source's language |
| Trimming Telenor, the agent removed the sentence that introduced its managing director and kept a later one naming her, and removed the chatbot sentence that a later "this would also reduce" leaned on | `hangingProblems` refuses such removals |
| Trimming Konecta, the agent cut the paragraph on the Italian plan and kept Konecta's global figures, against the prompt; across three rounds its choices did not follow the rules | Trimming moved from the agent to Jev and code. The agent no longer removes for length |
| Jev's first rating of what a reader needs ranked reports of trouble low: Mercado Libre customers reaching a person only after insisting (0.33), TikTok restoring 8.8 million removed videos (0.14) | The question names those reports as what the ledger exists for; they then rated 0.86 and 0.76, while background such as a company's size stayed under 0.1 |
| The first full run (14 cases, $0.43) added follow-ups from E24, La Stampa and L'Unione Sarda, and also from content sites retelling older news: an "AI case study" blog for CBA, a review blog for Duolingo | New material must meet the source rule on its own new sources; the prompt asks for primary sources and outlets that report for themselves |
| The second run held DNB's E24 report back under the source rule, but the agent's new open questions still named what it reported; ABN AMRO's second source was Microsoft's own case study, published on GitHub, counted as a news report | When no new material is left, the case keeps its open questions; the prompt says a vendor's case study is not a source |
| The second run stopped when DeepSeek's balance ran out (HTTP 402). A failed review leaves the case as it was and the run reports the failure | A review whose searches all fail keeps the date of the last check, since nothing was checked |
| Trimming Mercado Libre from 29 to 15 sentence by sentence left "After the call", "The message" and "those accounts" pointing at removed sentences, which `hangingProblems` cannot see | The trim removes only the last sentence left in a paragraph, so nothing inside a paragraph hangs |

## What the first test showed (2026-10-19)

Small run: 3 searches, Google News, 7 days. 69 leads, Jev triage in 3 seconds for $0.004. Large run: 13 searches, three sources, 30 days. 537 leads after merging, Jev triage in 22 seconds for $0.034. Six assessments cost $1.14, between 32 and 108 seconds each.

| Finding | Consequence |
|---|---|
| Jev's headline judgments matched a hand review on the question asked. Its misses were headlines that name no organisation | Leads marked as reversals or aftermath with no organisation named go to the assessor anyway |
| Headlines rarely say which roles were cut or whether AI does their work; most came back "vague" and "mixed" | The assessor, which reads the articles, makes the doorman judgment |
| The assessor rejected cuts where AI is only mentioned, and recommended a case where the company's own release names the tasks AI agents took over | The doorman filter works at this stage |
| About half of the assessor's "verbatim" quotes were not word for word on the page; one changed "says" to "said" | Quotes must be selected from the page's sentences by code and Jev, never written by the drafting agent |
| Some publishers refuse automated fetches (HTTP 403) | Fall back to the Wayback Machine copy for page text |
| GDELT refused most requests (HTTP 429) even at one request every 5.5 seconds | Retry GDELT with back-off |
| One organisation split into groups under name variants ("DNB" and "DNB Bank") | Merge names where one is the start of the other, or ask Jev whether two names are the same organisation |
| A plan to replace support staff with AI was dropped before any roles were cut; the assessor rejected it under the inclusion rule | Correct. The ledger finds cases where roles were cut and monitors them; plans dropped before a cut stay out (decided 2026-10-19) |

## What the first drafting run showed (2026-10-19)

The DNB case went from assessment to a published case file in under a minute, for $0.17 to $0.29 of Claude and under $0.001 of Jev per run.

| Finding | Consequence |
|---|---|
| The release's text sat in a `<pre>` block inside a Next.js data block, so paragraph extraction found 2 sentences | `articleSentences` also reads `<pre>`, `articleBody` in structured data, and article HTML in Next.js data, and keeps whichever gives the most sentences |
| Given only the quote, Jev failed true statements that named the publisher or the date ("DNB said ...", "On 6 October ...") | Jev now sees the source's publisher, date and kind with each quote. First-draft failures fell from 5 of 12 to 1 of 12 |
| One revision round fixed every remaining failure in two of three runs; in the third, the update could not be supported and the case was not published | The pipeline fails closed: a case without a supported update or doorman reading is never written to `src/content/cases/` |
| All quotes in the published case were found on the archived copy | Publishing check 2 holds when quotes are copied by code |
| The only readable source was DNB's own release; Norwegian coverage was blocked or never searched | Add Norwegian and other Scandinavian searches to the sweep, and use Wayback copies for blocked publishers |

## Nordic searches and name merging (2026-10-19)

The sweep now runs Norwegian, Swedish and Danish searches in each language's own Google News edition (`desk/queries.ts`). In the first run they found about a dozen Norwegian reports on DNB that the English searches missed, including the finance union Finansforbundet criticising the cut. Jev's headline triage handled Norwegian and Swedish headlines as well as English ones.

Name variants now merge into one group (`sameOrganisation` in `src/lib/leads.ts`): "DNB", "DNB Bank" and the Scandinavian possessive "DNBs" became one group of 21 reports. Headlines that name no organisation but report a reversal or its aftermath now go to the assessor too.

Much Norwegian business coverage is behind paywalls (marked "(+)" in headlines). The assessor does not rely on a headline it could not open, so paywalled follow-ups appear as things to watch for rather than as reported facts. GDELT refusals are now retried after 10, 20 and 40 seconds.

## Junior intake (2026-10-21)

A sweep for organisations hiring fewer juniors, graduates or interns because of AI (15 searches in English, Norwegian, Swedish and Danish, two years) gave 738 leads. Of eight assessed, MinterEllison, an Australian law firm that cut its graduate intake by a third as AI took over junior document review, was rated watch: no firm statement was found. The rest were rejected. For PwC UK, KPMG UK, Deloitte UK and Wipro the reasons given were the economy, low attrition or weak demand, and the AI link was commentary. Anthropic's reported fall in junior posts is described as correlation, with redeployment first. Most coverage of junior hiring and AI is trend reporting rather than a named organisation linking its own intake to AI.

The assessor reads "roles reduced" as existing roles. The inclusion rule also counts posts left unfilled on purpose, which covers junior intake; if junior cases become a category, the assessment prompt should say so.

Two fixes came from these runs. The assessor now puts reports with a direct publisher address ahead of Google News redirect links (`readableFirst` in `desk/clusters.ts`). An assessment whose answer is malformed, such as a source with no quote, now fails for that organisation alone, keeping what it cost, instead of stopping the run.

## Wider languages and outsourcing hubs (2026-10-21)

The desk searches in 16 languages (`editionIds` in `desk/queries.ts`): English, Norwegian, Swedish, Danish, German, French, Spanish, Dutch, Italian, Portuguese, Japanese, Korean, Chinese (mainland and Taiwan), Hindi and Polish. A prefix picks one: `--query 'fr:…'`. Taiwan's Google News edition is its own; DeepSeek has one code for Chinese, so `tw` searches DeepSeek as `zh`. Cases are written in English whatever the source's language. The Philippines and India, where much of the world's call-centre work is done, publish their business news in English, so they are reached by English searches aimed at them, not by a language.

One sweep in the eight European and Asian languages (1,494 leads) put twelve organisations forward; Flash rated ten for drafting. Konecta, Mercado Libre, TikTok and Nielsen Italy were published. The Chinese, Hindi and Polish sweep (945 leads) mostly found stories already in the ledger, retold; of seven new organisations only Visa was rated watch.

## Archiving and what the checks cannot see (2026-10-21)

- **archive.org rate-limits reads too.** On 2026-12-20 a weekly run read dozens of archived copies in minutes; archive.org refused some, and the quote check counted each as unreadable, dropping the news found for CCF, DNB and Duolingo and both new cases (Ford, ConnectWise), though every copy read fine minutes later. The reader (`waybackReader` in `desk/checks.ts`) spaces its reads at least five seconds apart, waits and tries again on a busy answer or none, and fails at once only on a copy that is not there. The burst still got the desk's client throttled for hours, while other clients on the same machine were answered; the desk does not dress its requests as another client to get past a limit. When the archive refuses anyway, nothing is lost: a review that held news back keeps the case's last-checked date, so the next search covers that news again (`checkedDate`), and a draft refused by the archive is not remembered as assessed, so the next run tries it again (`forgetAssessed`).
- **archive.org rate-limits.** Drafts run in parallel archive many pages at once and get HTTP 429, so every source fails to archive. Draft one case at a time, a minute apart. Some sites refuse archiving outright (MarketScreener; some investor-results pages), and a case that needs them cannot publish until another source carries the same facts.
- **A capture of another page.** Save Page Now once reported an analytics frame inside a Yahoo article as the page it saved. The archiver now accepts only a capture of the source's own site, and the case check `archive-other-site` holds every published source to it.
- **A page that changed.** A France 3 article was edited after the draft read it, and the quoted sentence vanished from both the page and its archive. The quote check is right to stop such a case; it needs a fresh draft from the current text.
- **A real quote about something else.** The checks prove that each quote exists and supports its statement. They cannot tell whether the quote is about this case. Drafts used a union's general remark about voice bots (Atlassian), a supplier that lost Telenor as a client (Telenor), a contract that moved to Deloitte (Konecta), and a fatal crash with no stated link to the cuts (TikTok). Each was removed by hand before publishing, and the drafting prompt now says to cite only sentences about this organisation's change. Every case is read before it is published.

The eight cases that waited for a retry were all published on 2026-11-12. They were drafted one at a time, for $0.68 in all. Most needed a source swapped, not a fix:

- **Dukaan.** Two sources had no date in the assessment; each page's own `datePublished` gave it. AppSumo was dropped because its text sits only in Next.js data, which the quote check strips. Trustpilot was dropped because it refuses fetching.
- **Le Progrès.** Drafted again from the current text, and passed the first time.
- **ABN AMRO.** Every archived copy was read this time. The cited earnings-call transcript on StockAnalysis refuses archiving; the bank's own release on Ariva carries the same facts.
- **CCF.** Its AFP copy keeps an HTML entity in every accented letter, and La Revue du Digital's page now shows other articles. Le Figaro's copy of the same AFP dispatch replaced both.
- **Teleperformance.** No archivable copy of the investor pages was found. The case rests on L'Informé, CGT FAPT, a written question in the National Assembly, ICI and TP's own release. The Portuguese dismissal of 2025 was left out: TP gave a business reason, and no source tied it to AI.
- **Izzi.** Xataka México and El Tiempo Monclova replaced the earnings-call transcript.
- **Sparebanken Norge.** Finansavisen's copy of the announcement redirects, so it could not be archived either. The case rests on reporting from five outlets. MarketScreener did accept a save that day, for an ABN AMRO page.
- **IBM.** The case study's page gives its own date (2026-07-16) in its metadata; the assessor had left it empty.

Reading the drafts found one more thing the checks cannot see: quotes that keep HTML entities such as `&eacute;`, which the page shows as written. Those statements were removed before publishing; the Mercado Libre case still shows three. Drafting now runs the case checks before publishing, so a case that would break the build stays a draft.

