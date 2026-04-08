# 🚀 PM Copilot — Deployment Guide

PM Copilot uses a **split architecture** for production deployment:

| Component | Platform | Purpose |
|-----------|----------|---------|
| **Frontend** | Netlify | Static HTML/CSS/JS dashboard |
| **Backend** | Render (or any Node.js host) | Express API + AI orchestration |

> The backend uses **Server-Sent Events (SSE)** for real-time progress streaming during the multi-agent pipeline, which can run for several minutes. This exceeds Netlify Functions' timeout limits, so the backend must be deployed separately.

---

## Step 1: Deploy Backend on Render

1. **Push to GitHub** (or GitLab).
2. Go to [render.com](https://render.com) → **New Web Service**.
3. Connect your repo and configure:
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
   - **Environment**: Node
4. **Add Environment Variables** on Render:
   ```
   GROQ_API_KEY=your_groq_key
   GROQ_MODEL=llama-3.1-8b-instant
   PORT=10000
   SESSION_SECRET=your_random_secret
   JIRA_CLIENT_ID=your_jira_client_id
   JIRA_CLIENT_SECRET=your_jira_secret
   JIRA_CALLBACK_URL=https://your-app.onrender.com/api/auth/jira/callback
   ```
5. Deploy. Note your Render URL (e.g., `https://pm-copilot.onrender.com`).

---

## Step 2: Deploy Frontend on Netlify

### Option A: Netlify CLI
```bash
# Install Netlify CLI
npm install -g netlify-cli

# Login to Netlify
netlify login

# Deploy (from project root)
netlify deploy --prod --dir=public
```

### Option B: Git Integration
1. Go to [app.netlify.com](https://app.netlify.com) → **Add new site** → **Import from Git**.
2. Connect your repo.
3. Configure:
   - **Publish directory**: `public`
   - **Build command**: (leave blank — no build needed)
4. Deploy.

The `netlify.toml` in the project root auto-configures all settings.

---

## Step 3: Connect Frontend to Backend

After deploying both:

1. Open your Netlify-hosted site.
2. Go to **Settings** (⚙️) in the sidebar.
3. The **Backend URL** defaults to `https://pm-copilot-6qhq.onrender.com`. If you are using your own backend, enter your Render URL here.
4. Click **Save Settings**.

Or set it via browser console:
```js
app.setApiUrl('https://pm-copilot.onrender.com');
```

---

## CORS Configuration

The backend already has `cors()` middleware enabled. For production, you may want to restrict origins:

```js
// In server.js, replace app.use(cors()) with:
app.use(cors({
  origin: ['https://your-site.netlify.app'],
  credentials: true
}));
```

---

## Updating Jira Callback URL

When deploying to production, update your Jira OAuth app's callback URL:
1. Go to [developer.atlassian.com](https://developer.atlassian.com/console/myapps/)
2. Select your app → **Authorization** → **OAuth 2.0**
3. Update callback URL to: `https://your-app.onrender.com/api/auth/jira/callback`
4. Update `.env` / Render env vars accordingly.

---

## Architecture Diagram

```
┌──────────────────┐         ┌──────────────────────┐
│   Netlify CDN    │         │      Render.com      │
│                  │  API    │                      │
│  Static Frontend ├────────►│  Express Backend     │
│  (HTML/CSS/JS)   │  calls  │  (Node.js + SSE)     │
│                  │◄────────┤                      │
│  public/         │  SSE    │  8 AI Agents         │
│                  │ stream  │  Groq LLM (free)     │
└──────────────────┘         │  Session Storage     │
                             └──────────────────────┘
```
