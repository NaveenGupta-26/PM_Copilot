const axios = require('axios');

const JIRA_AUTH_URL = 'https://auth.atlassian.com/authorize';
const JIRA_TOKEN_URL = 'https://auth.atlassian.com/oauth/token';

class JiraIntegration {
  constructor() {
    this.clientId = process.env.JIRA_CLIENT_ID;
    this.clientSecret = process.env.JIRA_CLIENT_SECRET;
    this.callbackUrl = process.env.JIRA_CALLBACK_URL || 'http://localhost:3000/api/auth/jira/callback';
  }

  getAuthUrl(state) {
    const scopes = [
      'read:jira-user',
      'read:jira-work',
      'write:jira-work',
      'manage:jira-configuration'
    ].join(' ');

    return `${JIRA_AUTH_URL}?audience=api.atlassian.com&client_id=${this.clientId}&scope=${encodeURIComponent(scopes)}&redirect_uri=${encodeURIComponent(this.callbackUrl)}&state=${state}&response_type=code&prompt=consent`;
  }

  async exchangeCodeForToken(code) {
    const response = await axios.post(JIRA_TOKEN_URL, {
      grant_type: 'authorization_code',
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code: code,
      redirect_uri: this.callbackUrl
    });
    return response.data;
  }

  async getCloudId(accessToken) {
    const response = await axios.get('https://api.atlassian.com/oauth/token/accessible-resources', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    // For MVP, we take the first available site
    return response.data[0].id;
  }

  async createIssue(accessToken, cloudId, issueData) {
    const url = `https://api.atlassian.com/ex/jira/${cloudId}/rest/api/3/issue`;
    
    // Convert description to Atlassian Document Format (ADF) simple version
    const adfDescription = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: issueData.description || 'No description provided.' }]
        }
      ]
    };

    const payload = {
      fields: {
        project: { key: issueData.projectKey || 'PROJ' },
        summary: issueData.summary,
        description: adfDescription,
        issuetype: { name: issueData.issueType || 'Task' },
        priority: { name: issueData.priority || 'Medium' }
      }
    };

    const response = await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      }
    });

    return response.data;
  }
}

module.exports = new JiraIntegration();
