# ServiceNow Integration Guide

This guide shows how to integrate AgentTrust with ServiceNow for approval workflows, incident management, and change requests.

## Integration Architecture

```
AgentTrust                           ServiceNow
─────────────────────────────────────────────────
Approval Request  ──webhook──▶  Create Change Request
                                       │
                                       ▼
                                  Human reviews in ServiceNow
                                       │
                                       ▼
                                ServiceNow webhook ──▶  AgentTrust /approve API
                                                              │
                                                              ▼
                                                        Agent executes
```

## Integration Options

### Option 1: Webhook-Based (Recommended)
AgentTrust sends webhooks to ServiceNow when approval is needed. ServiceNow posts back when approved.

### Option 2: Polling-Based
ServiceNow polls AgentTrust API for pending approvals.

### Option 3: Bidirectional REST
Direct API calls both ways with proper authentication.

---

## Implementation: Webhook-Based Integration

### Step 1: Configure ServiceNow Incoming Webhook

In ServiceNow:

1. Navigate to **System Web Services > Scripted REST APIs**
2. Create new API: `AgentTrust Integration`
3. Create resource: `Approval Notification`
   - HTTP Method: `POST`
   - Relative Path: `/approval`

**Script:**
```javascript
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    
    var requestBody = request.body.data;
    
    // Extract approval details
    var approvalId = requestBody.approval_id;
    var agentName = requestBody.agent_name;
    var toolName = requestBody.tool_name;
    var action = requestBody.action;
    var reason = requestBody.reason;
    var parameters = JSON.stringify(requestBody.parameters);
    var riskLevel = requestBody.risk_level || 'MEDIUM';
    
    // Create Change Request
    var gr = new GlideRecord('change_request');
    gr.initialize();
    gr.short_description = 'AI Agent Approval Required: ' + toolName;
    gr.description = 'Agent: ' + agentName + '\n' +
                     'Tool: ' + toolName + '\n' +
                     'Action: ' + action + '\n' +
                     'Reason: ' + reason + '\n' +
                     'Parameters: ' + parameters + '\n' +
                     'AgentTrust Approval ID: ' + approvalId;
    
    // Set priority based on risk
    if (riskLevel === 'HIGH' || riskLevel === 'CRITICAL') {
        gr.priority = 1; // Critical
        gr.risk = 'High';
    } else if (riskLevel === 'MEDIUM') {
        gr.priority = 2; // High
        gr.risk = 'Medium';
    } else {
        gr.priority = 3; // Moderate
        gr.risk = 'Low';
    }
    
    gr.type = 'Standard'; // or 'Emergency' for critical
    gr.state = 'New';
    gr.assignment_group = 'your_approval_group_sys_id'; // Update this
    
    // Store AgentTrust approval ID in work notes for callback
    gr.work_notes = 'AGENTTRUST_APPROVAL_ID=' + approvalId;
    
    var changeRequestSysId = gr.insert();
    
    // Return success
    response.setStatus(200);
    response.setBody({
        success: true,
        change_request: changeRequestSysId,
        message: 'Change request created successfully'
    });
    
})(request, response);
```

### Step 2: Configure ServiceNow Outgoing Webhook (Business Rule)

Create a Business Rule that triggers when Change Request is approved:

1. Navigate to **System Definition > Business Rules**
2. Create new rule: `AgentTrust Approval Callback`
   - Table: `Change Request [change_request]`
   - When: `after`
   - Insert: `false`
   - Update: `true`
   - Condition: `current.state.changesTo('Closed Complete')`

**Script:**
```javascript
(function executeRule(current, previous /*null when async*/) {
    
    // Extract AgentTrust approval ID from work notes
    var workNotes = current.work_notes.toString();
    var approvalIdMatch = workNotes.match(/AGENTTRUST_APPROVAL_ID=([a-zA-Z0-9_-]+)/);
    
    if (!approvalIdMatch) {
        gs.warn('No AgentTrust approval ID found in change request');
        return;
    }
    
    var approvalId = approvalIdMatch[1];
    var decision = current.close_code == 'successful' ? 'approve' : 'reject';
    
    // Get AgentTrust API credentials from system properties
    var agenttrustUrl = gs.getProperty('agenttrust.api.url'); // e.g., https://api.agenttrust.com
    var agenttrustToken = gs.getProperty('agenttrust.api.token');
    
    // Call AgentTrust API
    var endpoint = agenttrustUrl + '/api/v1/approvals/' + approvalId + '/' + decision;
    
    var request = new sn_ws.RESTMessageV2();
    request.setEndpoint(endpoint);
    request.setHttpMethod('POST');
    request.setRequestHeader('Authorization', 'Bearer ' + agenttrustToken);
    request.setRequestHeader('Content-Type', 'application/json');
    
    var requestBody = {
        reason: 'Approved via ServiceNow Change Request: ' + current.number
    };
    request.setRequestBody(JSON.stringify(requestBody));
    
    var response = request.execute();
    var statusCode = response.getStatusCode();
    
    if (statusCode == 200) {
        gs.info('Successfully notified AgentTrust of approval decision for ' + approvalId);
        current.work_notes = 'AgentTrust notified: ' + decision;
        current.update();
    } else {
        gs.error('Failed to notify AgentTrust. Status: ' + statusCode + ', Body: ' + response.getBody());
    }
    
})(current, previous);
```

### Step 3: Configure AgentTrust to Send Webhooks

Create a new file for ServiceNow webhook sender:

**File: `packages/core/agenttrust/core/servicenow.py`**

---

## Step 4: Set Up AgentTrust Configuration

