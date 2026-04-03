/**
 * PM Copilot — Frontend Logic
 * Handles SSE streaming, tab navigation, output rendering, and clipboard.
 */

// ── State ──
let finalOutput = null;
let auditData = null;
const agentTimers = {};

// ── DOM Refs ──
const transcriptInput = document.getElementById('transcriptInput');
const charCount = document.getElementById('charCount');
const btnProcess = document.getElementById('btnProcess');
const pipelineSteps = document.getElementById('pipelineSteps');
const outputSection = document.getElementById('outputSection');
const outputTabs = document.getElementById('outputTabs');

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
  checkOllamaStatus();
  setupCharCounter();
  setupProcessButton();
  setupTabs();
  setupCopyButtons();
  setupDownloadButtons();
});

// ── Ollama Health Check ──
async function checkOllamaStatus() {
  const dot = document.getElementById('ollamaStatus');
  const label = document.getElementById('ollamaLabel');
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    if (data.status === 'ok') {
      dot.style.background = 'var(--accent-green)';
      label.textContent = `Groq: ${data.model} ✓`;
    }
  } catch {
    dot.style.background = 'var(--accent-red)';
    label.textContent = 'Server: Offline';
  }
}

// ── Character Counter ──
function setupCharCounter() {
  transcriptInput.addEventListener('input', () => {
    const len = transcriptInput.value.length;
    charCount.textContent = `${len.toLocaleString()} characters`;
  });
}

// ── Process Button ──
function setupProcessButton() {
  btnProcess.addEventListener('click', () => {
    const transcript = transcriptInput.value.trim();
    if (transcript.length < 20) {
      shakeButton();
      return;
    }
    startProcessing(transcript);
  });
}

function shakeButton() {
  btnProcess.style.animation = 'shake 0.4s ease';
  setTimeout(() => { btnProcess.style.animation = ''; }, 400);
}

// ── Tab Navigation ──
function setupTabs() {
  outputTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;

    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

    btn.classList.add('active');
    const tabId = `tab-${btn.dataset.tab}`;
    document.getElementById(tabId).classList.add('active');
  });
}

// ── Copy Buttons ──
function setupCopyButtons() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-copy');
    if (!btn || !finalOutput) return;

    const section = btn.dataset.copy;
    let text = '';

    switch (section) {
      case 'summary':
        text = finalOutput.summary || '';
        break;
      case 'decisions':
        text = (finalOutput.key_decisions || []).map((d, i) => `${i + 1}. ${d}`).join('\n');
        break;
      case 'actions':
        text = JSON.stringify(finalOutput.action_items || [], null, 2);
        break;
      case 'priorities':
        text = JSON.stringify(finalOutput.prioritized_tasks || [], null, 2);
        break;
      case 'jira':
        text = JSON.stringify(finalOutput.jira_ready_tasks || [], null, 2);
        break;
      case 'notion':
        text = finalOutput.notion_ready_doc || '';
        break;
      case 'email':
        const email = finalOutput.stakeholder_email || {};
        text = typeof email === 'string' ? email : `Subject: ${email.subject || ''}\n\n${email.body || ''}`;
        break;
    }

    navigator.clipboard.writeText(text).then(() => {
      btn.classList.add('copied');
      const origText = btn.innerHTML;
      btn.innerHTML = '✓ Copied!';
      setTimeout(() => {
        btn.classList.remove('copied');
        btn.innerHTML = origText;
      }, 1500);
    });
  });
}

// ── Download Buttons ──
function setupDownloadButtons() {
  document.getElementById('btnDownloadJSON').addEventListener('click', () => {
    if (!finalOutput) return;
    downloadFile('pm-copilot-output.json', JSON.stringify(finalOutput, null, 2), 'application/json');
  });

  document.getElementById('btnDownloadNotion').addEventListener('click', () => {
    if (!finalOutput) return;
    downloadFile('meeting-notes.md', finalOutput.notion_ready_doc || '', 'text/markdown');
  });
}

