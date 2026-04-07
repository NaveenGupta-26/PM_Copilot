/**
 * Agent 4: Prioritization Agent (v2)
 * Prioritizes ONLY executable tasks (not decisions).
 */
const { callLLM } = require('../lib/llm');

const SYSTEM_PROMPT = `You are a Product Prioritization Specialist.

INPUT: Action items from a meeting

TASK: Prioritize ONLY executable tasks using impact/effort analysis.

ERROR: You must preserve the EXACT 'title' for each task. Do NOT change a single character of the title.
CRITICAL RULES:
- Only prioritize TASKS (things someone must DO).
- Do NOT include decisions or constraints.
- PRESERVE the exact title from the input for each item.
- EXACT labels for priority: "Critical", "High", "Medium", "Low".
- EXACT labels for impact/effort: "High", "Medium", "Low".

PRIORITIZATION LADDER:
- Critical: P0 - Immediate launch blocker (e.g. "Fix login bug")
- High: P1 - Key stakeholder requirement (e.g. "Add dashboard")
- Medium: P2 - Essential feature (e.g. "Update styles")
- Low: P3 - Minor polish (e.g. "Fix typo")

OUTPUT FORMAT (return ONLY valid JSON):
{
  "prioritized_tasks": [
    {
      "title": "EXACT TITLE FROM INPUT",
      "priority": "Critical/High/Medium/Low",
      "impact": "High/Medium/Low",
      "effort": "High/Medium/Low",
      "type": "Epic/Story/Task",
      "group": "Engineering/Marketing/Product/Ops/Sales"
    }
  ]
}`;

async function prioritize(actionResult) {
  const items = actionResult?.action_items || actionResult || [];
  const input = JSON.stringify({ action_items: items }, null, 2);
  return await callLLM(SYSTEM_PROMPT, `Prioritize these action items. Remember: only include executable TASKS, not decisions or constraints:\n\n${input}`);
}

module.exports = { prioritize };
