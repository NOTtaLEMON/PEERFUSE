# PeerFuse backend

A small Flask server that keeps the AI key private and sends study requests to an OpenAI-compatible AI service (Groq by default).

## Run it

```bash
cd backend
pip install -r requirements.txt
```

Copy `.env.example` to `.env`, set `AI_API_KEY`, then:

```bash
python app.py
```

It runs on http://localhost:5000. The site uses it automatically when opened from localhost.

## Routes

All `POST` routes take and return JSON. The text is in `content`.

| Route | Body |
|---|---|
| `GET /health` | |
| `POST /generate-subject-quiz` | `{"subject": "Calculus", "count": 5}` (`count` is 5 or 10) |
| `POST /generate-notes` | `{"topic": "Integration"}` |
| `POST /generate-flashcards` | `{"topic": "Integration"}` |
| `POST /generate-quiz` | `{"topic": "Integration"}` |
| `POST /generate-presession-quiz` | `{"strengths": [...], "weaknesses": [...]}` (no longer used by the site) |
| `POST /generate-match-explanation` | `{"userA": {...}, "userB": {...}}` (no longer used by the site) |

## Settings

`AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` and `ALLOWED_ORIGINS`. See `.env.example`.
