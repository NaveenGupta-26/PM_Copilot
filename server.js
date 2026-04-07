/**
 * PM Copilot — Express Server + Orchestrator
 * Coordinates 8 agents in sequence with audit/correction loop.
 */
require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const cors = require('cors');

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
const jira = require('./lib/integrations/jira');
const notion = require('./lib/integrations/notion');

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_CORRECTION_LOOPS = 3;

app.use(express.json({ limit: '5mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'pm-copilot-secret-key',
  resave: false,
  saveUninitialized: true,
  cookie: { secure: process.env.NODE_ENV === 'production', sameSite: 'none' } // Required for cross-site sessions in production
}));
app.use(express.static(path.join(__dirname, 'public')));
app.use(cors()); // Allow all origins for the API to talk to Netlify

// Integration status (Config + Authed)
app.get('/api/auth/status', (req, res) => {
  res.json({
    jira: !!req.session.jiraToken,
    notion: !!req.session.notionToken,
    config: {
      jira: !!(process.env.JIRA_CLIENT_ID && process.env.JIRA_CLIENT_SECRET),
      notion: !!(process.env.NOTION_CLIENT_ID && process.env.NOTION_CLIENT_SECRET)
    }
  });
});

// Config status for UI hints
app.get('/api/config/status', (req, res) => {
  res.json({
    jira: !!(process.env.JIRA_CLIENT_ID && process.env.JIRA_CLIENT_SECRET),
    notion: !!(process.env.NOTION_CLIENT_ID && process.env.NOTION_CLIENT_SECRET)
  });
});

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
      if (result[key] !== undefined && result[key] !== null && result[key] !== '') return result[key];
      // Fallback: If 'summary' is requested but missing, and we have 'raw' LLM text, use it.
      if (key === 'summary' && result.raw && result.raw.length > 10) return result.raw;
      return fallback;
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
      // Reduced from 12k to 7k to handle 6k TPM Groq limits
      const safeTranscript = transcript.length > 7000 
        ? transcript.substring(0, 3500) + "\n... [LONG TRANSCRIPT OMITTED] ...\n" + transcript.substring(transcript.length - 3500)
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

        const safeTranscript = transcript.length > 7000 
          ? transcript.substring(0, 3500) + "\n... [LONG TRANSCRIPT OMITTED] ...\n" + transcript.substring(transcript.length - 3500)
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

        // Merge corrections — ONLY overwrite if the new data is valid and non-empty.
        if (corrected && typeof corrected === 'object') {
          Object.keys(corrected).forEach(k => {
            const newVal = corrected[k];
            // Safe overwrite: must be non-empty, and if it's an array, must contain items.
            const isValid = newVal !== undefined && newVal !== null && newVal !== '';
            const isNonEmptyArray = Array.isArray(newVal) && newVal.length > 0;
            const isNonEmptyString = typeof newVal === 'string' && newVal.trim().length > 10;
            
            if (isValid && (isNonEmptyArray || isNonEmptyString || typeof newVal === 'object')) {
              console.log(`[Merger] Updating field: ${k} (${typeof newVal === 'string' ? newVal.length : (Array.isArray(newVal) ? newVal.length : 'obj')} units)`);
              fullOutput[k] = newVal;
            } else {
              console.log(`[Merger] Skipping empty/weak update for field: ${k}`);
            }
          });
        }
      }
    }

    // ── FINAL DATA POLISH (Merge Priorities & Metadata) ──
    const pTasks = safe(priorityResult, 'prioritized_tasks', []);
    const cleanT = (t) => t ? t.toString().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/\s/g, '') : '';
    
    fullOutput.action_items = safe(fullOutput, 'action_items', []).map((item, idx) => {
      // 1. Try exact normalized match
      let match = pTasks.find(pt => cleanT(pt.title) === cleanT(item.title));
      
      // 2. Try partial match (if one title contains the other)
      if (!match) {
          match = pTasks.find(pt => {
              const ptC = cleanT(pt.title);
              const itC = cleanT(item.title);
              return ptC.includes(itC) || itC.includes(ptC);
          });
      }

      // 3. Fallback: Match by index if lengths align
      if (!match && pTasks.length === fullOutput.action_items.length) {
          match = pTasks[idx];
      }
      
      if (match) {
        return { 
          ...item, 
          priority: match.priority, 
          impact: match.impact, 
          effort: match.effort 
        };
      }
      return item;
    });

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