function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── Main Processing ──
function startProcessing(transcript) {
  // Reset UI
  resetPipeline();
  finalOutput = null;
  auditData = null;
  outputSection.classList.remove('visible');

  // Lock button
  btnProcess.classList.add('loading');
  btnProcess.disabled = true;

  // SSE connection
  const body = JSON.stringify({ transcript });

  fetch('/api/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body
  }).then(response => {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    function read() {
      reader.read().then(({ done, value }) => {
        if (done) {
          finishProcessing();
          return;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // Keep incomplete line in buffer

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6));
              handleSSEEvent(event);
            } catch {
              // Skip malformed events
            }
          }
        }

        read();
      });
    }

    read();
  }).catch(err => {
    console.error('Processing error:', err);
    finishProcessing(true);
  });
}

function handleSSEEvent(event) {
  switch (event.type) {
    case 'progress':
      updatePipelineStep(event.agent, event.name, event.status);
      break;
    case 'agent_output':
      // Intermediate outputs — could show live preview
      break;
    case 'complete':
      finalOutput = event.output;
      auditData = event.audit;
      renderAllOutputs(event.output, event.audit, event.approved);
      break;
    case 'error':
      showError(event.message);
      break;
  }
}

// ── Pipeline Step Updates ──
function resetPipeline() {
  document.querySelectorAll('.pipeline-step').forEach(step => {
    step.classList.remove('active', 'done', 'error');
    step.querySelector('.step-status').textContent = 'Waiting';
    step.querySelector('[data-time]').textContent = '';
  });
  Object.keys(agentTimers).forEach(k => delete agentTimers[k]);
}

function updatePipelineStep(agentNum, name, status) {
  // Find or create the step element for this agent
  let step = document.querySelector(`.pipeline-step[data-agent="${agentNum}"]`);

  // For audit/correction loops, update existing steps 7 and 8
  if (!step && agentNum === 7) {
    step = document.querySelector('.pipeline-step[data-agent="7"]');
  }
  if (!step && agentNum === 8) {
    step = document.querySelector('.pipeline-step[data-agent="8"]');
  }
  if (!step) return;

  const stepName = step.querySelector('.step-name');
  const stepStatus = step.querySelector('.step-status');
  const stepTime = step.querySelector('[data-time]');

  stepName.textContent = name;

  if (status === 'running') {
    step.classList.remove('done', 'error');
    step.classList.add('active');
    stepStatus.textContent = 'Processing...';
    agentTimers[agentNum] = Date.now();
  } else if (status === 'done') {
    step.classList.remove('active');
    step.classList.add('done');
    stepStatus.textContent = 'Complete';

    if (agentTimers[agentNum]) {
      const elapsed = ((Date.now() - agentTimers[agentNum]) / 1000).toFixed(1);
      stepTime.textContent = `${elapsed}s`;
    }
  } else if (status === 'error') {
    step.classList.remove('active');
    step.classList.add('error');
    stepStatus.textContent = 'Failed';
  }
}

function finishProcessing(hasError = false) {
  btnProcess.classList.remove('loading');
  btnProcess.disabled = false;

  if (!hasError && finalOutput) {
    outputSection.classList.add('visible');
  }
}

// ── Render Outputs ──
function renderAllOutputs(output, audit, approved) {
  renderSummary(output.summary, output.open_questions, output.ambiguities, output.risks);
  renderDecisions(output.key_decisions);
  renderActions(output.action_items);
  renderPriorities(output.prioritized_tasks);
  renderJira(output.jira_ready_tasks);
  renderNotion(output.notion_ready_doc);
  renderEmail(output.stakeholder_email);
  renderAudit(audit, approved);
}

