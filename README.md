# PM Copilot 🚀

**PM Copilot** is a high-fidelity, multi-agent AI orchestrator designed to transform raw meeting transcripts into execution-ready project management artifacts.

It automates the work of a Product Manager by extracting context, cleaning data, prioritizing tasks, and generating documentation for Jira, Notion, and stakeholder communication.

---

## ✨ Key Features

- **8-Agent Pipeline**: Specialized agents for Context Extraction, Data Cleanup, Task Prioritization, Jira/Notion Formatting, and Stakeholder Communication.
- **Mandatory 3-Pass Audit**: A recursive loop between Audit and Correction agents that ensures 100% accuracy and zero hallucination before final output.
- **Real-Time Progress**: A dynamic, server-sent events (SSE) powered UI that shows every step of the agentic process.
- **Ready-to-Use Outputs**: Directly generates:
  - 📝 **Jira-Ready Tasks** (Title, Description, Priority)
  - 📑 **Notion Documentation** (Formatted meeting summaries)
  - ✉️ **Stakeholder Emails** (Professional, concise updates)

---

## 🛠️ Tech Stack

- **Backend**: Node.js & Express
- **Frontend**: Vanilla HTML5, CSS3, and JavaScript (No heavy frameworks)
- **AI Models**: Groq Cloud (Llama 3.1 8B/70B)
- **Infrastructure**: Designed for deployment on **Render** (or any Node.js environment)

---

## 🚀 Getting Started

### 1. Prerequisites
- [Node.js](https://nodejs.org/) (v18.x or higher recommended)
- A **Groq Cloud API Key** (Free tier available)

### 2. Installation
Clone the repository (or extract the source) and install dependencies:
```bash
npm install
```

### 3. Environment Setup
Create a `.env` file in the root directory and add your Groq API key:
```env
GROQ_API_KEY=your_actual_key_here
GROQ_MODEL=llama-3.1-8b-instant
PORT=3000
```

### 4. Running Locally
Start the development server:
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

---