// ── Auth & Sync Routes ──

// Jira Auth
app.get('/api/auth/jira/login', (req, res) => {
  const state = Math.random().toString(36).substring(7);
  req.session.jiraState = state;
  res.redirect(jira.getAuthUrl(state));
});

app.get('/api/auth/jira/callback', async (req, res) => {
  const { code, state } = req.query;
  if (state !== req.session.jiraState) return res.status(403).send('Invalid state');
  
  try {
    const tokenData = await jira.exchangeCodeForToken(code);
    const cloudId = await jira.getCloudId(tokenData.access_token);
    req.session.jiraToken = tokenData.access_token;
    req.session.jiraCloudId = cloudId;
    res.send('<script>window.opener.postMessage("jira_connected", "*"); window.close();</script>');
  } catch (err) {
    res.status(500).send(`Auth failed: ${err.message}`);
  }
});

// Notion Auth
app.get('/api/auth/notion/login', (req, res) => {
  const state = Math.random().toString(36).substring(7);
  req.session.notionState = state;
  res.redirect(notion.getAuthUrl(state));
});

app.get('/api/auth/notion/callback', async (req, res) => {
  const { code, state } = req.query;
  if (state !== req.session.notionState) return res.status(403).send('Invalid state');
  
  try {
    const tokenData = await notion.exchangeCodeForToken(code);
    req.session.notionToken = tokenData.access_token;
    // req.session.notionUser = tokenData.owner || {};
    res.send('<script>window.opener.postMessage("notion_connected", "*"); window.close();</script>');
  } catch (err) {
    res.status(500).send(`Auth failed: ${err.message}`);
  }
});

// Sync Execution
app.post('/api/sync/jira', async (req, res) => {
  if (!req.session.jiraToken) return res.status(401).json({ error: 'Jira not connected' });
  const { tasks, projectKey } = req.body;
  
  try {
    const results = [];
    for (const task of tasks) {
      const result = await jira.createIssue(req.session.jiraToken, req.session.jiraCloudId, {
        summary: task.summary || task.title,
        description: task.description,
        projectKey: projectKey || 'PROJ',
        issueType: task.issue_type || 'Task',
        priority: task.priority || 'Medium'
      });
      results.push(result);
    }
    res.json({ success: true, count: results.length, results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sync/notion', async (req, res) => {
  if (!req.session.notionToken) return res.status(401).json({ error: 'Notion not connected' });
  const { title, content, parentId } = req.body;
  
  try {
    const result = await notion.createPage(req.session.notionToken, parentId || 'none', title, content);
    res.json({ success: true, result });
  } catch (err) {
    // Notion often requires a specific parentId, if none provided it might fail
    res.status(500).json({ error: err.message });
  }
});

// ── Session History Endpoints ──
const storage = require('./lib/storage');

app.get('/api/sessions', (req, res) => {
  try {
    const sessions = storage.listSessions();
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/sessions/:id', (req, res) => {
  try {
    const session = storage.loadSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    res.json(session);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions', (req, res) => {
  try {
    const { id, transcript, output, approved, audit } = req.body;
    const session = storage.saveSession(id || `session_${Date.now()}`, { transcript, output, approved, audit });
    res.json({ success: true, session });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', (req, res) => {
  try {
    const deleted = storage.deleteSession(req.params.id);
    res.json({ success: deleted });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n🚀 PM Copilot v5.0 running at http://localhost:${PORT}`);
  console.log(`📡 Using Groq model: ${process.env.GROQ_MODEL || 'llama-3.1-8b-instant'}`);
  console.log(`⚡ Backend: Groq Cloud (free, ~2s per agent call)`);
  console.log(`🔄 Max correction loops: ${MAX_CORRECTION_LOOPS}`);
  console.log(`📂 Session storage: ./data/sessions/\n`);
});

