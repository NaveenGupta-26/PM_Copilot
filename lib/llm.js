/**
 * LLM Wrapper — Groq Cloud (FREE, blazing fast)
 * 
 * Optimized for 6,000 TPM limit (Free Tier).
 * Includes automatic minification and throttling.
 */

const GROQ_BASE = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = process.env.GROQ_MODEL || 'llama-3.1-8b-instant';
const MAX_RETRIES = 12; // High retries for long meetings
const TPM_LIMIT = 5500; // Safe buffer for 6k limit
let tokensUsedInCurrentMinute = 0;
let lastResetTime = Date.now();

function getApiKey() {
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    throw new Error('GROQ_API_KEY not set.');
  }
  return key;
}

/**
 * Throttle — Ensures we don't exceed the TPM limit.
 */
async function throttle(estimatedTokens) {
  const now = Date.now();
  if (now - lastResetTime > 60000) {
    tokensUsedInCurrentMinute = 0;
    lastResetTime = now;
  }

  // If a single request is larger than the entire TPM limit, we have a PROBLEM.
  // We'll warn, reset the timer, but allow it to attempt (it might fail at API level).
  if (estimatedTokens > TPM_LIMIT) {
    console.warn(`\n⚠️ [LLM] SINGLE REQUEST (${estimatedTokens} est. tokens) EXCEEDS TPM LIMIT (${TPM_LIMIT}). This may fail at the API level.`);
    if (tokensUsedInCurrentMinute > 0) {
      const waitTime = 60000 - (now - lastResetTime) + 1000;
      console.warn(`[LLM] Waiting ${Math.ceil(waitTime/1000)}s for a fresh minute reset...`);
      await new Promise(r => setTimeout(r, waitTime));
    }
    tokensUsedInCurrentMinute = 0;
    lastResetTime = Date.now();
  } 
  else if (tokensUsedInCurrentMinute + estimatedTokens > TPM_LIMIT) {
    const waitTime = 60000 - (now - lastResetTime) + 2000; // +2s padding
    console.warn(`\n⏳ [LLM] TPM Buffer reached (${tokensUsedInCurrentMinute} used, requesting ${estimatedTokens}). Waiting ${Math.ceil(waitTime/1000)}s...`);
    await new Promise(r => setTimeout(r, waitTime));
    tokensUsedInCurrentMinute = 0;
    lastResetTime = Date.now();
  }

  tokensUsedInCurrentMinute += estimatedTokens;
}

/**
 * Call Groq with a system prompt and user input.
 */
async function callLLM(systemPrompt, userInput) {
  const apiKey = getApiKey();
  
  // 1. Minify user input (no pretty printing)
  const cleanInput = typeof userInput === 'string' ? userInput : JSON.stringify(userInput);
  
  // 2. Estimate tokens (4 chars = 1 token approx)
  const totalLength = systemPrompt.length + cleanInput.length;
  const estimatedTokens = Math.ceil(totalLength / 4) + 1200; // Buffer for response

  // 3. Throttle based on TPM
  await throttle(estimatedTokens);

  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: cleanInput }
  ];

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(GROQ_BASE, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: MODEL,
          messages,
          temperature: 0.1,
          max_tokens: 3000,
          response_format: { type: 'json_object' }
        })
      });

      if (res.status === 429 || res.status === 413) {
        const retryAfter = parseInt(res.headers.get('retry-after') || '45');
        console.warn(`[LLM] Resource/Rate limit (Status ${res.status}), waiting ${retryAfter}s...`);
        await new Promise(r => setTimeout(r, retryAfter * 1000));
        continue;
      }

      if (!res.ok) {
        const errText = await res.text();
        const status = res.status;
        
        // If it's a structural 400 or 401, fail early.
        if (status === 400 || status === 401) {
          throw new Error(`Groq API Fatal Error (${status}): ${errText}`);
        }

        // For everything else (503, 504, 502, 413, etc.), warn and retry.
        console.warn(`[LLM] API Error (${status}), retrying in ${attempt + 1 * 5}s...`);
        await new Promise(r => setTimeout(r, (attempt + 1) * 5000));
        continue;
      }

      const data = await res.json();
      const content = data.choices?.[0]?.message?.content || '';

      if (data.usage) {
        const u = data.usage;
        process.stdout.write(`⚡ [LLM] Tokens: ${u.prompt_tokens} in (+${u.completion_tokens} out) | TPM Current: ${tokensUsedInCurrentMinute}\r`);
      }

      return extractJSON(content);
    } catch (err) {
      console.error(`\n[LLM] Attempt ${attempt + 1} failed:`, err.message);
      if (attempt === MAX_RETRIES) {
        throw new Error(`LLM call failed after ${MAX_RETRIES + 1} attempts: ${err.message}`);
      }
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
}

function extractJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/);
    if (codeBlockMatch) {
      try { return JSON.parse(codeBlockMatch[1].trim()); } catch {}
    }
    const jsonMatch = text.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (jsonMatch) {
      try { return JSON.parse(jsonMatch[1]); } catch {}
    }
    console.warn('\n[LLM] Could not parse JSON from response');
    return { raw: text };
  }
}

module.exports = { callLLM };
