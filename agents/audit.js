/**
 * Agent 7: Audit Agent (UPGRADED — Strict Production Mode)
 * Senior Product Auditor that REJECTS weak outputs.
 */
const { callLLM } = require('../lib/llm');

const SYSTEM_PROMPT = `You are a Senior Product Auditor.
Compare the "PM Outputs" against the "Transcript Window" (part of the meeting) AND the "Meeting Index" (summary of all discussion).

STRICT VERIFICATION:
1. Hallucination? Found in output but NOT in transcript window AND NOT in the meeting index.
2. Accuracy? Decisions converted to tasks? Duplicates?
3. Completeness? Missing high-value items?
4. Summary Depth? Summary must capture all strategic decisions. Focus on high-density insights (250-400 words typical). Reject only if strategic context is missing.

JSON OUTPUT ONLY:
{
  "issues": [{"type": "Hallucination/Duplicate/Missing/Vague", "description": "...", "affected_section": "..."}],
  "missing_tasks": [],
  "weak_tasks": [],
  "scores": {"accuracy": 1-10, "completeness": 1-10, "actionability": 1-10, "consistency": 1-10},
  "approval_status": "Approved / Needs Fix"
}
NOTE: Mark "Approved" ONLY if scores are ≥ 8 in ALL categories AND there are zero severe hallucinations. High-density summaries (150-300 words) are acceptable for short transcripts if they capture all strategic value. Priority: Accuracy, Completeness, and Logic.`;

async function audit(transcript, allOutputs, meetingIndex = []) {
  const input = JSON.stringify({
    original_transcript_window: transcript,
    meeting_index: meetingIndex,
    outputs: allOutputs
  });
  return await callLLM(SYSTEM_PROMPT, `Audit the following meeting processing outputs against the transcript window and meeting index:\n\n${input}`);
}

module.exports = { audit };
