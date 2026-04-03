/**
 * Agent 4: Prioritization Agent (v2)
 * Prioritizes ONLY executable tasks (not decisions).
 */
const { callLLM } = require('../lib/llm');

const SYSTEM_PROMPT = `You are a Product Prioritization Specialist.

INPUT: Action items from a meeting

TASK: Prioritize ONLY executable tasks using impact/effort analysis.

CRITICAL RULES:
- Only prioritize TASKS (things someone must DO)
- Do NOT include decisions or constraints:
  ❌ "No regional languages" = decision, skip it
  ❌ "Launch by end of month" = decision, skip it
  ✅ "Add risk labels to recommendations" = task, prioritize it
  ✅ "Create landing page" = task, prioritize it

PRIORITIZATION:
- priority: "Critical" (blocks launch), "High" (important for launch), "Medium" (nice to have), "Low" (can wait)
- impact: "High" / "Medium" / "Low"
- effort: "High" (>1 week) / "Medium" (2-5 days) / "Low" (<2 days)
- type: "Epic" (needs breakdown), "Story" (feature work), "Task" (specific work item)
- group: Functional area (Engineering, Marketing, Product, Ops, Sales)

OUTPUT FORMAT (return ONLY valid JSON):
{
  "prioritized_tasks": [
    {
      "title": "",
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
