---
name: matter-intake
description: Open a new Matter (notes-first or linked to an existing or newly created client) through mvryks MCP tools.
---

# Matter Intake

1. Check existing clients with `client_list` if a client name is mentioned.
2. If the client does not exist and client details were provided, call `client_create`.
3. Call `matter_open` with a concise title, optional `clientId`, and initial intake `summary`.
4. Confirm the created Matter slug and subfolder path back to the user.
