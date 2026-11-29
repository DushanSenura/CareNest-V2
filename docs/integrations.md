# Integrations

The **Integrations** page reports what is actually connected. Provider secrets are environment
variables of the server; they are never sent to the browser.

| Integration              | State                                | Set-up                                        |
| ------------------------ | ------------------------------------ | --------------------------------------------- |
| Object storage (S3)      | Working                              | `S3_*`                                        |
| Email (SMTP)             | Working with a mail server           | `SMTP_*` for the worker; send a test message  |
| Web push                 | Working with keys; see [PWA](pwa.md) | `VAPID_*`                                     |
| Health devices           | Ingestion API; no vendor connector   | Register the device in CareNest               |
| Payment gateway          | **No adapter installed**             | Implement `PaymentProvider`                   |
| Video consultations      | **No provider**                      | Implement `VideoProvider` and a joining route |
| AI                       | **No provider**                      | Implement `AiProvider`; see [AI](ai.md)       |
| SMS, calendars, webhooks | Not built                            | —                                             |

There is no screen to enter provider credentials, enable or disable adapters per organization,
or read per-integration usage and error logs. Failed email and push jobs appear under **System
health**.

## Adding an adapter

An adapter is added only after the provider's current documentation, contract and test
environment have been verified.

| Boundary          | File                                         | Register with                 |
| ----------------- | -------------------------------------------- | ----------------------------- |
| `PaymentProvider` | `apps/api/src/modules/finance/gateway.ts`    | `PaymentProviders.register()` |
| `VideoProvider`   | `apps/api/src/modules/telemedicine/video.ts` | `VideoProviders.register()`   |
| `AiProvider`      | `apps/api/src/modules/ai/provider.ts`        | `AiProviders.register()`      |

A video adapter also needs a joining route and interface, which do not exist yet.

## Health device ingestion

1. A nurse or care manager registers the device. Its key is shown once.
2. The resident's consent of type **Health devices** is recorded, and the device is assigned.
3. The device or its gateway sends:

```http
POST /api/v1/device-readings
Authorization: Bearer cnd_…
Content-Type: application/json

{ "batteryPercent": 80,
  "readings": [ { "type": "HEART_RATE", "value": 72, "measuredAt": "2026-01-01T08:00:00Z" } ] }
```

Types: `HEART_RATE`, `OXYGEN_SATURATION`, `STEPS`, `ACTIVITY_MINUTES`, `SLEEP_MINUTES`; up to 200
per request. The answer counts accepted and duplicate readings. A reading more than five minutes
in the future refuses the batch. Values outside physical ranges are marked doubtful, and readings
over a day old are marked delayed. Nothing is accepted for a disabled or unassigned device, an
ended residency or withdrawn consent. A device silent for a day is flagged on the device list;
nobody is notified.

Readings are not clinical observations, raise no clinical alerts, and consumer devices are not
medical instruments.
