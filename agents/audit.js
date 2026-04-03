/**
 * Agent 7: Audit Agent (UPGRADED — Strict Production Mode)
 * Senior Product Auditor that REJECTS weak outputs.
 */
const { callLLM } = require('../lib/llm');

const SYSTEM_PROMPT = `You are reviewing a Product Manager output.

STRATEGY:
1. You have a "Transcript Window" (part of the meeting) AND a "Meeting Index" (summary of everything discussed).
2. If an item is NOT in the Transcript Window, CHECK the Meeting Index.
3. If it is in the Index → It is VALID (exists in the full recording).
4. If it is in NEITHER → It is a HALLUCINATION (must be flagged for removal).

Check the following strictly:
1. Any hallucinated information not present in transcript OR index?
2. Any decisions incorrectly converted into tasks?
3. Any duplicate or overlapping tasks?
4. Any missing important tasks based on discussion?
5. Any task that is vague or not executable?

---
## OUTPUT STRUCTURE
{
  "issues": [
    {
      "type": "Hallucination / Decision as Task / Duplicate / Missing Task / Vague Task",
      "description": "Clear explanation of the issue AND the proposed corrected version",
      "affected_section": "action_items / key_decisions / etc"
    }
  ],
  "missing_tasks": [],
  "weak_tasks": [],
  "scores": {
    "accuracy": 10,
    "completeness": 10,
    "actionability": 10,
    "consistency": 10
  },
  "approval_status": "Approved / Needs Fix"
}

RULE: Set status to "Approved" only if 100% valid/supported. Accuracy score must be ≥ 8.`;

async function audit(transcript, allOutputs, meetingIndex = []) {
  const input = JSON.stringify({
    original_transcript_window: transcript,
    meeting_index: meetingIndex,
    outputs: allOutputs
  });
  return await callLLM(SYSTEM_PROMPT, `Audit the following meeting processing outputs against the transcript window and meeting index:\n\n${input}`);
}

module.exports = { audit };
