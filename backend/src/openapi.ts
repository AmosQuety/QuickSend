/** OpenAPI 3.1 description of the QuickSend API, served at /api/v1/openapi.json. */
const channel = { type: "string", enum: ["email", "sms", "push", "inapp"] };
const priority = { type: "string", enum: ["immediate", "transactional", "batch"], default: "transactional" };
const status = { type: "string", enum: ["queued", "processing", "retrying", "sent", "skipped", "failed"] };
const pageParams = [
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
  { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } }
];
const idParam = (name: string) => ({ name, in: "path", required: true, schema: { type: "string" } });
const json = (schema: unknown) => ({ "application/json": { schema } });
const ok = (description: string, schema: unknown = { type: "object" }) => ({ description, content: json(schema) });
const errors = {
  "400": { description: "Invalid request", content: json({ $ref: "#/components/schemas/Error" }) },
  "401": { description: "Missing or invalid credentials", content: json({ $ref: "#/components/schemas/Error" }) },
  "404": { description: "Not found", content: json({ $ref: "#/components/schemas/Error" }) }
};
const tenant = [{ ApiKey: [] }, { AdminKey: [], ApplicationId: [] }];
const admin = [{ AdminKey: [] }];

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "QuickSend API",
    version: "1.0.0",
    description:
      "Multi-tenant notification platform: one API for email, SMS, push and in-app messages, with templates, user preferences, retries and delivery tracking."
  },
  servers: [{ url: "/api/v1" }],
  components: {
    securitySchemes: {
      ApiKey: { type: "apiKey", in: "header", name: "x-api-key", description: "An application's API key." },
      AdminKey: { type: "http", scheme: "bearer", description: "The server's ADMIN_API_KEY." },
      ApplicationId: { type: "apiKey", in: "header", name: "x-application-id", description: "With the admin key, which application to act for." },
      SubscriberToken: { type: "apiKey", in: "header", name: "x-subscriber-token", description: "A token from POST /subscribers/{userId}/token." }
    },
    schemas: {
      Error: { type: "object", properties: { error: { type: "string" }, details: {} }, required: ["error"] },
      TriggerRequest: {
        type: "object",
        required: ["event", "recipient_id"],
        properties: {
          event: { type: "string", example: "ORDER_SHIPPED" },
          recipient_id: { type: "string", example: "user_123" },
          channel,
          channels: { type: "array", items: channel },
          priority,
          request_id: { type: "string", description: "Idempotency key" },
          data: { type: "object", additionalProperties: true, example: { order_id: "ORD-00231" } },
          recipient: {
            type: "object",
            properties: {
              email: { type: "string", format: "email" },
              phone_number: { type: "string", example: "+256700000000" },
              push_tokens: { type: "array", items: { type: "string" } },
              preferred_language: { type: "string", example: "en" }
            }
          }
        }
      },
      TriggerResponse: {
        type: "object",
        properties: {
          notification_id: { type: "string" },
          status,
          duplicate: { type: "boolean" },
          notifications: { type: "array", items: { type: "object", properties: { id: { type: "string" }, channel, status } } }
        }
      },
      Notification: {
        type: "object",
        properties: {
          id: { type: "string" },
          application_id: { type: "string", format: "uuid" },
          event_name: { type: "string" },
          recipient_id: { type: "string" },
          channel,
          priority,
          status,
          request_id: { type: ["string", "null"] },
          data: { type: "object" },
          metadata: { type: "object" },
          retry_count: { type: "integer" },
          rendered_subject: { type: ["string", "null"] },
          rendered_body: { type: ["string", "null"] },
          read_at: { type: ["string", "null"], format: "date-time" },
          sent_at: { type: ["string", "null"], format: "date-time" },
          created_at: { type: "string", format: "date-time" }
        }
      },
      Template: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          event_name: { type: "string" },
          channel,
          language: { type: "string" },
          subject: { type: ["string", "null"] },
          template_content: { type: "string", description: "LiquidJS; email may be MJML or HTML" },
          version: { type: "integer" },
          is_active: { type: "boolean" }
        }
      },
      Subscriber: {
        type: "object",
        properties: {
          external_id: { type: "string" },
          email: { type: ["string", "null"] },
          phone_number: { type: ["string", "null"] },
          push_tokens: { type: "array", items: { type: "string" } },
          preferred_language: { type: "string" },
          metadata: { type: "object" }
        }
      },
      Preference: {
        type: "object",
        properties: {
          email_enabled: { type: "boolean" },
          sms_enabled: { type: "boolean" },
          push_enabled: { type: "boolean" },
          inapp_enabled: { type: "boolean" }
        }
      },
      Application: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          type: { type: "string" },
          api_key_prefix: { type: "string" },
          rate_limit: { type: "integer" },
          is_active: { type: "boolean" }
        }
      }
    }
  },
  paths: {
    "/health": { get: { summary: "Service health", security: [], responses: { "200": ok("Healthy"), "503": ok("Degraded") } } },
    "/notifications/trigger": {
      post: {
        summary: "Trigger a notification",
        security: tenant,
        requestBody: { required: true, content: json({ $ref: "#/components/schemas/TriggerRequest" }) },
        responses: {
          "202": ok("Queued", { $ref: "#/components/schemas/TriggerResponse" }),
          "200": ok("Duplicate request_id: the original notifications", { $ref: "#/components/schemas/TriggerResponse" }),
          "422": ok("No template and no channel given", { $ref: "#/components/schemas/Error" }),
          "429": ok("Rate limit exceeded", { $ref: "#/components/schemas/Error" }),
          ...errors
        }
      }
    },
    "/notifications": {
      get: {
        summary: "List notifications",
        security: tenant,
        parameters: [
          ...pageParams,
          { name: "status", in: "query", schema: status },
          { name: "channel", in: "query", schema: channel },
          { name: "event_name", in: "query", schema: { type: "string" } },
          { name: "recipient_id", in: "query", schema: { type: "string" } },
          { name: "since", in: "query", schema: { type: "string", format: "date-time" } }
        ],
        responses: { "200": ok("A page of notifications"), ...errors }
      }
    },
    "/notifications/{id}": {
      get: {
        summary: "A notification and its delivery timeline",
        security: tenant,
        parameters: [idParam("id")],
        responses: { "200": ok("Notification", { $ref: "#/components/schemas/Notification" }), ...errors }
      }
    },
    "/notifications/{id}/retry": {
      post: { summary: "Retry a failed or skipped notification", security: tenant, parameters: [idParam("id")], responses: { "202": ok("Requeued"), ...errors } }
    },
    "/templates": {
      get: { summary: "List templates", security: tenant, responses: { "200": ok("Templates", { type: "array", items: { $ref: "#/components/schemas/Template" } }) } },
      post: {
        summary: "Create a template (a new active version)",
        security: tenant,
        requestBody: { required: true, content: json({ $ref: "#/components/schemas/Template" }) },
        responses: { "201": ok("Created", { $ref: "#/components/schemas/Template" }), ...errors }
      }
    },
    "/templates/preview": {
      post: { summary: "Render a template without saving it", security: tenant, responses: { "200": ok("Rendered subject and body"), ...errors } }
    },
    "/templates/{id}": {
      get: { summary: "Get a template", security: tenant, parameters: [idParam("id")], responses: { "200": ok("Template"), ...errors } },
      put: { summary: "Save changes as a new version", security: tenant, parameters: [idParam("id")], responses: { "200": ok("New version"), ...errors } },
      delete: { summary: "Delete a template version", security: tenant, parameters: [idParam("id")], responses: { "204": { description: "Deleted" }, ...errors } }
    },
    "/templates/{id}/activate": {
      post: { summary: "Make this version the active one", security: tenant, parameters: [idParam("id")], responses: { "200": ok("Activated"), ...errors } }
    },
    "/subscribers": {
      get: { summary: "List subscribers", security: tenant, parameters: pageParams, responses: { "200": ok("A page of subscribers") } }
    },
    "/subscribers/{userId}": {
      put: {
        summary: "Create or update a subscriber",
        security: tenant,
        parameters: [idParam("userId")],
        requestBody: { content: json({ $ref: "#/components/schemas/Subscriber" }) },
        responses: { "200": ok("Saved", { $ref: "#/components/schemas/Subscriber" }), ...errors }
      },
      get: { summary: "Get a subscriber", security: tenant, parameters: [idParam("userId")], responses: { "200": ok("Subscriber"), ...errors } },
      delete: { summary: "Delete a subscriber", security: tenant, parameters: [idParam("userId")], responses: { "204": { description: "Deleted" }, ...errors } }
    },
    "/subscribers/{userId}/token": {
      post: {
        summary: "Create a subscriber token for the inbox and live updates",
        security: tenant,
        parameters: [idParam("userId")],
        responses: { "201": ok("Token", { type: "object", properties: { token: { type: "string" }, expires_at: { type: "string" } } }) }
      }
    },
    "/subscribers/{userId}/preferences": {
      get: { summary: "A subscriber's preferences", security: tenant, parameters: [idParam("userId")], responses: { "200": ok("Preferences") } }
    },
    "/subscribers/{userId}/preferences/{eventName}": {
      put: {
        summary: "Set channel preferences for an event (\"*\" for all events)",
        security: tenant,
        parameters: [idParam("userId"), idParam("eventName")],
        requestBody: { content: json({ $ref: "#/components/schemas/Preference" }) },
        responses: { "200": ok("Saved"), ...errors }
      }
    },
    "/inbox/{userId}": {
      get: {
        summary: "In-app inbox",
        security: [{ SubscriberToken: [] }, ...tenant],
        parameters: [idParam("userId"), ...pageParams, { name: "unread", in: "query", schema: { type: "boolean" } }],
        responses: { "200": ok("Inbox page with unread_count"), ...errors }
      }
    },
    "/inbox/{userId}/read": {
      post: {
        summary: "Mark notifications read",
        security: [{ SubscriberToken: [] }, ...tenant],
        parameters: [idParam("userId")],
        requestBody: { content: json({ oneOf: [{ type: "object", properties: { ids: { type: "array", items: { type: "string" } } } }, { type: "object", properties: { all: { const: true } } }] }) },
        responses: { "200": ok("Count updated") }
      }
    },
    "/applications": {
      get: { summary: "List applications", security: admin, responses: { "200": ok("Applications", { type: "array", items: { $ref: "#/components/schemas/Application" } }) } },
      post: { summary: "Create an application (the API key is returned once)", security: admin, responses: { "201": ok("Created with api_key") } }
    },
    "/applications/{id}": {
      patch: { summary: "Update name, rate limit or active state", security: admin, parameters: [idParam("id")], responses: { "200": ok("Updated") } },
      delete: { summary: "Delete an application and its data", security: admin, parameters: [idParam("id")], responses: { "204": { description: "Deleted" } } }
    },
    "/applications/{id}/rotate-key": {
      post: { summary: "Issue a new API key", security: admin, parameters: [idParam("id")], responses: { "200": ok("New api_key") } }
    },
    "/admin/stats": {
      get: {
        summary: "Delivery statistics",
        security: admin,
        parameters: [
          { name: "days", in: "query", schema: { type: "integer", default: 7 } },
          { name: "application_id", in: "query", schema: { type: "string" } }
        ],
        responses: { "200": ok("Totals, rates and a daily series") }
      }
    },
    "/admin/notifications": {
      get: { summary: "Notifications across applications", security: admin, parameters: pageParams, responses: { "200": ok("A page of notifications") } }
    }
  }
} as const;
