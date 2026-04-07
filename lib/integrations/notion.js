const axios = require('axios');

const NOTION_AUTH_URL = 'https://api.notion.com/v1/oauth/authorize';
const NOTION_TOKEN_URL = 'https://api.notion.com/v1/oauth/token';

class NotionIntegration {
  constructor() {
    this.clientId = process.env.NOTION_CLIENT_ID;
    this.clientSecret = process.env.NOTION_CLIENT_SECRET;
    this.callbackUrl = process.env.NOTION_CALLBACK_URL || 'http://localhost:3000/api/auth/notion/callback';
  }

  getAuthUrl(state) {
    return `${NOTION_AUTH_URL}?owner=user&client_id=${this.clientId}&redirect_uri=${encodeURIComponent(this.callbackUrl)}&state=${state}&response_type=code`;
  }

  async exchangeCodeForToken(code) {
    const credentials = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    const response = await axios.post(NOTION_TOKEN_URL, {
      grant_type: 'authorization_code',
      code: code,
      redirect_uri: this.callbackUrl
    }, {
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/json'
      }
    });
    return response.data;
  }

  async createPage(accessToken, parentId, title, contentMarkdown) {
    const url = 'https://api.notion.com/v1/pages';
    
    // Simplistic Markdown to Notion Block conversion (just paragraphs for MVP)
    const blocks = contentMarkdown.split('\n').filter(line => line.trim()).map(line => ({
      object: 'block',
      type: 'paragraph',
      paragraph: {
        rich_text: [{ type: 'text', text: { content: line.substring(0, 2000) } }]
      }
    }));

    const payload = {
      parent: { page_id: parentId },
      properties: {
        title: {
          title: [{ text: { content: title } }]
        }
      },
      children: blocks.slice(0, 100) // Notion limit per request
    };

    const response = await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Notion-Version': '2022-06-28'
      }
    });

    return response.data;
  }
}

module.exports = new NotionIntegration();
