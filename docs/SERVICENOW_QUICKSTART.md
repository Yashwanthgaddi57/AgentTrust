# ServiceNow Integration - Quick Start

Get AgentTrust connected to ServiceNow in 15 minutes.

## Prerequisites

- ServiceNow instance (get free developer instance at [developer.servicenow.com](https://developer.servicenow.com))
- AgentTrust running (see main README)
- ServiceNow admin access

---

## Step 1: Configure AgentTrust (5 minutes)

### 1.1 Edit `.env` file:

```bash
# Enable ServiceNow
SERVICENOW_ENABLED=true

# ServiceNow REST API endpoint
# Replace 'dev12345' with your instance name
SERVICENOW_WEBHOOK_URL=https://dev12345.service-now.com/api/now/v1/agenttrust/approval

# Create a service account in ServiceNow and use those credentials
SERVICENOW_USERNAME=agenttrust_integration
SERVICENOW_PASSWORD=your_secure_password_here
```

### 1.2 Restart AgentTrust services:

```bash
# If using Docker
docker compose restart

# If running locally
# Stop services (Ctrl+C) and restart them
uvicorn agenttrust_control_plane.main:app --host 127.0.0.1 --port 8000
uvicorn agenttrust_gateway.main:app --host 127.0.0.1 --port 8080
```

---

## Step 2: Create ServiceNow User (2 minutes)

In ServiceNow:

1. Navigate to **User Administration > Users**
2. Click **New**
3. Fill in:
   - User ID: `agenttrust_integration`
   - First name: `AgentTrust`
   - Last name: `Integration`
   - Password: (set a strong password - same as in .env)
4. Add role: `rest_api_explorer` (or create custom role)
5. **Submit**

---

## Step 3: Create ServiceNow Incoming API (5 minutes)

### 3.1 Create Scripted REST API:

1. Navigate to **System Web Services > Scripted REST APIs**
2. Click **New**
3. Fill in:
   - Name: `AgentTrust Integration`
   - API ID: `agenttrust`
   - Namespace: `now` (or leave default)
4. **Submit**

### 3.2 Create API Resource:

Click **Resources** tab, then **New**:

- Resource name: `Approval Notification`
- HTTP method: `POST`
- Relative path: `/approval`

**Resource Script:**

```javascript
(function process(request, response) {
    
    var requestBody = request.body.data;
    
    // Log received approval request
    gs.info('AgentTrust approval received: ' + JSON.stringify(requestBody));
    
    // Extract details
    var approvalId = requestBody.approval_id;
    var agentName = requestBody.agent_name;
    var toolName = requestBody.tool_name;
    var action = requestBody.action;
    var reason = requestBody.reason;
    var riskLevel = requestBody.risk_level || 'MEDIUM';
    
    // Create Change Request
    var gr = new GlideRecord('change_request');
    gr.initialize();
    gr.short_description = 'AI Agent: ' + toolName;
    gr.description = 'Agent: ' + agentName + '\n' +
                     'Tool: ' + toolName + '\n' +
                     'Action: ' + action + '\n' +
                     'Reason: ' + reason + '\n' +
                     '\nParameters:\n' + JSON.stringify(requestBody.parameters, null, 2) +
                     '\n\n=== AgentTrust Approval ID ===\n' + approvalId;
    
    // Set priority based on risk
    if (riskLevel === 'HIGH' || riskLevel === 'CRITICAL') {
        gr.priority = 1;
        gr.risk = 'High';
    } else if (riskLevel === 'MEDIUM') {
        gr.priority = 2;
        gr.risk = 'Medium';
    } else {
        gr.priority = 3;
        gr.risk = 'Low';
    }
    
    gr.type = 'Standard';
    gr.state = 'New';
    gr.work_notes = 'AGENTTRUST_APPROVAL_ID=' + approvalId;
    
    var changeRequestSysId = gr.insert();
    
    response.setStatus(200);
    response.setBody({
        success: true,
        change_request: changeRequestSysId,
        message: 'Change request ' + gr.number + ' created'
    });
    
})(request, response);
```

Click **Submit**

---

## Step 4: Test the Integration (3 minutes)

### 4.1 Test from AgentTrust:

```bash
# Get an agent credential first
curl http://localhost:8000/api/v1/agents

# Execute a tool that requires approval
curl -X POST http://localhost:8080/api/v1/gateway/execute \
  -H "Authorization: Bearer YOUR_AGENT_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "tool_name": "create_purchase_order",
    "parameters": {
      "amount": 1000,
      "vendor": "Test Vendor"
    }
  }'
```

**Expected Result:**
```json
{
  "decision": "REQUIRE_APPROVAL",
  "approval_id": "apr_xyz123",
  ...
}
```

### 4.2 Check ServiceNow:

1. Navigate to **Change > All**
2. You should see a new Change Request
3. Title: "AI Agent: create_purchase_order"
4. Work Notes contain: `AGENTTRUST_APPROVAL_ID=apr_xyz123`

✅ **Success!** AgentTrust is now sending approval requests to ServiceNow.

---

## Step 5: Enable Callback (Optional - 10 minutes)

This enables ServiceNow to approve back to AgentTrust automatically.

### 5.1 Get AgentTrust API Token:

```bash
# Log into AgentTrust dashboard
# Navigate to Settings > API Keys
# Create new API key with 'approval:decide' permission
# Copy the token (starts with 'at_...')
```

### 5.2 Create ServiceNow System Property:

1. Navigate to **System Properties > System Properties**
2. Create two properties:
   - Name: `agenttrust.api.url`, Value: `http://your-agenttrust-host:8000`
   - Name: `agenttrust.api.token`, Value: `at_your_token_here`

### 5.3 Create Business Rule:

1. Navigate to **System Definition > Business Rules**
2. Click **New**
3. Fill in:
   - Name: `AgentTrust Approval Callback`
   - Table: `Change Request [change_request]`
   - When: `after`
   - Update: `true` (checked)
   - Filter Conditions: `State changes to Closed Complete`

**Script:**

```javascript
(function executeRule(current, previous) {
    
    var workNotes = current.work_notes.toString();
    var match = workNotes.match(/AGENTTRUST_APPROVAL_ID=([a-zA-Z0-9_-]+)/);
    
    if (!match) return;
    
    var approvalId = match[1];
    var decision = current.close_code == 'successful' ? 'approve' : 'reject';
    
    var apiUrl = gs.getProperty('agenttrust.api.url');
    var apiToken = gs.getProperty('agenttrust.api.token');
    var endpoint = apiUrl + '/api/v1/approvals/' + approvalId + '/' + decision;
    
    var request = new sn_ws.RESTMessageV2();
    request.setEndpoint(endpoint);
    request.setHttpMethod('POST');
    request.setRequestHeader('Authorization', 'Bearer ' + apiToken);
    request.setRequestHeader('Content-Type', 'application/json');
    request.setRequestBody(JSON.stringify({
        reason: 'Approved via ServiceNow CR: ' + current.number
    }));
    
    var response = request.execute();
    if (response.getStatusCode() == 200) {
        gs.info('AgentTrust notified: ' + decision);
    } else {
        gs.error('Failed to notify AgentTrust: ' + response.getBody());
    }
    
})(current, previous);
```

### 5.4 Test Callback:

1. Find your test Change Request
2. Change State to "Closed Complete"
3. Close Code: "Successful"
4. Update
5. Check AgentTrust audit log - approval should show as approved

---

## Troubleshooting

### "Connection refused" error

**Cause:** ServiceNow can't reach AgentTrust URL

**Solutions:**
- Ensure AgentTrust is accessible from internet (not localhost)
- Use ngrok or similar tunnel for testing: `ngrok http 8000`
- Update `SERVICENOW_WEBHOOK_URL` with public URL

### "Authentication failed" in ServiceNow

**Cause:** Wrong username/password in AgentTrust `.env`

**Solution:**
- Verify ServiceNow user exists
- Check password matches exactly
- Ensure user has REST API access

### "Approval not sent to ServiceNow"

**Cause:** ServiceNow integration not enabled or misconfigured

**Solution:**
```bash
# Check AgentTrust logs
docker compose logs control-plane | grep servicenow

# Or if running locally
grep servicenow logs/*.log
```

Look for "ServiceNow not configured" - verify `.env` settings

### Change Request not created

**Cause:** Script error in ServiceNow API

**Solution:**
1. Navigate to **System Logs > Application Logs**
2. Filter by Source: `agenttrust`
3. Check error details
4. Common issue: Assignment group sys_id not set

---

## Next Steps

- **Add approval workflows:** Configure different approval chains in ServiceNow
- **Add notifications:** Email/SMS when approval needed
- **Add incident integration:** Send security incidents to ServiceNow
- **Add metrics:** Track approval turnaround time
- **Add automation:** Auto-approve low-risk items during business hours

See [SERVICENOW_INTEGRATION.md](SERVICENOW_INTEGRATION.md) for advanced configuration.

---

## Quick Reference

**AgentTrust → ServiceNow:**
- Approval created → POST to ServiceNow REST API → Creates Change Request

**ServiceNow → AgentTrust:**
- Change Request closed → Business Rule fires → POST to AgentTrust API → Updates approval

**Key Files:**
- `.env` - AgentTrust ServiceNow config
- `packages/core/agenttrust/core/servicenow.py` - Integration code
- `docs/SERVICENOW_INTEGRATION.md` - Full documentation