function renderSummary(summary, openQuestions, ambiguities, risks) {
  let html = `<div class="summary-text">${escapeHTML(summary || 'No summary available.')}</div>`;

  // Open Questions
  if (openQuestions && openQuestions.length) {
    html += `<h4 style="margin-top:1.5rem;margin-bottom:0.5rem;color:var(--accent-amber);font-size:0.85rem;">❓ Open Questions</h4>`;
    html += '<ul class="decisions-list">';
    openQuestions.forEach(q => { html += `<li style="border-left-color:var(--accent-amber)">${escapeHTML(q)}</li>`; });
    html += '</ul>';
  }

  // Ambiguities
  if (ambiguities && ambiguities.length) {
    html += `<h4 style="margin-top:1.25rem;margin-bottom:0.5rem;color:var(--accent-pink);font-size:0.85rem;">⚠️ Ambiguities</h4>`;
    html += '<ul class="decisions-list">';
    ambiguities.forEach(a => { html += `<li style="border-left-color:var(--accent-pink)">${escapeHTML(a)}</li>`; });
    html += '</ul>';
  }

  // Risks
  if (risks && risks.length) {
    html += `<h4 style="margin-top:1.25rem;margin-bottom:0.5rem;color:var(--accent-red);font-size:0.85rem;">🚨 Risks</h4>`;
    html += '<ul class="decisions-list">';
    risks.forEach(r => { html += `<li style="border-left-color:var(--accent-red)">${escapeHTML(r)}</li>`; });
    html += '</ul>';
  }

  document.getElementById('summaryContent').innerHTML = html;
}

function renderDecisions(decisions) {
  const el = document.getElementById('decisionsContent');
  if (!decisions || !decisions.length) {
    el.innerHTML = '<li>No decisions captured.</li>';
    return;
  }
  el.innerHTML = decisions.map(d => `<li>${escapeHTML(d)}</li>`).join('');
}

function renderActions(items) {
  const el = document.getElementById('actionsContent');
  if (!items || !items.length) {
    el.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">No action items.</td></tr>';
    return;
  }
  el.innerHTML = items.map(item => `
    <tr>
      <td>
        <strong>${escapeHTML(item.title || '')}</strong>
        <br><span style="color:var(--text-muted);font-size:0.78rem">${escapeHTML(item.description || '')}</span>
      </td>
      <td>${escapeHTML(item.owner || 'Unassigned')}</td>
      <td>${escapeHTML(item.deadline || 'Not specified')}</td>
      <td><span class="badge badge-${(item.confidence || 'medium').toLowerCase()}">${escapeHTML(item.confidence || '—')}</span></td>
      <td><span class="badge badge-type">${escapeHTML(item.source || '—')}</span></td>
      <td>${(item.dependencies || []).map(d => escapeHTML(d)).join(', ') || '—'}</td>
    </tr>
  `).join('');
}

function renderPriorities(tasks) {
  const el = document.getElementById('prioritiesContent');
  if (!tasks || !tasks.length) {
    el.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">No prioritized tasks.</td></tr>';
    return;
  }
  el.innerHTML = tasks.map(t => `
    <tr>
      <td>${escapeHTML(t.title || '')}</td>
      <td><span class="badge badge-${(t.priority || '').toLowerCase()}">${escapeHTML(t.priority || '')}</span></td>
      <td><span class="badge badge-${(t.impact || '').toLowerCase()}">${escapeHTML(t.impact || '')}</span></td>
      <td><span class="badge badge-${(t.effort || '').toLowerCase()}">${escapeHTML(t.effort || '')}</span></td>
      <td><span class="badge badge-type">${escapeHTML(t.type || '')}</span></td>
      <td>${escapeHTML(t.group || '')}</td>
    </tr>
  `).join('');
}

function renderJira(tasks) {
  const el = document.getElementById('jiraContent');
  if (!tasks || !tasks.length) {
    el.innerHTML = '<div class="empty-state"><div class="icon">🔗</div><p>No Jira tasks generated.</p></div>';
    return;
  }
  el.innerHTML = tasks.map(t => `
    <div class="jira-card">
      <div class="jira-card-header">
        <div class="jira-card-title">${escapeHTML(t.summary || t.title || '')}</div>
        <span class="badge badge-type">${escapeHTML(t.issue_type || '')}</span>
      </div>
      <div class="jira-card-desc">${escapeHTML(t.description || '')}</div>
      <div class="jira-card-header">
        <div class="jira-card-labels">
          ${(t.labels || []).map(l => `<span class="label-tag">${escapeHTML(l)}</span>`).join('')}
        </div>
        <span class="badge badge-${mapJiraPriority(t.priority)}">${escapeHTML(t.priority || '')}</span>
      </div>
    </div>
  `).join('');
}

