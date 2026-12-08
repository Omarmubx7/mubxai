# Feature usage report (production, read-only)

Measured 2026-12-08 from the production database inside a `BEGIN READ ONLY` transaction. Nothing was written.
"Users" means distinct accounts. Windows count back from today. 233 accounts in total: 61 new in the last 90 days, 5 in the last 30.

**Caveat:** the last 30 days are quiet for almost everything, because the last real activity peak was 7–19 Nov. The 90-day column is the more honest view of what students use.

| Feature | Where | Users 90d | Events 90d | Users 30d | Last used | Verdict |
|---|---|---|---|---|---|---|
| Course tracker (tick courses) | `/` | 41 | 773 progress saves | 1 | 10 Nov | **Keep** — the core feature |
| Pick a major | `/` major select | 56 | 61 | 1 | 9 Nov | Keep |
| Planner: semesters | `/planner/semesters` | 19 (46 ever) | 22 created | 1 | 9 Nov | Keep, improve (few return) |
| Planner: courses in semesters | semester page | 46 ever | 103 created | 4 | 9 Nov | Keep |
| Planner: grades on courses | semester page | — | 10 of 183 courses graded | — | — | **Improve** (almost nobody enters grades) |
| Exam dates on courses | course page | — | 27 of 183 courses | — | — | Improve |
| GPA history / CGPA | dashboard | 45 ever | 49 snapshots | — | 7 Nov | Keep |
| AI: generate schedule | tracker / planner | 7 | 11 ok + 1 error | 1 | 14 Nov | Keep, watch |
| AI: suggest courses | tracker | 6 | 8 | 1 | 14 Nov | Keep, watch |
| Resources library | `/resources` | 5 uploaders | 254 files (all one batch) | 0 uploads | 3 Nov | Keep; usage by *readers* unknown until new tracking |
| Report a resource | resource card | 0 | 0 ever | 0 | never | Candidate to simplify |
| Course notes | planner course | 4 ever | 5 notes | 0 | 3 Nov | **Candidate to remove** |
| Semester notes | semester page | 0 | 0 ever | 0 | never | **Candidate to remove** |
| Study sessions / study log | `/planner/study-log` | 0 | 1 ever | 0 | 24 Jul | **Candidate to remove** |
| Gamification (XP, levels) | `/planner/gamification` | 20 levelled | 40 level-ups | 0 | 7 Nov | Improve or remove; XP comes passively from other actions |
| Badges / quests | gamification | 1 badge ever, 2 open quests | — | 0 | 24 Jul | **Candidate to remove** |
| Google Calendar sync | `/planner/settings` | 5 connected ever | 5 events | 0 | 26 Jul | **Candidate to remove** |
| Study plan (old vs 2008) choice | `/` dialog | every profile is still unset | — | — | — | New feature; not deployed long enough to judge |
| Credentials login / claim ID | `/login` | 15 registrations + 2 logins (90d) | — | — | 10 Nov | Keep |

Majors on record: computer science 56, data science 28, cybersecurity 19, electrical 7, mechanical 5, energy 3, industrial 2, computing BSc 1, game design 1.

## Not measurable yet (no trace in the database today)
- Tracker views (by level / category / tree) and the course map
- The GPA calculator (the modal and `/gpa-calculator`): it runs entirely in the browser
- Reading or downloading resources; searching the resources library
- Content pages: majors, FAQ, how-it-works, about
- How long people stay, and what they open but don't save

The new analytics fill these in.

## Why the old visitor numbers can't be trusted
`visitor_logs` shows 6,060 "visits" in 30 days, but only **44 distinct IP addresses**, including 2,116 on 18 Nov alone. Each row is a throttled beacon with no page, no user and no visitor ID, so these are not people or sessions. The heatmap also used UTC hours, which are 3 hours off for Jordan.
