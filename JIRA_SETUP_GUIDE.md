# 🎫 Jira OAuth 2.0 Setup Guide

Follow these steps to generate the credentials needed for the **PM Copilot Jira Integration**.

### Phase 1: Create an App on Atlassian Developer Console
1.  **Login**: Go to the [Atlassian Developer Console](https://developer.atlassian.com/console/myapps/).
2.  **Create App**:
    -   Click **'Create'** > **'OAuth 2.0 (3LO)'**.
    -   Name your app (e.g., `PM-Copilot-Development`).
    -   Agree to the Terms and click **'Create'**.

### Phase 2: Configure Scopes & APIs
1.  **Permissions**: On the left sidebar, click **'Permissions'**.
2.  **Add Jira API**: Next to **'Jira API'**, click **'Add'**.
3.  **Configure Scopes**: Click **'Configure'** and 'Add' these specific scopes (needed for reading/writing tasks):
    -   `read:jira-user`
    -   `read:jira-work`
    -   `write:jira-work`
    -   `manage:jira-configuration`
4.  **Save**: Standard Atlassian apps save automatically once scopes are added.

### Phase 3: Set the Redirect URL
1.  **Authorization**: On the left sidebar, click **'Authorization'**.
2.  **Configure Callback**:
    -   Click **'Configure'** next to **'OAuth 2.0 (3LO)'**.
    -   **Callback URL**: `http://localhost:3000/api/auth/jira/callback`
3.  **Save Changes**.

### Phase 4: Get Your Credentials
1.  **Settings**: On the left sidebar, click **'Settings'**.
2.  **Copy**: Find your **'Client ID'** and **'Secret'**.

### Phase 5: Update Your Environment
1.  Open your **`.env`** file in the root directory.
2.  Paste these lines below your `GROQ_API_KEY`:
    ```env
    JIRA_CLIENT_ID="PASTE_YOUR_CLIENT_ID_HERE"
    JIRA_CLIENT_SECRET="PASTE_YOUR_SECRET_HERE"
    JIRA_CALLBACK_URL="http://localhost:3000/api/auth/jira/callback"
    SESSION_SECRET="random-string-here"
    ```
3.  **Restart Server**: Stop the `node server.js` terminal (Ctrl+C) and run it again.

> [!TIP]
> After restarting, your Jira tab in PM Copilot will now show **"DISCONNECTED"** (Red dot) instead of "REQUIRES SETUP". You can then click **'CONNECT'** to enjoy full sync capabilities!