function mapJiraPriority(p) {
  if (!p) return 'medium';
  const lower = p.toLowerCase();
  if (lower === 'highest' || lower === 'high') return 'high';
  if (lower === 'lowest' || lower === 'low') return 'low';
  return 'medium';
}

function renderNotion(doc) {
  const el = document.getElementById('notionContent');
  if (!doc) {
    el.innerHTML = '<div class="empty-state"><div class="icon">📄</div><p>No Notion document generated.</p></div>';
    return;
  }
  el.innerHTML = `<div class="notion-preview">${simpleMarkdown(doc)}</div>`;
}

function renderEmail(email) {
  const el = document.getElementById('emailContent');
  if (!email) {
    el.innerHTML = '<div class="empty-state"><div class="icon">📧</div><p>No email generated.</p></div>';
    return;
  }

  let subject = '';
  let body = '';

  if (typeof email === 'string') {
    body = email;
  } else {
    subject = email.subject || '';
    body = email.body || '';
  }

  el.innerHTML = `
    <div class="email-preview">
      <div class="email-header">
        <div class="email-field">
          <span class="email-field-label">Subject:</span>
          <span class="email-field-value" style="font-weight:600;color:var(--text-primary)">${escapeHTML(subject)}</span>
        </div>
      </div>
      <div class="email-body">${simpleMarkdown(body)}</div>
    </div>
  `;
}

/**
 * Simple markdown → HTML converter for email/notion rendering.
 * Handles: headings, bold, italic, tables, bullet lists, line breaks.
 */
