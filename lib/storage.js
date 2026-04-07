/**
 * Session Storage — File-based JSON persistence
 * Stores processed transcript sessions for history & replay.
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data', 'sessions');

// Ensure the data directory exists
function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

/**
 * Save a session to disk.
 */
function saveSession(id, data) {
  ensureDir();
  const filePath = path.join(DATA_DIR, `${id}.json`);
  const session = {
    id,
    createdAt: new Date().toISOString(),
    preview: (data.transcript || '').substring(0, 120),
    taskCount: (data.output?.action_items || []).length,
    approved: data.approved || false,
    data
  };
  fs.writeFileSync(filePath, JSON.stringify(session, null, 2), 'utf-8');
  return session;
}

/**
 * Load a single session.
 */
function loadSession(id) {
  ensureDir();
  const filePath = path.join(DATA_DIR, `${id}.json`);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

/**
 * List all sessions (metadata only — no full data).
 */
function listSessions() {
  ensureDir();
  const files = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
  return files.map(f => {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf-8'));
      return {
        id: raw.id,
        createdAt: raw.createdAt,
        preview: raw.preview,
        taskCount: raw.taskCount,
        approved: raw.approved
      };
    } catch { return null; }
  }).filter(Boolean).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Delete a session.
 */
function deleteSession(id) {
  ensureDir();
  const filePath = path.join(DATA_DIR, `${id}.json`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    return true;
  }
  return false;
}

module.exports = { saveSession, loadSession, listSessions, deleteSession };
