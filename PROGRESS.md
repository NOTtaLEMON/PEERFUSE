# Progress log

### 2027-01-01, night (Asia/Kolkata)
- Did: The AI now refuses requests that are not about studying, or that try to give it orders; the site shows a clear message instead. The final wording got 9 of 9 real AI test requests right
- Status: On track
- Next: Switch on the per-user daily AI limit if the site stays online
- Deadline: none known
- Blockers: none

### 2027-01-01 (Asia/Kolkata)
- Did: Buddy search now uses a list of students per subject instead of downloading every profile; same matches as before in 894 simulated searches
- Did: Published the strict database rules; until today the live database still had the November rules, which let any signed-in user change anything
- Status: On track
- Next: Try search, requests, chat and group rooms with two real accounts under the strict rules; run tests/rules.test.js with the emulator
- Deadline: none known
- Blockers: none

### 2026-12-29, evening (Asia/Kolkata)
- Did: Added 36 sample students to the live database so all 54 subjects have matches (17 did before); each is marked isSample so they can be removed and left out of any count of real users
- Status: On track
- Next: Rehearse with two real accounts; check whether the AI server on Render can be reached from the demo network
- Deadline: presentation on 2026-12-30
- Blockers: AI server on Render was behind a Cloudflare bot check when last tried

### 2026-12-29 (Asia/Kolkata)
- Did: Moved video calls to another Jitsi server because meet.jit.si was down; the server is now one setting in js/config.js, and the site names it
- Did: Rebuilt the research paper PDF with the faculty guide as fifth author, in the same Times font as the team's Overleaf print; Overleaf zip updated
- Status: On track
- Next: Rehearse a video call with two laptops, camera and microphone on; confirm the guide's email for the author block
- Deadline: presentation on 2026-12-30
- Blockers: none

### 2026-12-22 (Asia/Kolkata)
- Did: Rebuilt the site as a study platform: 8 engineering domains, subject pages, group study rooms, buddy chat, shared study space and progress page
- Did: Fixed the matching bugs (time zones, quiz levels, same-name students), locked down the database rules, and added tests
- Status: Not committed or deployed yet
- Next: Deploy backend, database rules and site together; update the simulation figures in the paper and report (68.8% to 86.6% is now 71.2% to 88.0%)
- Deadline: none known
- Blockers: none

### 2026-12-21 (Asia/Kolkata)
- Did: Added the faculty guide as fifth author of the research paper; centred the author rows; rebuilt the PDF and Overleaf zip
- Status: On track
- Next: Confirm the guide's department and email for the author block
- Deadline: none known
- Blockers: none

### 2026-12-17 (Asia/Kolkata)
- Did: Cut the final DTL presentation to 20 slides: 4 on the need-finding survey, 6 on Survey B and matching results; positive verbatim feedback only; new features-wanted chart and simulated matching-results slide; 36-slide version kept
- Status: On track
- Next: Team rehearsal; add real usage counts from the Firebase console if wanted
- Deadline: none known
- Blockers: none

### 2026-12-17 (Asia/Kolkata)
- Did: Built the final DTL presentation (36 slides, same RVCE template) covering all five Design Thinking phases: Empathize, Define, Ideate, Prototype and Test/Iterate
- Did: All survey numbers updated to the final counts (202 + 56); old Google Forms chart images replaced with fresh pies; new slides for the problem statement, ideas weighed, survey-to-design mapping, one matching slide, app screenshots, Survey B results, concerns, quotes and what changed
- Status: On track
- Next: Team rehearsal of the final presentation; fill the report's declaration date before printing
- Deadline: none known
- Blockers: none

### 2026-12-16 (Asia/Kolkata)
- Did: DTL poster Problem Definition: added a survey pie chart (89% study alone) and shortened the text to four one-line findings; built on the team's latest poster edits
- Status: On track
- Next: Team review of poster and report; fill the declaration date before printing
- Deadline: none known
- Blockers: none

### 2026-12-16 (Asia/Kolkata)
- Did: DTL report chapter 1 now argues the problem from the preliminary survey (new 1.2 with 4 figures incl. pie charts); section 4.4 expanded with Survey B pies/bars and a 10-row finding-to-design table
- Did: Cut report formulae from 12 to 2 (total score and time-of-day rule), rest rewritten as plain text; contents page updated (24 pages)
- Status: On track
- Next: Team review of the report; fill the declaration date before printing
- Deadline: none known
- Blockers: none

### 2026-12-16 (Asia/Kolkata)
- Did: Updated the team's DTL report with real survey results (new section 4.4 with two charts and a finding-to-design table), societal relevance, 13 verified references and corrected contents page
- Did: Updated the team's DTL poster: survey-based problem definition, survey chart in results, survey-led conclusions and 6 verified references (layout unchanged)
- Status: On track
- Next: Team review of the updated report and poster; fill the declaration date before printing
- Deadline: none known
- Blockers: none

### 2026-12-16 (Asia/Kolkata)
- Did: Analysed both survey exports (202 + 56 responses) into deliverables/survey/PeerFuse_Survey_Findings.md for LLM context
- Did: Rewrote the paper to be survey-led and less technical (new survey section, finding-to-design table, societal relevance section); repackaged the Overleaf zip, old version kept as peerfuse_paper_technical_v1.tex
- Status: On track
- Next: Update report and poster to the new survey numbers and reference list; fill remaining placeholders
- Deadline: none known
- Blockers: none

### 2026-12-15 (Asia/Kolkata)
- Did: Paper references moved to BibTeX (17 entries, each checked online); related work rewritten around peer tutoring and group-formation research
- Did: Dropped 3 old references that could not be verified (Tolmie 1996, Cheung 2011, Okely 2024) and corrected Zhao 2021 (IEEE SmartWorld, pp. 598-605)
- Did: Packaged the paper for Overleaf (deliverables/paper/peerfuse_overleaf.zip: main.tex + references.bib)
- Status: On track
- Next: Update the report and poster reference lists to match the paper; fill the remaining placeholders
- Deadline: none known
- Blockers: none

### 2026-12-15 (Asia/Kolkata)
- Did: Wrote the research paper in LaTeX (IEEE format, 6 pages, formulae and TikZ/pgfplots diagrams) and built its PDF
- Did: Built the EL report (Word + PDF, sample report's format) and the EL poster (RVCE template, pptx + PDF) in deliverables/
- Did: Added simulate_current_matching.js; re-ran 500-profile simulation of the current formula (time weight 30 -> 50 lifts same-slot best matches 68.8% -> 86.6%)
- Status: On track
- Next: Fill the placeholders (guide name, course name/code, poster theme, declaration date) and confirm teammates' emails in the paper
- Deadline: none known
- Blockers: none

### 2026-12-13 (Asia/Kolkata)
- Did: Find Buddy form now drives the matching formula (skill pairing mode, time of day, timing importance; time of day weighted 50, up to 75), pushed as bf9ebc3
- Did: Traced where feedback is stored (Realtime Database `feedback/<id>`) and documented the scoring formula for the demo
- Status: On track
- Next: Run one real logged-in match search with two test accounts to check the new form choices and the "x / max pts" card
- Deadline: none known
- Blockers: none
