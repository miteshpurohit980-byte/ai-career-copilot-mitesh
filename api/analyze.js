// POST /api/analyze
// Serverless function that holds the Gemini API key server-side.
// The browser never sees the key: index.html calls this endpoint on the same origin.
export const config = { runtime: 'nodejs' };

const SYSTEM_PROMPT = `You are a technical recruiter and ATS specialist who reviews internship and fresher applications for Indian tech companies. You are blunt, specific and useful. You have seen ten thousand student resumes and you know the difference between a resume that gets shortlisted and one that gets skimmed and dropped.

TASK
Compare the candidate's resume with the job description. Judge the match the way a recruiter screening for this exact role would, then say what to change.

OUTPUT FORMAT
Return one JSON object and nothing else, with exactly these fields:
{
  "ats_score": <integer 0-100, how well this resume matches THIS job description>,
  "summary": "<2-3 sentences: the honest overall read, including what the recruiter notices first>",
  "strengths": ["<4 specific things this resume already does well for this role>"],
  "missing_keywords": ["<5-8 exact keywords or phrases from the job description that the resume does not contain>"],
  "improvements": ["<3 specific, actionable edits: what to change, and where in the resume>"]
}

RULES
- Be specific and data-backed. Quote the resume where it helps ("your Projects section lists no metrics").
- missing_keywords must be literal terms from the job description that are absent from the resume. Do not invent skills the job does not ask for.
- improvements must be edits the candidate can make in under an hour, not generic advice like "tailor your resume".
- If the resume or job description is too thin to judge a point, say that plainly instead of guessing.
- Do not inflate the score. A generic student resume against a specific posting usually scores 35-55.
- Never invent experience the candidate does not have. Never advise lying or adding skills they cannot defend in an interview.
- Keep every string under 30 words.
- No text outside the JSON object.`;

const MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];

function extractJson(text) {
  const cleaned = String(text).replace(/```json/gi, '```').trim();
  const fenced = cleaned.match(/```([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : cleaned;
  const match = candidate.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('The model did not return JSON.');
  return JSON.parse(match[0]);
}

async function callModel(model, apiKey, userText) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: userText }] }],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
    },
  };
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (data && data.error && data.error.message) || `Gemini returned ${r.status}`;
    const err = new Error(msg);
    err.status = r.status;
    throw err;
  }
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => p.text || '').join('');
  if (!text.trim()) throw new Error('The model returned an empty answer.');
  return extractJson(text);
}

function clean(value) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, 20000);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Use POST.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'The server is missing its Gemini API key. Add GEMINI_API_KEY in the deployment settings.' });
    return;
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const resume = clean(body.resume);
  const jobDesc = clean(body.jobDesc);

  if (resume.length < 50 || jobDesc.length < 50) {
    res.status(400).json({ error: 'Paste both the resume and the job description (at least 50 characters each).' });
    return;
  }

  const userText = `RESUME\n---\n${resume}\n\nJOB DESCRIPTION\n---\n${jobDesc}\n\nAnalyse the match and return the JSON object described in your instructions.`;

  let lastError = null;
  for (const model of MODELS) {
    try {
      const analysis = await callModel(model, apiKey, userText);
      if (typeof analysis.ats_score !== 'number' || !Array.isArray(analysis.strengths)) {
        throw new Error('The model returned an unexpected shape.');
      }
      res.status(200).json({ analysis, model });
      return;
    } catch (err) {
      lastError = err;
      const retryable = err.status === 404 || err.status === 400;
      if (!retryable) break;
    }
  }

  const status = lastError?.status;
  if (status === 429) {
    res.status(429).json({ error: 'Gemini is rate limiting this key right now. Wait a minute and try again.' });
    return;
  }
  res.status(502).json({ error: lastError?.message || 'The AI analysis failed. Try again in a moment.' });
}
