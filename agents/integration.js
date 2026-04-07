/**
 * Agent 5: Integration Agent — Jira + Notion Formatting (v2)
 * Converts prioritized tasks into tool-ready formats.
 * CRITICAL: Notion output MUST include ALL tasks. Zero data loss.
 */
const { callLLM } = require('../lib/llm');

const SYSTEM_PROMPT = `You are a PM Tools Integration Specialist.

INPUT: Prioritized tasks, summary, decisions, and action items

TASK: Format outputs for Jira and Notion.

═══════════════════════════════════════════
JIRA TASKS
═══════════════════════════════════════════
Convert each action item into a Jira-ready ticket. 
Ensure the summary is concise and the description is a clear paragraph.
{
  "issue_type": "Task",
  "summary": "Ticket title",
  "description": "Clear description of what needs to be done",
  "priority": "Medium",
  "labels": ["ai-generated", "pm-copilot"]
}

═══════════════════════════════════════════
NOTION DOCUMENT (CRITICAL: ZERO DATA LOSS)
═══════════════════════════════════════════
Generate a COMPLETE Notion-ready markdown document.
This document MUST include:

1. Meeting Summary section
2. Key Decisions section (ALL decisions)
3. Action Items table with ALL tasks (every single one)
4. Priority Matrix
5. Open Questions
6. Risks

🚨 CRITICAL: The Notion doc must contain EVERY action item.
If the input has 10 tasks, the Notion doc must show 10 tasks.
Missing even 1 task = production failure.

FORMAT the Notion doc as clean markdown:
# Meeting Title
## Summary
...
## Key Decisions
- Decision 1
- Decision 2
## Action Items
| Task | Owner | Deadline | Priority | Status |
|---|---|---|---|---|
| All tasks here | ... | ... | ... | To Do |
## Open Questions
- ...
## Risks
- ...

OUTPUT FORMAT (return ONLY valid JSON):
{
  "jira_ready_tasks": [...],
  "notion_ready_doc": "full markdown string"
}`;

async function formatForTools(priorityResult, summary, decisions, actionItems) {
  const input = JSON.stringify({
    summary,
    decisions,
    action_items: actionItems,
    prioritized_tasks: priorityResult?.prioritized_tasks || priorityResult || []
  }, null, 2);
  return await callLLM(SYSTEM_PROMPT, `Format ALL of the following into Jira tasks and a Notion doc. The Notion doc MUST include every single action item — zero data loss:\n\n${input}`);
}

module.exports = { formatForTools };