Add to `.env`:
```bash
# ServiceNow Integration
SERVICENOW_WEBHOOK_URL=https://your-instance.service-now.com/api/now/v1/agenttrust/approval
SERVICENOW_USERNAME=agenttrust_integration
SERVICENOW_PASSWORD=your_secure_password
SERVICENOW_ENABLED=true

# AgentTrust API token for ServiceNow callbacks
SERVICENOW_CALLBACK_TOKEN=your_long_secure_token_here
```

---

## Step 5: Test the Integration

### Test 1: Send Approval to ServiceNow
```bash
# From AgentTrust, trigger an approval that requires human review
curl -X POST http://localhost:8080/api/v1/gateway/execute \
  -H "Authorization: Bearer <agent_jwt>" \
  -H "Content-Type: application/json" \
  -d '{
    "tool_name": "create_purchase_order",
    "parameters": {
      "amount": 1000,
      "vendor": "Test Vendor"
    }
  }'

# Should return REQUIRE_APPROVAL
# Check ServiceNow for new Change Request
```

### Test 2: Approve in ServiceNow
1. Find the Change Request in ServiceNow
2. Review details
3. Approve and close as "Closed Complete"
4. ServiceNow should automatically notify AgentTrust
5. Check AgentTrust audit log for approval

---

## Alternative: REST API Polling (Simpler Setup)

If webhooks are complex, use polling instead:

### ServiceNow Scheduled Job

Create a Scheduled Script Execution that runs every 5 minutes:

```javascript
// Poll AgentTrust for pending approvals
var agenttrustUrl = gs.getProperty('agenttrust.api.url');
var agenttrustToken = gs.getProperty('agenttrust.api.token');

var request = new sn_ws.RESTMessageV2();
request.setEndpoint(agenttrustUrl + '/api/v1/approvals?status=PENDING&page_size=50');
request.setHttpMethod('GET');
request.setRequestHeader('Authorization', 'Bearer ' + agenttrustToken);

var response = request.execute();
var body = JSON.parse(response.getBody());

// For each pending approval, check if Change Request exists
body.approvals.forEach(function(approval) {
    var gr = new GlideRecord('change_request');
    gr.addQuery('work_notes', 'CONTAINS', 'AGENTTRUST_APPROVAL_ID=' + approval.id);
    gr.query();
    
    if (!gr.hasNext()) {
        // Create new Change Request (same logic as webhook above)
        createChangeRequest(approval);
    }
});

function createChangeRequest(approval) {
    // Same logic as webhook script above
}
```

---

## Security Best Practices

1. **Use HTTPS only** for all webhook endpoints
2. **Validate webhook signatures** to prevent spoofing
3. **Store credentials securely** in ServiceNow System Properties (encrypted)
4. **Use service accounts** with minimal permissions
5. **Implement rate limiting** on both sides
6. **Log all integration events** for audit
7. **Set webhook timeouts** to prevent hanging requests
8. **Use IP allowlisting** if possible

---

## Monitoring & Troubleshooting

### Check AgentTrust Logs
```bash
# Check if webhooks are being sent
grep "servicenow" logs/control-plane.log

# Check webhook failures
grep "webhook_failed" logs/control-plane.log
```

### Check ServiceNow Logs
1. Navigate to **System Logs > Application Logs**
2. Filter by source: `agenttrust`
3. Look for connection errors

### Common Issues

| Issue | Cause | Solution |
|-------|-------|----------|
| Webhook timeout | ServiceNow endpoint slow | Increase timeout, check network |
| Authentication failed | Wrong credentials | Verify token/password in system properties |
| Change Request not created | Script error | Check ServiceNow script logs |
| Callback not received | Firewall blocking | Check network/firewall rules |
| Duplicate requests | Retry logic | Implement idempotency keys |

---

## Advanced: Incident Management Integration

For security incidents, create ServiceNow Incident instead of Change Request:

```javascript
// In AgentTrust webhook handler for security incidents
var gr = new GlideRecord('incident');
gr.initialize();
gr.short_description = 'AI Agent Security Alert: ' + incident.type;
gr.urgency = 1; // High
gr.impact = 1; // High
gr.priority = 1; // Critical
gr.category = 'Security';
gr.assignment_group = 'security_team_sys_id';
gr.insert();
```

---

## Example: Complete Workflow

### Scenario: AI Agent Wants to Deploy to Production

1. **Agent requests:** `deploy_to_production`
2. **AgentTrust policy:** REQUIRE_APPROVAL (production changes)
3. **AgentTrust sends webhook** → ServiceNow
4. **ServiceNow creates** Change Request CR0001234
5. **Change manager reviews** in ServiceNow:
   - What: Deploy version 2.3.5
   - When: Requested now, can schedule
   - Who: Purchase Bot agent
   - Why: Automated deployment
   - Risk: HIGH
6. **Manager approves** in ServiceNow
7. **ServiceNow webhook** → AgentTrust `/approve` API
8. **AgentTrust issues** single-use approval token
9. **Agent retries** with approval token
10. **Gateway validates** token and executes deployment
11. **Audit log records** entire flow

---

## Next Steps

1. Create ServiceNow development instance (free from ServiceNow Developer Program)
2. Implement the webhook handlers
3. Test with synthetic approvals
4. Add monitoring and alerting
5. Document runbooks for your team
6. Train change managers on the process

---

## Resources

- [ServiceNow REST API Documentation](https://developer.servicenow.com/dev.do#!/reference/api/sandiego/rest/)
- [ServiceNow Business Rules](https://docs.servicenow.com/bundle/sandiego-application-development/page/script/business-rules/concept/c_BusinessRules.html)
- [AgentTrust API Documentation](http://localhost:8000/docs)
