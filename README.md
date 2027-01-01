# PeerFuse

A study platform for engineering students. Pick a subject, then find a study buddy, take a quiz, revise a topic or join a group study room.

## What it does

- **Subjects by domain**: 8 engineering domains, each with its own subjects. Everything starts from a subject.
- **Study buddies**: students are matched on opposite strengths, study time and optional preferences. They connect when a request is accepted.
- **Shared study space**: chat, video call, focus timer, goals and shared notes for each pair.
- **Group study rooms**: one open video room per subject, showing who is there.
- **Practice**: AI-written quizzes with explanations, plus notes, flashcards and practice questions.
- **Progress**: quiz scores by subject, study time, and what to work on next.

## Run it locally

You need Python 3.11 or newer.

```bash
git clone https://github.com/NOTtaLEMON/PEERFUSE.git
cd PEERFUSE
python -m http.server 8000
```

Open http://localhost:8000. Sign-in uses the project's real Firebase database. The AI features use the hosted backend unless one is running on your computer; see [backend/README.md](backend/README.md).

### With test data only

The Firebase emulators keep test accounts away from the real database. They need Node.js, Java 21 and the Firebase CLI (`npm install -g firebase-tools`).

```bash
firebase emulators:start --project demo-peerfuse --only auth,database
```

Then open http://localhost:8000/?emulator. To act as two students at once, open http://127.0.0.1:8000/?emulator in a second tab. Data is gone when the emulators stop.

## Tests

```bash
node --test tests/logic.test.js tests/search.test.js
python -m unittest discover tests
firebase emulators:exec --project demo-peerfuse --only auth,database "node --test tests/rules.test.js"
```

## Deploy

Release these three together, because the new site and the new database rules depend on each other:

1. **Backend**: deploy `backend/` on Render. Set `AI_API_KEY`, and set `ALLOWED_ORIGINS` to the site's address.
2. **Database rules**: `firebase deploy --only database --project YOUR_PROJECT_ID`
3. **Site**: publish the repository's static files on any web host, and add the site's domain under Firebase Authentication > Settings > Authorized domains.

The buddy search reads the subject lists under `subjects/` in the database. Saving a profile keeps them up to date. To fill them for profiles that were saved before the lists existed, run this after step 2, and once more after step 3:

```bash
node tools/build-subject-lists.js --write
```

Without `--write` it only says what it would change.

The Firebase settings in `js/config.js` are public by design. `database.rules.json` is what protects the data, so never open the rules up to make something work.

## Code

| Path | What is in it |
|---|---|
| `index.html`, `css/app.css` | Page shell and all styling |
| `js/app.js` | Which screen belongs to which address, menu, sign-in state |
| `js/views/` | One file per screen or group of screens |
| `js/data.js` | Everything that reads or writes Firebase or calls the backend |
| `js/catalog.js` | Domains and subjects. Add new subjects here |
| `js/matching.js` | Matching score |
| `js/subject-lists.js` | Which students are on which subject's lists |
| `tools/build-subject-lists.js` | Fills or repairs the subject lists in the database |
| `js/study-text.js` | Reads quizzes and flashcards out of AI text |
| `js/core.js` | Safe HTML templates, messages, maths and Markdown |
| `backend/app.py` | AI requests |
| `simulate_*`, `test_negative_marking.py` | Matching experiments for the report |

## Team

- **Anand**: buddy-finding logic, frontend architecture
- **Rishabh**: Firebase integration
- **Anushka and Shreya**: UI/UX and HTML design
- **Aravind**: AI integration and surveys

This project is for educational purposes.