function simpleMarkdown(text) {
  if (!text) return '';
  let html = escapeHTML(text);

  // Headings: ### → h4, ## → h3, # → h2
  html = html.replace(/^### (.+)$/gm, '<h4 style="color:var(--text-primary);margin:1.2rem 0 0.5rem;font-size:0.95rem;">$1</h4>');
  html = html.replace(/^## (.+)$/gm, '<h3 style="color:var(--text-primary);margin:1.4rem 0 0.5rem;font-size:1.05rem;">$1</h3>');
  html = html.replace(/^# (.+)$/gm, '<h2 style="color:var(--text-primary);margin:1.5rem 0 0.5rem;font-size:1.15rem;">$1</h2>');

  // Bold: **text**
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong style="color:var(--text-primary)">$1</strong>');

  // Italic: *text*
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

  // Tables
  html = html.replace(/^(\|.+\|)\n(\|[-| :]+\|)\n((?:\|.+\|\n?)+)/gm, (match, headerRow, sepRow, bodyRows) => {
    const headers = headerRow.split('|').filter(c => c.trim()).map(c => `<th style="padding:0.5rem 0.75rem;text-align:left;border-bottom:2px solid var(--border);color:var(--text-secondary);font-size:0.8rem">${c.trim()}</th>`).join('');
    const rows = bodyRows.trim().split('\n').map(row => {
      const cells = row.split('|').filter(c => c.trim()).map(c => `<td style="padding:0.5rem 0.75rem;border-bottom:1px solid var(--border);font-size:0.85rem">${c.trim()}</td>`).join('');
      return `<tr>${cells}</tr>`;
    }).join('');
    return `<table style="width:100%;border-collapse:collapse;margin:0.75rem 0;background:rgba(255,255,255,0.02);border-radius:8px;overflow:hidden"><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table>`;
  });

  // Bullet lists: - item or * item
  html = html.replace(/^[\-\*] (.+)$/gm, '<li style="margin:0.25rem 0;color:var(--text-secondary)">$1</li>');
  html = html.replace(/((?:<li[^>]*>.*<\/li>\n?)+)/g, '<ul style="padding-left:1.25rem;margin:0.5rem 0">$1</ul>');

  // Numbered lists: 1. item
  html = html.replace(/^\d+\. (.+)$/gm, '<li style="margin:0.25rem 0;color:var(--text-secondary)">$1</li>');

  // Horizontal rules: ---
  html = html.replace(/^---$/gm, '<hr style="border:none;border-top:1px solid var(--border);margin:1rem 0">');

  // Line breaks
  html = html.replace(/\n/g, '<br>');

  // Clean up excessive <br> after block elements
  html = html.replace(/(<\/h[234]>)<br>/g, '$1');
  html = html.replace(/(<\/table>)<br>/g, '$1');
  html = html.replace(/(<\/ul>)<br>/g, '$1');
  html = html.replace(/(<hr[^>]*>)<br>/g, '$1');

  return html;
}

function renderAudit(audit, approved) {
  const el = document.getElementById('auditContent');
  if (!audit) {
    el.innerHTML = '<div class="empty-state"><div class="icon">🧪</div><p>No audit data.</p></div>';
    return;
  }

  const scores = audit.scores || {};
  const issues = audit.issues || [];
  const status = approved ? 'Approved' : (audit.approval_status || 'Unknown');

  let html = '';

  // Status badge
  const statusClass = status === 'Approved' ? 'approved' : 'needs-fix';
  const statusIcon = status === 'Approved' ? '✅' : '⚠️';
  html += `<div class="audit-status ${statusClass}">${statusIcon} ${escapeHTML(status)}</div>`;

  // Scores
  html += '<div class="audit-scores">';
  for (const [key, value] of Object.entries(scores)) {
    const lowClass = value < 8 ? ' low' : '';
    html += `
      <div class="score-card">
        <div class="score-value${lowClass}">${value}/10</div>
        <div class="score-label">${escapeHTML(key)}</div>
      </div>
    `;
  }
  html += '</div>';

  // Issues
  if (issues.length > 0) {
    html += '<h4 style="margin-bottom:0.75rem;color:var(--text-secondary);font-size:0.85rem;">Issues Found</h4>';
    html += '<div class="audit-issues">';
    for (const issue of issues) {
      html += `
        <div class="audit-issue">
          <span style="flex-shrink:0"><strong>[${escapeHTML(issue.type || '')}]</strong></span>
          <span>${escapeHTML(issue.description || '')} <em style="color:var(--text-muted)">(${escapeHTML(issue.affected_section || '')})</em></span>
        </div>
      `;
    }
    html += '</div>';
  }
  // Missing tasks
  const missingTasks = audit.missing_tasks || [];
  if (missingTasks.length > 0) {
    html += '<h4 style="margin-top:1.25rem;margin-bottom:0.75rem;color:var(--accent-red);font-size:0.85rem;">🚨 Missing Tasks</h4>';
    html += '<div class="audit-issues">';
    for (const task of missingTasks) {
      html += `<div class="audit-issue" style="border-left-color:var(--accent-red)"><span>${escapeHTML(task)}</span></div>`;
    }
    html += '</div>';
  }

  // Weak tasks
  const weakTasks = audit.weak_tasks || [];
  if (weakTasks.length > 0) {
    html += '<h4 style="margin-top:1.25rem;margin-bottom:0.75rem;color:var(--accent-amber);font-size:0.85rem;">⚠️ Weak Tasks (Need Rewrite)</h4>';
    html += '<div class="audit-issues">';
    for (const task of weakTasks) {
      html += `<div class="audit-issue" style="border-left-color:var(--accent-amber)"><span>${escapeHTML(task)}</span></div>`;
    }
    html += '</div>';
  }

  el.innerHTML = html;
}

function showError(message) {
  finishProcessing(true);
  // Show error in output area
  outputSection.classList.add('visible');
  document.getElementById('summaryContent').innerHTML = `
    <div style="color: var(--accent-red); padding: 1rem; border: 1px solid rgba(239,68,68,0.2); border-radius: 8px; background: rgba(239,68,68,0.05);">
      <strong>⚠️ Error:</strong> ${escapeHTML(message)}
      <br><br>
      <span style="color: var(--text-muted)">Check your <code style="color: var(--text-accent)">GROQ_API_KEY</code> in the .env file and restart the server.</span>
    </div>
  `;
}

// ── Helpers ──
function escapeHTML(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// Shake animation (injected dynamically)
const style = document.createElement('style');
style.textContent = `
  @keyframes shake {
    0%, 100% { transform: translateX(0); }
    20% { transform: translateX(-6px); }
    40% { transform: translateX(6px); }
    60% { transform: translateX(-4px); }
    80% { transform: translateX(4px); }
  }
`;
document.head.appendChild(style);
