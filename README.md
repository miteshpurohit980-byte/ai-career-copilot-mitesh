# Career Copilot — AI resume analyser

Final project for the ApnoAI AI/ML track (December 2026 cohort): a resume analyser that compares a resume against a job description and returns an honest, structured read on the match.

**Live:** https://ai-career-copilot-mitesh.vercel.app

## What it does

Paste a resume and a job description, press Analyze, and get back:

- an **ATS-style match score** (0–100) for that specific posting
- a 2–3 sentence **summary** of how a recruiter would read the resume
- four **strengths** the resume already has for this role
- the **missing keywords** — literal terms from the job description that the resume does not contain
- three **specific improvements**, each an edit that takes under an hour

Built on the ApnoAI starter UI (HTML/CSS/JS), with the AI layer rebuilt so the Gemini key never reaches the browser.

## Architecture

```
index.html          the UI (starter layout, restyled)
api/analyze.js      serverless function: holds the key, calls Gemini, returns JSON
package.json        ESM module type for the function
```

- The page POSTs `{resume, jobDesc}` to `/api/analyze` on the same origin.
- `api/analyze.js` reads `GEMINI_API_KEY` from the environment, calls `generativelanguage.googleapis.com` with `responseMimeType: application/json`, and returns the parsed object.
- The key lives in a Vercel environment variable. It is in neither the repo nor the page source — the brief's "hide your API key" step, done properly for a static site.
- Model fallback: `gemini-flash-latest`, then `gemini-3.1-flash-lite`, then `gemini-2.5-flash`. During testing the newest flash model returned 503s under load, so the function tries the next one instead of failing.
- Friendly errors for rate limits (429) and busy models (503) instead of a raw stack trace.

## The system prompt

A technical recruiter and ATS specialist for Indian internship and fresher roles. The prompt uses the ROLE + TASK + FORMAT + RULES structure:

- strict JSON schema, no prose outside it
- keywords must be literal terms from the job description that are absent from the resume
- improvements must be edits doable in under an hour
- explicit rules against inflating the score ("a generic student resume against a specific posting usually scores 35–55") and against advising the candidate to invent experience

The prompt lives server-side in `api/analyze.js`, so visitors cannot edit it from the page.

## Evaluation — 5 resumes, 3 job descriptions

| Resume | Job | Score | What the output caught |
|---|---|---|---|
| B.Tech AI/ML, ML projects | ML intern | 65 | Asked for train/test methodology and stakeholder-facing evidence; named NLP/FastAPI as present, SQL as thin |
| Frontend fresher, React projects | Frontend intern | 45 | Flagged no TypeScript/testing, weak evidence of accessibility work |
| Statistics graduate, Power BI | Data analyst intern | 55 | Missing "data discrepancies", "weekly reports", "correlation", Tableau |
| B.Tech IT, TensorFlow projects | ML intern | 45 | No internship, no evaluation metrics, no stakeholder communication |
| Backend fresher, Node/Mongo | Frontend intern | 45 | Named the real gap: no CSS, responsive design or accessibility — the resume is backend-only |

The scores track how close each resume actually is, and every "missing keyword" was a term genuinely absent from that resume. The backend-to-frontend mismatch scoring 45 with the correct reason was the test that showed the prompt was judging the match rather than the candidate.

## Run locally

```bash
npm i -g vercel
vercel dev          # needs GEMINI_API_KEY in .env.local
```

## Credit

Built by **Miteshkumar Purohit** · ApnoAI AI/ML Intern, December 2026 · [apnoai.com](https://apnoai.com)
