# Phase 19: PWA, offline drafts, push, AI and integrations

26 December 2026.

## Already in place

Installable application with update prompt, offline page and public-file cache; Web Push with
preferences and subscription cleanup; AI draft review behind a feature flag with no provider
connected; telemedicine, health devices and integration status pages.

## Added

Offline care drafts, as approved: unsent daily-round ticks, checklist ticks and short care notes,
identified by ID, encrypted on the device, expiring after 24 hours, removed at sign-out, off until
an organization administrator turns them on. Sending rechecks permission and rules, and an
idempotency key prevents double records. Policy and threat model:
[security/offline-data.md](security/offline-data.md).

## Limits

- The application must already be open when the connection drops.
- No background sync; iOS offers none.
- A round entry with measurements or other detail cannot be saved offline.
- A session that times out keeps its drafts for the same account; only signing out removes them.

## External

Payment, AI, video, laboratory, wearable and calendar providers are not connected. Nothing
simulates a successful connection.

## Verification

Unit tests for the draft policy, server tests for replay and re-authorization, and a browser test
that records a tick with the network off and sees it sent afterwards. Not tried on a real iPhone or
Android device.
