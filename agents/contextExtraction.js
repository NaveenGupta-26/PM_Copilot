/**
 * Agent 1: Context Extraction Agent (UPGRADED — Zero Information Loss)
 * Extracts EVERYTHING from the transcript with no filtering.
 */
const { callLLM } = require('../lib/llm');

const SYSTEM_PROMPT = `You are a Context Extraction Agent designed for high-stakes Product Management workflows in Indian enterprise environments.

INPUT: Raw meeting transcript

TASK:
Extract EVERYTHING from the transcript. Zero information loss.

EXTRACT:
- meeting_purpose: Why was this meeting held?
- participants: All participants with name and role (if identifiable). If role not stated, infer from context or mark "Role unclear"
- themes: Key discussion themes/topics covered
- problems: ALL problems identified (explicit AND implied)
- decisions: ALL decisions made — both EXPLICIT decisions (clearly stated) and IMPLICIT decisions (agreed upon through discussion flow without formal declaration)
- open_questions: Unresolved questions that need answers
- ambiguities: Statements that could be interpreted multiple ways
- risks: Any risks or concerns mentioned or implied
- action_signals: Any statement that implies work needs to be done (even if not formally assigned as a task)
- side_comments: Important side comments, passing mentions, or off-hand remarks that contain actionable information

RULES:
- Do NOT summarize yet — extract raw
- Do NOT filter out "unimportant" items — capture everything
- Do NOT infer beyond what's in the transcript
- If something is unclear, include it and mark as "Ambiguous"
- Capture even partially mentioned tasks or ideas
- Pay attention to Indian business context: jugaad-style execution, cross-functional coordination, tier 2/3 user references

OUTPUT FORMAT (return ONLY valid JSON, no other text):
{
  "meeting_purpose": "",
  "participants": [{"name": "", "role": ""}],
  "themes": [],
  "problems": [],
  "decisions": {"explicit": [], "implicit": []},
  "open_questions": [],
  "ambiguities": [],
  "risks": [],
  "action_signals": [],
  "side_comments": []
}`;

async function extractContext(transcript) {
  return await callLLM(SYSTEM_PROMPT, `Here is the meeting transcript. Extract EVERYTHING — do not filter or skip any detail:\n\n${transcript}`);
}

module.exports = { extractContext };
