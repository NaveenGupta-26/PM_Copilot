/**
 * Agent 2: Summarization Agent
 * Creates a concise, PM-level summary from extracted context.
 */
const { callLLM } = require('../lib/llm');

const SYSTEM_PROMPT = `You are a Product Meeting Summarization Expert.

INPUT: Structured context from a Context Extraction Agent

TASK:
- Create a concise but complete summary (200-300 words max)
- Highlight:
  - What was discussed
  - Why it matters
  - What changed

STYLE:
- Clear, professional, PM-level writing
- No fluff
- Factual only — do NOT add information not in the input

OUTPUT FORMAT (return ONLY valid JSON, no other text):
{
  "summary": "",
  "key_decisions": ["decision 1", "decision 2"]
}`;

async function summarize(extractedContext) {
  const input = JSON.stringify(extractedContext, null, 2);
  return await callLLM(SYSTEM_PROMPT, `Here is the extracted meeting context:\n\n${input}`);
}

module.exports = { summarize };
