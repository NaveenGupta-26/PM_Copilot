/**
 * PM Copilot — Express Server + Orchestrator
 * Coordinates 8 agents in sequence with audit/correction loop.
 */
require('dotenv').config();
const express = require('express');
const path = require('path');

// Agents
const { extractCore } = require('./agents/coreExtraction');
const { cleanupData } = require('./agents/cleanup');
const { prioritize } = require('./agents/prioritization');
const { formatForTools } = require('./agents/integration');
const { writeEmail } = require('./agents/communication');
const { audit } = require('./agents/audit');
const { correct } = require('./agents/correction');
const { synthesize } = require('./agents/synthesizer');
const { splitTranscript } = require('./lib/chunker');

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_CORRECTION_LOOPS = 3;

app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', agents: 8, model: process.env.GROQ_MODEL || 'llama-3.1-8b-instant', backend: 'Groq (free)' });
});

/**
 * Main processing endpoint — Server-Sent Events for real-time progress.
 */
app.post('/api/process', async (req, res) => {
  const { transcript } = req.body;

  if (!transcript || transcript.trim().length < 20) {
    return res.status(400).json({ error: 'Transcript is too short. Provide at least 20 characters.' });
  }

  // Set up SSE
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  const sendEvent = (type, data) => {
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
  };

  try {
    // Helper: safely extract from agent response
    const safe = (result, key, fallback) => {
      if (!result || typeof result !== 'object') return fallback;
      return result[key] !== undefined ? result[key] : fallback;
    };

    const delay = (ms) => new Promise(r => setTimeout(r, ms));

    // ── Agent 1: Extraction Strategy (Chunked vs Single) ──
    const CHUNK_THRESHOLD = 12000; // ~3000 tokens
    let coreResult = {};
    
    if (transcript.length > CHUNK_THRESHOLD) {
      sendEvent('progress', { agent: 1, name: 'Processing Chunks (Long Meeting)', status: 'running' });
      const chunks = splitTranscript(transcript, 8000, 500);
      const chunkResults = [];
      
      for (let i = 0; i < chunks.length; i++) {
        sendEvent('progress', { agent: 1, name: `Processing Chunk ${i+1}/${chunks.length}`, status: 'running' });
        const res = await extractCore(chunks[i]);
        chunkResults.push(res);
      }
      
      sendEvent('progress', { agent: 1, name: 'Synthesizing Master Plan', status: 'running' });
      coreResult = await synthesize(chunkResults) || {};
    } else {
      sendEvent('progress', { agent: 1, name: 'Context Extraction', status: 'running' });
      coreResult = await extractCore(transcript) || {};
    }
    
    sendEvent('progress', { agent: 1, name: 'Context Extraction', status: 'done' });
    sendEvent('agent_output', { agent: 1, name: 'Context Extraction', data: coreResult });

    // Extract variables from the master response
    const summary = safe(coreResult, 'summary', '');
    const keyDecisions = safe(coreResult, 'key_decisions', []);
    const meetingIndex = safe(coreResult, 'verification_index', []);
    let actionItems = safe(coreResult, 'action_items', []);
    let openQuestions = safe(coreResult, 'open_questions', []);
    let risks = safe(coreResult, 'risks', []);

    await delay(1500);
    // ── Pre-Output Formatting: Cleaning & Validation (Agent 2) ──
    sendEvent('progress', { agent: 2, name: 'Data Cleanup', status: 'running' });
    const cleanedResult = await cleanupData(actionItems, keyDecisions, openQuestions, risks) || {};
    sendEvent('progress', { agent: 2, name: 'Data Cleanup', status: 'done' });
    sendEvent('agent_output', { agent: 2, name: 'Data Cleanup', data: cleanedResult });

    // Ensure we use the CLEANED data exclusively from here out
    actionItems = safe(cleanedResult, 'action_items', actionItems);
    openQuestions = safe(cleanedResult, 'open_questions', openQuestions);
    risks = safe(cleanedResult, 'risks', risks);

    // Mock progress 3 to maintain UI alignment
    sendEvent('progress', { agent: 3, name: 'Action Items (Cleaned)', status: 'running' });
    await delay(300);
    sendEvent('progress', { agent: 3, name: 'Action Items (Cleaned)', status: 'done' });
    sendEvent('agent_output', { agent: 3, name: 'Action Items (Cleaned)', data: { action_items: actionItems } });

    await delay(1500);

    // ── Prioritize the CLEANED items (Agent 4) ──
    sendEvent('progress', { agent: 4, name: 'Prioritization', status: 'running' });
    const priorityResult = await prioritize(actionItems) || {};
    sendEvent('progress', { agent: 4, name: 'Prioritization', status: 'done' });
    sendEvent('agent_output', { agent: 4, name: 'Prioritization', data: priorityResult });

    await delay(1500);

    // ── Agent 5: Jira + Notion ──
    sendEvent('progress', { agent: 5, name: 'Jira + Notion', status: 'running' });
    const integrationResult = await formatForTools(
      priorityResult,
      summary,
      keyDecisions,
      actionItems
    ) || {};
    sendEvent('progress', { agent: 5, name: 'Jira + Notion', status: 'done' });
    sendEvent('agent_output', { agent: 5, name: 'Jira + Notion', data: integrationResult });

    await delay(1500);

    // ── Agent 6: Stakeholder Email ──
    sendEvent('progress', { agent: 6, name: 'Stakeholder Email', status: 'running' });
    const emailResult = await writeEmail(
      summary,
      keyDecisions,
      actionItems
    ) || {};
    sendEvent('progress', { agent: 6, name: 'Stakeholder Email', status: 'done' });
    sendEvent('agent_output', { agent: 6, name: 'Stakeholder Email', data: emailResult });

    // Extract email — handle multiple response shapes
    let emailData = '';
    if (emailResult.stakeholder_email) {
      emailData = emailResult.stakeholder_email;
    } else if (emailResult.subject || emailResult.body) {
      emailData = { subject: emailResult.subject || '', body: emailResult.body || '' };
    } else if (emailResult.email) {
      emailData = emailResult.email;
    }
    
    // Assemble full output
    let fullOutput = {
      summary: summary,
      key_decisions: keyDecisions,
      action_items: actionItems,
      prioritized_tasks: safe(priorityResult, 'prioritized_tasks', []),
      jira_ready_tasks: safe(integrationResult, 'jira_ready_tasks', []),
      notion_ready_doc: safe(integrationResult, 'notion_ready_doc', ''),
      stakeholder_email: emailData,
      open_questions: openQuestions,
      ambiguities: safe(coreResult, 'ambiguities', []),
      risks: risks,
      verification_index: meetingIndex
    };

    // ══════════════════════════════════════════════════════
    // Agent 7 + 8: MANDATORY 3-Pass Audit → Correction
    // ALL 3 PASSES RUN. No skipping. No time limits.
    // Each pass improves accuracy toward 100%.
    // ══════════════════════════════════════════════════════
    let auditResult = null;
    const allAuditResults = [];

    for (let pass = 1; pass <= MAX_CORRECTION_LOOPS; pass++) {
      // ── AUDIT ──
      sendEvent('progress', { agent: 7, name: `Audit (Pass ${pass}/${MAX_CORRECTION_LOOPS})`, status: 'running' });

      // For Audit/Correction, use a SAFE window of the transcript to avoid 413
      // We take the head and tail of the transcript (most important for context/conclusion)
      const safeTranscript = transcript.length > 12000 
        ? transcript.substring(0, 6000) + "\n... [LONG TRANSCRIPT OMITTED] ...\n" + transcript.substring(transcript.length - 6000)
        : transcript;

      let rawAudit = null;
      while (!rawAudit) {
        try {
          rawAudit = await audit(safeTranscript, fullOutput, fullOutput.verification_index) || {};
        } catch (retryErr) {
          console.warn(`[Audit Pass ${pass}] Failed: ${retryErr.message} — retrying...`);
          await delay(10000);
        }
      }

      auditResult = {
        pass: pass,
        scores: rawAudit.scores || {},
        issues: rawAudit.issues || [],
        missing_tasks: rawAudit.missing_tasks || [],
        weak_tasks: rawAudit.weak_tasks || [],
        approval_status: rawAudit.approval_status || 'Needs Fix'
      };
      allAuditResults.push(auditResult);

      sendEvent('progress', { agent: 7, name: `Audit (Pass ${pass}/${MAX_CORRECTION_LOOPS})`, status: 'done' });
      sendEvent('agent_output', { agent: 7, name: `Audit (Pass ${pass}/${MAX_CORRECTION_LOOPS})`, data: auditResult });

        // ── CORRECTION (always runs after each audit, except the final pass) ──
      if (pass < MAX_CORRECTION_LOOPS) {
        sendEvent('progress', { agent: 8, name: `Correction (Pass ${pass}/${MAX_CORRECTION_LOOPS - 1})`, status: 'running' });

        const safeTranscript = transcript.length > 12000 
          ? transcript.substring(0, 6000) + "\n... [LONG TRANSCRIPT OMITTED] ...\n" + transcript.substring(transcript.length - 6000)
          : transcript;

        let corrected = null;
        while (!corrected) {
          try {
            corrected = await correct(safeTranscript, fullOutput, auditResult, fullOutput.verification_index) || {};
          } catch (retryErr) {
            console.warn(`[Correction Pass ${pass}] Failed: ${retryErr.message} — retrying...`);
            await delay(10000);
          }
        }

        sendEvent('progress', { agent: 8, name: `Correction (Pass ${pass}/${MAX_CORRECTION_LOOPS - 1})`, status: 'done' });
        sendEvent('agent_output', { agent: 8, name: `Correction (Pass ${pass}/${MAX_CORRECTION_LOOPS - 1})`, data: corrected });

        // Merge corrections
        if (corrected && Object.keys(corrected).length > 1) {
          // Deep merge or replacement of keys present in correction
          fullOutput = {
            ...fullOutput,
            ...corrected
          };
        }
      }
    }

    // Final approval is based on the last audit pass
    const approved = auditResult && auditResult.approval_status === 'Approved';

    // ── Final Output ──
    sendEvent('complete', {
      approved,
      audit: auditResult,
      all_audits: allAuditResults,
      output: fullOutput
    });

  } catch (err) {
    console.error('[Orchestrator] Error:', err);
    sendEvent('error', { message: err.message });
  } finally {
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`\n🚀 PM Copilot running at http://localhost:${PORT}`);
  console.log(`📡 Using Groq model: ${process.env.GROQ_MODEL || 'llama-3.1-8b-instant'}`);
  console.log(`⚡ Backend: Groq Cloud (free, ~2s per agent call)`);
  console.log(`🔄 Max correction loops: ${MAX_CORRECTION_LOOPS}\n`);
});
