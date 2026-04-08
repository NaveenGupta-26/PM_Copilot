/**
 * PM Copilot — Obsidian Architect v5.0
 * Complete Frontend Logic with Toast System, Pipeline Tracking,
 * Settings Management, and Session History
 */

const app = {
  // ── Config ──
  config: {
    apiUrl: localStorage.getItem('PM_COPILOT_API_URL') || 
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ? '' : 'https://pm-copilot-6qhq.onrender.com'),
    model: localStorage.getItem('PM_COPILOT_MODEL') || 'llama-3.1-8b-instant',
    maxLoops: parseInt(localStorage.getItem('PM_COPILOT_MAX_LOOPS') || '3'),
    autoSave: localStorage.getItem('PM_COPILOT_AUTO_SAVE') !== 'false',
    pdfName: localStorage.getItem('PM_COPILOT_PDF_NAME') || 'PM_Copilot_Report'
  },

  // ── State ──
  finalOutput: null,
  auditData: null,
  agentTimers: {},
  agentTimings: [],
  auditLoopCount: 0,
  lastTranscript: '',
  orchestrationStart: 0,

  // ── Init ──
  init() {
    this.cacheDOM();
    this.bindEvents();
    this.checkHealth();
    this.checkIntegrationStatus();
    this.loadSettings();
    this.loadSessions();
    this.setupView('command-center');
    console.log('💎 PM Copilot v5.0 initialized. Mode:', this.config.apiUrl ? 'Remote' : 'Local');
  },

  setApiUrl(url) {
    localStorage.setItem('PM_COPILOT_API_URL', url);
    window.location.reload();
  },

  cacheDOM() {
    this.dom = {
      transcriptInput: document.getElementById('transcriptInput'),
      btnProcess: document.getElementById('btnProcess'),
      pipelineStepper: document.getElementById('pipelineStepper'),
      auditStatusIndicator: document.getElementById('auditStatusIndicator'),
      charCount: document.getElementById('charCount'),
      latencyDisplay: document.getElementById('latencyDisplay'),
      brandStatus: document.getElementById('brandStatus'),
      pages: document.querySelectorAll('.page-view'),
      navItems: document.querySelectorAll('.nav-item'),
      navTabs: document.querySelectorAll('.nav-tab'),
      reportTabs: document.querySelectorAll('.report-tab'),
      summaryContent: document.getElementById('summaryContent'),
      decisionsContent: document.getElementById('decisionsContent'),
      actionsContent: document.getElementById('actionsContent'),
      jiraContent: document.getElementById('jiraContent'),
      notionContent: document.getElementById('notionContent'),
      emailContent: document.getElementById('emailContent'),
      auditScoreMeter: document.getElementById('auditScoreMeter'),
      auditScoreValue: document.getElementById('auditScoreValue'),
      auditPassLabel: document.getElementById('auditPassLabel'),
      auditOptimizations: document.getElementById('auditOptimizations'),
      topCandidateTitle: document.getElementById('topCandidateTitle'),
      topCandidateConfidence: document.getElementById('topCandidateConfidence'),
      topCandidateBar: document.getElementById('topCandidateBar'),
      priorityTableBody: document.getElementById('priorityTableBody'),
      fullLogContent: document.getElementById('fullLogContent'),
      jiraStatus: document.getElementById('jiraStatus'),
      btnSyncJira: document.getElementById('btnSyncJira'),
      jiraProjectKey: document.getElementById('jiraProjectKey'),
      notionStatus: document.getElementById('notionStatus'),
      btnSyncNotion: document.getElementById('btnSyncNotion'),
      notionParentId: document.getElementById('notionParentId'),
      toastContainer: document.getElementById('toastContainer'),
      pipelineFlow: document.getElementById('pipelineFlow'),
      pipelineTotalTime: document.getElementById('pipelineTotalTime'),
      pipelinePassCount: document.getElementById('pipelinePassCount'),
      sessionList: document.getElementById('sessionList'),
    };
  },

  bindEvents() {
    this.dom.navItems.forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        const view = item.dataset.view;
        if (view) this.setupView(view);
      });
    });
    document.querySelector('.breadcrumb-tabs')?.addEventListener('click', (e) => {
      const tab = e.target.closest('.nav-tab');
      if (tab) this.setupTab(tab.dataset.tab);
    });
    this.dom.btnProcess.addEventListener('click', () => this.startOrchestration());
    this.dom.transcriptInput.addEventListener('input', () => {
      const len = this.dom.transcriptInput.value.length;
      this.dom.charCount.textContent = `${len.toLocaleString()} characters`;
    });
    window.addEventListener('message', (event) => {
      if (event.data === 'jira_connected' || event.data === 'notion_connected') {
        this.toast('success', 'Connected', `${event.data.split('_')[0]} integration active.`);
        this.checkIntegrationStatus();
      }
    });
    document.getElementById('btnExportAll')?.addEventListener('click', () => this.exportAll());
  },

  // ══════════════════════════════════════════
  // Toast Notification System
  // ══════════════════════════════════════════
  toast(type, title, msg, duration = 4000) {
    const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span class="toast-icon">${icons[type] || 'ℹ️'}</span>
      <div class="toast-body">
        <div class="toast-title">${this.escape(title)}</div>
        <div class="toast-msg">${this.escape(msg)}</div>
      </div>
      <button class="toast-close" onclick="this.closest('.toast').remove()">✕</button>
    `;
    this.dom.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('removing');
      setTimeout(() => toast.remove(), 300);
    }, duration);
  },

  // ══════════════════════════════════════════
  // Navigation
  // ══════════════════════════════════════════
  setupView(viewId) {
    this.dom.pages.forEach(p => p.classList.remove('active'));
    this.dom.navItems.forEach(n => n.classList.remove('active'));
    const page = document.getElementById(`view-${viewId}`);
    const nav = document.querySelector(`.nav-item[data-view="${viewId}"]`);
    if (page) page.classList.add('active');
    if (nav) nav.classList.add('active');
    document.querySelector('.main-content').scrollTop = 0;
  },

  setupTab(tabName) {
    this.dom.navTabs.forEach(t => t.classList.remove('active'));
    this.dom.reportTabs.forEach(r => r.classList.remove('active'));
    const tabBtn = document.querySelector(`.nav-tab[data-tab="${tabName}"]`);
    const tabContent = document.querySelector(`.report-tab[data-report="${tabName}"]`);
    if (tabBtn) tabBtn.classList.add('active');
    if (tabContent) tabContent.classList.add('active');
    this.setupView('reports');
  },

  // ══════════════════════════════════════════
  // Health Check
  // ══════════════════════════════════════════
  async checkHealth() {
    try {
      const res = await fetch(`${this.config.apiUrl}/api/health`);
      const data = await res.json();
      if (data.status === 'ok') {
        this.dom.brandStatus.textContent = `${data.model.toUpperCase()}: ACTIVE`;
        this.dom.brandStatus.style.color = '#10B981';
      }
    } catch {
      this.dom.brandStatus.textContent = 'BACKEND: OFFLINE';
      this.dom.brandStatus.style.color = '#EF4444';
    }
  },

  // ══════════════════════════════════════════
  // Orchestration
  // ══════════════════════════════════════════
  startOrchestration() {
    const transcript = this.dom.transcriptInput.value.trim();
    if (transcript.length < 20) {
      this.toast('warning', 'Too Short', 'Transcript must be at least 20 characters.');
      return;
    }
    this.finalOutput = null;
    this.auditData = null;
    this.auditLoopCount = 0;
    this.agentTimings = [];
    this.lastTranscript = transcript;
    this.orchestrationStart = Date.now();
    this.updateAuditStatusIndicator('ORCHESTRATING', '0/3');
    this.resetStepper();
    if (this.dom.fullLogContent) this.dom.fullLogContent.innerHTML = '';
    this.appendLog('📡 Initiating multi-agent pipeline...', 'system');
    this.setupView('mission-control');
    this.connectSSE(transcript);
  },

  connectSSE(transcript) {
    fetch(`${this.config.apiUrl}/api/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript })
    }).then(response => {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const read = () => {
        reader.read().then(({ done, value }) => {
          if (done) {
            const elapsed = Date.now() - this.orchestrationStart;
            this.dom.latencyDisplay.textContent = `Latency: ${elapsed}ms`;
            this.appendLog('🏁 Pipeline complete.', 'success');
            if (!this.finalOutput) this.toast('warning', 'Incomplete', 'No final data received. Check Agent Logs.');
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop();
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try { this.handleEvent(JSON.parse(line.slice(6))); } catch (e) {}
            }
          }
          read();
        });
      };
      read();
    }).catch(err => {
      this.appendLog(`❌ Connection Error: ${err.message}`, 'warning');
      this.toast('error', 'Connection Failed', err.message);
    });
  },

  handleEvent(event) {
    switch (event.type) {
      case 'progress':
        this.updateStepper(event.agent, event.status, event.name);
        if (event.status === 'running') {
          this.agentTimers[event.agent] = Date.now();
        }
        if (event.status === 'done' && this.agentTimers[event.agent]) {
          const elapsed = Date.now() - this.agentTimers[event.agent];
          this.agentTimings.push({ agent: event.agent, name: event.name, time: elapsed });
        }
        if (event.agent === 7 && event.status === 'running') {
          this.auditLoopCount++;
          this.updateAuditStatusIndicator('AUDITING', `${this.auditLoopCount}/3`);
        }
        this.appendLog(`[${event.name.toUpperCase()}] ${event.status === 'running' ? 'Processing...' : '✓ Complete'}`, event.status === 'running' ? 'system' : 'success');
        break;
      case 'agent_output':
        this.appendFullLog(event.name, event.data);
        break;
      case 'complete':
        this.finalOutput = event.output;
        this.auditData = event.audit;
        this.renderResults();
        this.renderPipelineView();
        this.toast('success', 'Complete', `Pipeline finished with ${this.auditLoopCount} audit passes.`);
        const statusText = event.approved ? 'PASS' : 'NEED FIX';
        const statusColor = event.approved ? '#10B981' : '#EF4444';
        this.updateAuditStatusIndicator(statusText, `${this.auditLoopCount}/3`, statusColor);
        if (this.config.autoSave) this.autoSaveSession(event);
        break;
      case 'error':
        this.appendLog(`⚠️ ${event.message}`, 'warning');
        this.toast('error', 'Pipeline Error', event.message, 8000);
        break;
    }
  },

  updateAuditStatusIndicator(label, count, color = '') {
    const el = this.dom.auditStatusIndicator;
    if (!el) return;
    el.querySelector('.status-label').textContent = `AUDIT: ${label}`;
    el.querySelector('.status-value').innerHTML = `${label} <span class="pass-count">${count}</span>`;
    if (color) {
      el.style.borderColor = color;
      el.querySelector('.status-value').style.color = color;
    }
  },

  // ══════════════════════════════════════════
  // Pipeline UI
  // ══════════════════════════════════════════
  resetStepper() {
    this.dom.pipelineStepper.querySelectorAll('.step').forEach(s => {
      s.classList.remove('active', 'done');
      s.querySelector('.step-sub').textContent = 'QUEUED';
    });
  },

  updateStepper(agentId, status) {
    const step = this.dom.pipelineStepper.querySelector(`.step[data-agent="${agentId}"]`);
    if (!step) return;
    if (status === 'running') {
      step.classList.remove('done'); step.classList.add('active');
      step.querySelector('.step-sub').textContent = 'ACTIVE';
    } else if (status === 'done') {
      step.classList.remove('active'); step.classList.add('done');
      step.querySelector('.step-sub').textContent = '✓ DONE';
    }
  },

  appendLog(msg, type) {
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    const ts = new Date().toLocaleTimeString([], { hour12: false });
    entry.innerHTML = `<span style="color:var(--text-muted);margin-right:10px;">${ts}</span>${msg}`;
    const target = this.dom.fullLogContent;
    if (target) { target.appendChild(entry); target.scrollTop = target.scrollHeight; }
  },

  appendFullLog(agent, data) {
    const c = document.createElement('div');
    c.className = 'log-entry-full';
    c.innerHTML = `<div style="color:var(--accent-primary);font-weight:700;margin-top:20px;">▸ ${agent.toUpperCase()}</div>
      <pre style="color:var(--text-dim);font-size:11px;padding:12px;background:rgba(255,255,255,0.02);margin-top:6px;border-radius:8px;overflow-x:auto;">${JSON.stringify(data, null, 2)}</pre>`;
    this.dom.fullLogContent.appendChild(c);
  },

  // ══════════════════════════════════════════
  // Render Results
  // ══════════════════════════════════════════
  renderResults() {
    if (!this.finalOutput) return;
    const d = this.finalOutput;
    try { this.dom.summaryContent.innerHTML = this.formatDetailedText(d.summary); } catch(e) {}
    try { this.renderDecisions(d.key_decisions || d.decisions || []); } catch(e) {}
    try { this.renderActionsTable(d.action_items); } catch(e) {}
    try { this.renderMatrix(d.prioritized_tasks || d.action_items); } catch(e) {}
    try { this.renderJira(d.jira_ready_tasks); } catch(e) {}
    try { this.renderNotion(d.notion_ready_doc); } catch(e) {}
    try { this.renderEmail(d.stakeholder_email); } catch(e) {}
    try { this.renderAudit(this.auditData); } catch(e) {}
    this.setupTab('summary');
  },

  formatDetailedText(text) {
    if (!text) return '<div class="report-placeholder"><div class="empty-icon">📄</div><p>No summary data available.</p></div>';
    return text.toString().split('\n\n').map(p => {
      if (!p.trim()) return '';
      return `<p style="margin-bottom:20px;opacity:0.9;line-height:1.8;">${this.escape(p)}</p>`;
    }).join('');
  },

  renderDecisions(decisions) {
    if (!this.dom.decisionsContent) return;
    if (!decisions?.length) {
      this.dom.decisionsContent.innerHTML = '<li style="opacity:0.4;">No decisions extracted.</li>';
      return;
    }
    this.dom.decisionsContent.innerHTML = decisions.map(d => {
      if (typeof d === 'string') return `<li>${this.escape(d)}</li>`;
      const title = d.title || d.decision || d.text || 'Decision';
      const desc = d.description || '';
      return `<li><div style="font-weight:700;color:#FFF;margin-bottom:4px;">${this.escape(title)}</div>${desc ? `<div style="font-size:12px;opacity:0.6;line-height:1.5;">${this.escape(desc)}</div>` : ''}</li>`;
    }).join('');
  },

  renderActionsTable(items) {
    if (!this.dom.actionsContent) return;
    if (!items?.length) {
      this.dom.actionsContent.innerHTML = '<tr><td colspan="5" style="text-align:center;opacity:0.4;">No action items identified.</td></tr>';
      return;
    }
    this.dom.actionsContent.innerHTML = items.map((item, idx) => {
      let pv = item.priority, iv = item.impact;
      if (!pv && this.finalOutput.prioritized_tasks) {
        const pt = this.finalOutput.prioritized_tasks.find(p => p.title === item.title) || this.finalOutput.prioritized_tasks[idx];
        if (pt) { pv = pt.priority; iv = pt.impact; }
      }
      const conf = this.mapConfidence(item.confidence);
      const pc = this.mapPriority(pv || 'Medium');
      return `<tr>
        <td><div style="font-weight:700;color:#FFF;">${this.escape(item.title)}</div><div style="font-size:11px;color:var(--text-dim);margin-top:4px;">${this.escape(item.description || '')}</div></td>
        <td><div style="display:flex;align-items:center;gap:8px;"><div class="user-avatar" style="width:24px;height:24px;font-size:9px;">${(item.owner || 'U').toString().substring(0,2).toUpperCase()}</div><span style="font-size:12px;">${this.escape(item.owner || 'Unassigned')}</span></div></td>
        <td><span class="badge-priority ${(pv||'medium').toLowerCase()}">${pc.label}</span></td>
        <td><div style="width:90px;"><div style="display:flex;justify-content:space-between;font-size:9px;color:var(--text-dim);margin-bottom:4px;"><span>Confidence</span><span>${conf}%</span></div><div class="stat-progress"><div style="width:${conf}%;background:linear-gradient(90deg,var(--accent-primary),var(--accent-success));"></div></div></div></td>
        <td><button class="icon-btn" onclick="app.copyToClipboard('actions')">⋮</button></td>
      </tr>`;
    }).join('');
  },

  renderMatrix(tasks) {
    if (!tasks?.length) return;
    if (this.dom.priorityTableBody) {
      this.dom.priorityTableBody.innerHTML = tasks.map(t => `<tr>
        <td style="font-weight:700;color:#FFF;">${this.escape(t.title)}</td>
        <td><span class="badge-priority ${(t.priority||'medium').toLowerCase()}">${this.escape(t.priority||'Medium')}</span></td>
        <td><span class="badge-level ${(t.impact||'medium').toLowerCase()}">${this.escape(t.impact||'Medium')}</span></td>
        <td><span class="badge-level ${(t.effort||'medium').toLowerCase()}">${this.escape(t.effort||'Medium')}</span></td>
        <td><span class="badge-type">${this.escape(t.type||'TASK')}</span></td>
        <td class="text-group">${this.escape(t.group||'General')}</td>
      </tr>`).join('');
    }
    const sorted = [...tasks].sort((a,b) => this.mapScore(b.impact) - this.mapScore(a.impact));
    const top = sorted[0];
    if (top) {
      const title = top.title || 'Priority';
      this.dom.topCandidateTitle.textContent = title.length > 50 ? title.substring(0,50) + '...' : title;
      const sc = Math.min(100, Math.max(0, this.mapScore(top.priority || 'High') * 10));
      this.dom.topCandidateConfidence.textContent = `${sc}%`;
      this.dom.topCandidateBar.style.width = `${sc}%`;
    }
    const map = document.querySelector('.matrix-map');
    if (!map) return;
    const ph = map.querySelector('.quadrant-placeholder');
    map.innerHTML = ''; if (ph) map.appendChild(ph);
    tasks.forEach(t => {
      if (!t.impact && !t.priority) return;
      const pt = document.createElement('div'); pt.className = 'matrix-point';
      const y = this.mapCoordinate(t.impact, true), x = this.mapCoordinate(t.effort, false);
      pt.style.left = `${x}%`; pt.style.top = `${y}%`;
      const clr = this.mapPriority(t.priority).bg;
      pt.innerHTML = `<div class="matrix-dot" style="width:14px;height:14px;border-radius:50%;background:${clr};box-shadow:0 0 12px ${clr}66;border:2px solid rgba(255,255,255,0.3);"></div>
        <div class="matrix-tooltip">${this.escape(t.title)} (P:${t.priority})</div>`;
      map.appendChild(pt);
    });
  },

  mapCoordinate(val, isVertical) {
    const v = val ? val.toString().toLowerCase() : 'medium';
    if (v === 'high' || v === 'critical') return isVertical ? 15 : 85;
    if (v === 'medium') return 50;
    return isVertical ? 85 : 15;
  },

  renderJira(tasks) {
    if (!this.dom.jiraContent) return;
    if (!tasks?.length) { this.dom.jiraContent.innerHTML = '<div class="glass-card" style="text-align:center;opacity:0.4;">No Jira tasks generated.</div>'; return; }
    this.dom.jiraContent.innerHTML = tasks.map(t => `
      <div class="glass-card integration-card" style="margin-bottom:0;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px;">
          <span class="badge-type">${this.escape(t.issue_type||'Task')}</span>
          <span class="badge-priority ${(t.priority||'medium').toLowerCase()}">${this.escape(t.priority||'Medium')}</span>
        </div>
        <h4 style="color:#FFF;margin-bottom:6px;font-size:14px;">${this.escape(t.title||t.summary)}</h4>
        <p style="font-size:11px;opacity:0.5;line-height:1.5;">${this.escape(t.description||'')}</p>
      </div>
    `).join('');
  },

  renderNotion(doc) {
    if (!this.dom.notionContent) return;
    this.dom.notionContent.innerHTML = this.simpleMarkdown(doc || 'No document generated.');
  },

  renderEmail(email) {
    if (!this.dom.emailContent) return;
    if (!email) { this.dom.emailContent.innerHTML = '<div class="report-placeholder"><div class="empty-icon">📧</div><p>No email draft available.</p></div>'; return; }
    const subj = typeof email === 'string' ? 'Meeting Follow-up' : (email.subject || 'Meeting Follow-up');
    const body = typeof email === 'string' ? email : (email.body || '');
    this.dom.emailContent.innerHTML = `
      <div style="padding:20px;background:rgba(255,255,255,0.02);border-radius:10px;">
        <div style="margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid rgba(255,255,255,0.05);">
          <span style="color:var(--text-muted);font-size:10px;font-weight:700;letter-spacing:1px;">SUBJECT:</span>
          <span style="color:#FFF;margin-left:10px;font-weight:600;">${this.escape(subj)}</span>
        </div>
        <div style="color:var(--text-dim);line-height:1.7;font-size:13px;">${this.simpleMarkdown(body)}</div>
      </div>`;
  },

  renderAudit(audit) {
    if (!audit?.scores) return;
    const parse = (v) => {
      if (v == null) return 0;
      if (typeof v === 'string') { const n = parseFloat(v.split('/')[0].trim()); return isNaN(n) ? 0 : n; }
      return typeof v === 'number' ? v : 0;
    };
    const s = audit.scores;
    const avg = (parse(s.accuracy) + parse(s.completeness) + parse(s.actionability) + parse(s.consistency)) / 4;
    const score = Math.round(avg * 10);
    this.dom.auditScoreValue.textContent = `${score}%`;
    this.dom.auditScoreMeter.style.strokeDashoffset = 283 - (283 * score / 100);
    const status = audit.approval_status || 'Needs Fix';
    this.dom.auditPassLabel.textContent = status.toUpperCase();
    this.dom.auditPassLabel.style.color = status.toLowerCase().includes('approved') ? '#10B981' : '#EF4444';
    document.getElementById('score-consistency').textContent = `${Math.round(parse(s.consistency)*10)}%`;
    document.getElementById('score-accuracy').textContent = `${Math.round(parse(s.accuracy)*10)}%`;
    document.getElementById('score-logic').textContent = `${Math.round(parse(s.actionability)*10)}%`;
    const comp = document.getElementById('score-completeness');
    if (comp) comp.textContent = `${Math.round(parse(s.completeness)*10)}%`;
    if (audit.issues?.length) {
      this.dom.auditOptimizations.innerHTML = audit.issues.map(i => `
        <div style="background:rgba(255,255,255,0.02);padding:14px;border-radius:10px;margin-bottom:10px;border-left:3px solid var(--accent-danger);">
          <div style="font-size:11px;font-weight:700;color:#FFF;margin-bottom:3px;">[${i.type.toUpperCase()}] ${this.escape(i.affected_section||'General')}</div>
          <div style="font-size:11px;opacity:0.6;">${this.escape(i.description)}</div>
        </div>`).join('');
    } else {
      this.dom.auditOptimizations.innerHTML = '<p style="color:var(--accent-success);font-weight:600;">✨ All checks passed.</p>';
    }
  },

  // ══════════════════════════════════════════
  // Data Pipeline View
  // ══════════════════════════════════════════
  renderPipelineView() {
    const totalTime = Date.now() - this.orchestrationStart;
    this.dom.pipelineTotalTime.textContent = `${(totalTime / 1000).toFixed(1)}s`;
    this.dom.pipelinePassCount.textContent = `${this.auditLoopCount}/3`;
    const agentIcons = { 1: '🔍', 2: '🧹', 3: '📋', 4: '📊', 5: '🔗', 6: '📧', 7: '🛡️', 8: '🔧' };
    if (!this.agentTimings.length) return;
    this.dom.pipelineFlow.innerHTML = this.agentTimings.map((a, i) => {
      const secs = (a.time / 1000).toFixed(1);
      const connector = i < this.agentTimings.length - 1 ? '<div class="pipeline-connector-v"></div>' : '';
      return `<div class="pipeline-node done-node">
        <div class="pipeline-node-icon">${agentIcons[a.agent] || '⚙️'}</div>
        <div class="pipeline-node-info"><div class="pipeline-node-name">${this.escape(a.name)}</div><div class="pipeline-node-status">COMPLETED</div></div>
        <div class="pipeline-node-timing">${secs}s</div>
      </div>${connector}`;
    }).join('');
  },

  // ══════════════════════════════════════════
  // Settings
  // ══════════════════════════════════════════
  loadSettings() {
    const el = (id) => document.getElementById(id);
    if (el('settingApiUrl')) el('settingApiUrl').value = this.config.apiUrl;
    if (el('settingModel')) el('settingModel').value = this.config.model;
    if (el('settingMaxLoops')) el('settingMaxLoops').value = this.config.maxLoops;
    if (el('settingAutoSave')) el('settingAutoSave').checked = this.config.autoSave;
    if (el('settingPdfName')) el('settingPdfName').value = this.config.pdfName;
  },

  saveSettings() {
    const el = (id) => document.getElementById(id);
    const url = el('settingApiUrl')?.value.trim() || '';
    localStorage.setItem('PM_COPILOT_API_URL', url);
    localStorage.setItem('PM_COPILOT_MODEL', el('settingModel')?.value || 'llama-3.1-8b-instant');
    localStorage.setItem('PM_COPILOT_MAX_LOOPS', el('settingMaxLoops')?.value || '3');
    localStorage.setItem('PM_COPILOT_AUTO_SAVE', el('settingAutoSave')?.checked ? 'true' : 'false');
    localStorage.setItem('PM_COPILOT_PDF_NAME', el('settingPdfName')?.value || 'PM_Copilot_Report');
    this.config.apiUrl = url;
    this.config.model = el('settingModel')?.value;
    this.config.maxLoops = parseInt(el('settingMaxLoops')?.value || '3');
    this.config.autoSave = el('settingAutoSave')?.checked;
    this.config.pdfName = el('settingPdfName')?.value;
    this.toast('success', 'Settings Saved', 'Configuration updated.');
    this.checkHealth();
  },

  // ══════════════════════════════════════════
  // Session History
  // ══════════════════════════════════════════
  async loadSessions() {
    try {
      const res = await fetch(`${this.config.apiUrl}/api/sessions`);
      const sessions = await res.json();
      this.renderSessionList(sessions);
    } catch { this.renderSessionList([]); }
  },

  renderSessionList(sessions) {
    if (!this.dom.sessionList) return;
    if (!sessions?.length) {
      this.dom.sessionList.innerHTML = '<div style="font-size:11px;color:var(--text-muted);padding:8px;">No sessions yet.</div>';
      return;
    }
    this.dom.sessionList.innerHTML = sessions.slice(0, 8).map(s => {
      const date = new Date(s.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' });
      return `<div class="session-item" onclick="app.restoreSession('${s.id}')">
        <div class="session-dot ${s.approved ? 'approved' : ''}"></div>
        <div class="session-info"><div class="session-preview">${this.escape(s.preview || 'Untitled')}</div><div class="session-meta">${date} · ${s.taskCount || 0} tasks</div></div>
        <button class="session-delete" onclick="event.stopPropagation();app.deleteSession('${s.id}')">✕</button>
      </div>`;
    }).join('');
  },

  async autoSaveSession(event) {
    try {
      const id = `session_${Date.now()}`;
      await fetch(`${this.config.apiUrl}/api/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, transcript: this.lastTranscript, output: event.output, approved: event.approved, audit: event.audit })
      });
      this.loadSessions();
    } catch (e) { console.warn('Auto-save failed:', e.message); }
  },

  async restoreSession(id) {
    try {
      const res = await fetch(`${this.config.apiUrl}/api/sessions/${id}`);
      const session = await res.json();
      if (session?.data) {
        this.finalOutput = session.data.output;
        this.auditData = session.data.audit;
        this.renderResults();
        this.toast('info', 'Session Restored', `Loaded session from ${new Date(session.createdAt).toLocaleDateString()}.`);
      }
    } catch (e) { this.toast('error', 'Load Failed', e.message); }
  },

  async deleteSession(id) {
    try {
      await fetch(`${this.config.apiUrl}/api/sessions/${id}`, { method: 'DELETE' });
      this.loadSessions();
      this.toast('info', 'Deleted', 'Session removed.');
    } catch (e) { this.toast('error', 'Delete Failed', e.message); }
  },

  // ══════════════════════════════════════════
  // Utilities
  // ══════════════════════════════════════════
  simpleMarkdown(text) {
    if (!text) return '';
    const lines = text.toString().split('\n');
    let result = [], inTable = false, tableContent = [];
    lines.forEach(line => {
      const trimmed = line.trim();
      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        if (!inTable) { inTable = true; tableContent = []; }
        if (!trimmed.match(/^\|?\s*[:\-|\s]+\s*\|?$/)) tableContent.push(trimmed);
        return;
      } else if (inTable) { result.push(this.renderMarkdownTable(tableContent)); inTable = false; }
      let p = this.escape(line);
      p = p.replace(/^---$/gm, '<hr style="border:0;border-top:1px solid rgba(255,255,255,0.05);margin:24px 0;">');
      p = p.replace(/^### (.+)$/gm, '<h4 style="color:#FFF;margin:20px 0 10px;font-weight:800;">$1</h4>');
      p = p.replace(/^## (.+)$/gm, '<h3 style="color:#FFF;margin:28px 0 12px;font-weight:800;border-bottom:1px solid rgba(255,255,255,0.05);padding-bottom:8px;">$1</h3>');
      p = p.replace(/^# (.+)$/gm, '<h2 style="color:#FFF;margin:32px 0 16px;font-weight:800;">$1</h2>');
      p = p.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      p = p.replace(/^[-\*] (.+)$/gm, '<li style="margin-left:20px;list-style:none;margin-bottom:6px;padding-left:15px;position:relative;"><span style="position:absolute;left:0;color:var(--accent-primary);">•</span> $1</li>');
      result.push(p);
    });
    if (inTable) result.push(this.renderMarkdownTable(tableContent));
    let html = result.join('<br>');
    return html.replace(/(<br>)+<table/g, '<table').replace(/<\/table>(<br>)+/g, '</table>');
  },

  renderMarkdownTable(rows) {
    if (!rows?.length) return '';
    const split = r => r.split('|').filter(c => c.trim() !== '').map(c => c.trim());
    const headers = split(rows[0]);
    return `<table class="markdown-table"><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${split(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  },

  mapConfidence(c) { return c === 'High' ? 92 : c === 'Medium' ? 65 : 30; },
  mapPriority(p) {
    const v = p ? p.toString().toLowerCase() : 'medium';
    if (v === 'critical' || v === 'p0') return { label: 'P0', bg: '#EF4444' };
    if (v === 'high' || v === 'p1') return { label: 'P1', bg: '#F59E0B' };
    if (v === 'medium' || v === 'p2') return { label: 'P2', bg: '#6366F1' };
    if (v === 'low' || v === 'p3') return { label: 'P3', bg: '#6B7280' };
    return { label: 'P2', bg: '#6366F1' };
  },
  mapScore(s) {
    const v = s ? s.toString().toLowerCase() : 'medium';
    if (v === 'critical' || v === 'high') return 9;
    if (v === 'medium') return 6;
    return 3;
  },
  escape(str) {
    if (str == null) return '';
    const div = document.createElement('div');
    div.textContent = str.toString();
    return div.innerHTML;
  },

  copyToClipboard(section) {
    if (!this.finalOutput) return;
    let text = '';
    const d = this.finalOutput;
    if (section === 'jira') text = JSON.stringify(d.jira_ready_tasks, null, 2);
    if (section === 'notion') text = d.notion_ready_doc;
    if (section === 'actions') text = JSON.stringify(d.action_items, null, 2);
    if (section === 'priorities') text = JSON.stringify(d.prioritized_tasks, null, 2);
    if (section === 'email') { const e = d.stakeholder_email; text = typeof e === 'string' ? e : `Subject: ${e?.subject}\n\n${e?.body}`; }
    if (section === 'summary') text = d.summary;
    navigator.clipboard.writeText(text || '').then(() => this.toast('success', 'Copied', `${section} data copied to clipboard.`));
  },

  // ══════════════════════════════════════════
  // Integrations
  // ══════════════════════════════════════════
  async checkIntegrationStatus() {
    try {
      const res = await fetch(`${this.config.apiUrl}/api/auth/status`);
      const data = await res.json();
      this.integrationConfig = data.config;
      // Jira
      if (data.jira) {
        this.dom.jiraStatus?.classList.add('jira-connected');
        this.dom.jiraStatus.querySelector('.status-text').textContent = 'CONNECTED';
        this.dom.jiraStatus.querySelector('button').textContent = 'LINKED';
        this.dom.btnSyncJira.disabled = false;
      } else if (data.config && !data.config.jira) {
        this.dom.jiraStatus.querySelector('.status-text').textContent = 'NEEDS SETUP';
        this.dom.jiraStatus.querySelector('button').textContent = 'GUIDE';
      }
      // Notion
      if (data.notion) {
        this.dom.notionStatus?.classList.add('notion-connected');
        this.dom.notionStatus.querySelector('.status-text').textContent = 'CONNECTED';
        this.dom.notionStatus.querySelector('button').textContent = 'LINKED';
        this.dom.btnSyncNotion.disabled = false;
      } else if (data.config && !data.config.notion) {
        this.dom.notionStatus.querySelector('.status-text').textContent = 'NEEDS SETUP';
        this.dom.notionStatus.querySelector('button').textContent = 'GUIDE';
      }
    } catch {}
  },

  connect(type) {
    if (this.integrationConfig && !this.integrationConfig[type]) {
      this.toast('warning', 'Setup Required', `Add ${type.toUpperCase()} credentials to .env and restart server. See JIRA_SETUP_GUIDE.md.`, 6000);
      return;
    }
    const w = 600, h = 700;
    window.open(`${this.config.apiUrl}/api/auth/${type}/login`, `${type}_auth`, `width=${w},height=${h},left=${(window.innerWidth/2)-(w/2)},top=${(window.innerHeight/2)-(h/2)}`);
  },

  async sync(type) {
    if (!this.finalOutput) { this.toast('warning', 'No Data', 'Process a transcript first.'); return; }
    const btn = type === 'jira' ? this.dom.btnSyncJira : this.dom.btnSyncNotion;
    const orig = btn.textContent; btn.textContent = 'SYNCING...'; btn.disabled = true;
    try {
      let res;
      if (type === 'jira') {
        res = await fetch(`${this.config.apiUrl}/api/sync/jira`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tasks: this.finalOutput.jira_ready_tasks, projectKey: this.dom.jiraProjectKey.value.trim() || 'PROJ' }) });
      } else {
        res = await fetch(`${this.config.apiUrl}/api/sync/notion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parentId: this.dom.notionParentId.value.trim(), title: `Meeting: ${new Date().toLocaleDateString()}`, content: this.finalOutput.notion_ready_doc || '' }) });
      }
      const data = await res.json();
      if (data.success) this.toast('success', 'Sync Complete', `${type.toUpperCase()} sync successful!`);
      else throw new Error(data.error || 'Unknown error');
    } catch (err) { this.toast('error', 'Sync Failed', err.message); }
    finally { btn.textContent = orig; btn.disabled = false; }
  },

  // ══════════════════════════════════════════
  // PDF Export
  // ══════════════════════════════════════════
  async exportAll() {
    if (!this.finalOutput) { this.toast('warning', 'No Data', 'Process a transcript first.'); return; }
    const btn = document.getElementById('btnExportAll');
    const orig = btn.textContent; btn.textContent = 'GENERATING...'; btn.disabled = true;
    try {
      const d = this.finalOutput;
      document.getElementById('pdf-date').textContent = `Generated on: ${new Date().toLocaleString()}`;
      document.getElementById('pdf-summary').textContent = d.summary || 'N/A';
      document.getElementById('pdf-decisions').innerHTML = (d.key_decisions||[]).map(dec => `<li style="margin-bottom:12px;"><div style="font-weight:700;color:#0F172A;">${this.escape(dec.title||dec)}</div><div style="font-size:13px;color:#475569;">${this.escape(dec.description||'')}</div></li>`).join('') || '<li>None</li>';
      document.getElementById('pdf-priority-body').innerHTML = (d.prioritized_tasks||[]).map(t => { const p = this.mapPriority(t.priority); return `<tr><td style="padding:12px;border:1px solid #E2E8F0;">${this.escape(t.title)}</td><td style="padding:12px;border:1px solid #E2E8F0;font-weight:700;color:${p.bg};">${p.label}</td><td style="padding:12px;border:1px solid #E2E8F0;">${t.impact||'-'}</td><td style="padding:12px;border:1px solid #E2E8F0;">${t.effort||'-'}</td></tr>`; }).join('') || '<tr><td colspan="4" style="padding:20px;text-align:center;">None</td></tr>';
      document.getElementById('pdf-actions-body').innerHTML = (d.action_items||[]).map(a => `<tr><td style="padding:10px;border:1px solid #E2E8F0;font-weight:600;">${this.escape(a.title)}</td><td style="padding:10px;border:1px solid #E2E8F0;">${this.escape(a.owner||'Unassigned')}</td><td style="padding:10px;border:1px solid #E2E8F0;">${this.escape(a.priority||'Medium')}</td></tr>`).join('') || '<tr><td colspan="3" style="padding:15px;text-align:center;">None</td></tr>';
      document.getElementById('pdf-jira-content').innerHTML = (d.jira_ready_tasks||[]).map(j => `<div style="padding:12px;border:1px solid #E2E8F0;border-radius:4px;margin-bottom:8px;background:#F8FAFC;"><div style="font-weight:800;color:#0F172A;margin-bottom:4px;">[${this.escape(j.priority||'P2')}] ${this.escape(j.title||j.summary)}</div><div style="font-size:11px;color:#475569;">${this.escape(j.description||'')}</div></div>`).join('') || '<p>None</p>';
      document.getElementById('pdf-notion-content').innerHTML = this.simpleMarkdown(d.notion_ready_doc || 'N/A');
      const email = d.stakeholder_email || {};
      document.getElementById('pdf-email-content').innerHTML = `<div style="margin-bottom:10px;"><strong>Subject:</strong> ${this.escape(email.subject||'Meeting Follow-up')}</div><div style="white-space:pre-wrap;font-size:12px;color:#475569;">${this.escape(email.body||email||'')}</div>`;
      if (this.auditData) {
        document.getElementById('pdf-audit-content').innerHTML = `<div style="display:flex;gap:20px;margin-bottom:16px;"><div style="background:#F1F5F9;padding:10px 20px;border-radius:8px;text-align:center;"><div style="font-size:10px;font-weight:700;color:#64748B;">QUALITY</div><div style="font-size:24px;font-weight:800;color:#0F172A;">${this.dom.auditScoreValue.textContent}</div></div><div style="padding-top:5px;"><div style="font-weight:700;">Status: <span style="color:${this.dom.auditPassLabel.style.color}">${this.dom.auditPassLabel.textContent}</span></div><div style="font-size:11px;color:#64748B;">Passes: ${this.auditLoopCount}/3</div></div></div>`;
      } else { document.getElementById('pdf-audit-content').innerHTML = '<p>No audit data.</p>'; }
      const el = document.getElementById('pdf-export-container');
      el.style.display = 'block';
      await html2pdf().set({ margin: [15,15], filename: `${this.config.pdfName}_${Date.now()}.pdf`, image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).from(el).save();
      el.style.display = 'none';
      this.toast('success', 'Export Complete', 'PDF saved to downloads.');
    } catch (err) { this.toast('error', 'Export Failed', err.message); }
    finally { btn.textContent = orig; btn.disabled = false; }
  }
};

window.app = app;
document.addEventListener('DOMContentLoaded', () => app.init());
