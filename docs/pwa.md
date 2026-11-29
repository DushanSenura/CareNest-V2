# Installable application and caching policy

## Installing

- Chrome, Edge and Android browsers offer **Install app**; CareNest also shows an install button
  under **My account → This application** when the browser provides one.
- iPhone and iPad: in Safari choose **Share → Add to Home Screen**. There is no install prompt.
- Installing needs HTTPS (or `localhost`).

## What is stored on the device

| Stored                                       | Not stored                                      |
| -------------------------------------------- | ----------------------------------------------- |
| Built scripts, styles and fonts              | Anything from the API                           |
| The offline page and application icons       | Pages showing records                           |
| Theme and sidebar preference (local storage) | Passwords, tokens or session data               |
|                                              | Documents, messages, clinical or financial data |

The service worker ([source](../apps/web/src/lib/service-worker.ts)) handles only `GET` requests
to the application's own origin. Page loads go to the network, with the offline page when that
fails. `/api` is never intercepted. Caches are named by build and old ones are removed when a new
version takes over. Unit tests check these rules; a browser test checks what is actually stored.

## Offline behaviour

CareNest is **online only**. There is no offline record keeping and nothing is queued to send
later. A banner says when the device is offline. If a connection fails during a save, the message
says the operation was **not confirmed**: open the record and check before trying again. Actions
that must not happen twice carry an idempotency key.

## Updates

A new version installs in the background and waits. The person is offered **Update**, which
reloads the page; nothing reloads by itself. Open pages check hourly.

## Push notifications

Needs a VAPID key pair, the background worker and a browser with Web Push. On iPhone and iPad it
works only after adding CareNest to the Home Screen (iOS 16.4 or later). Messages say only that
something is waiting. A subscription ends when the person signs out, the session is revoked or the
sign-in expires. The server posts only to the push services of Google, Mozilla, Apple and
Microsoft.

## Verified and not verified

Verified by automated tests in Chromium-based browsers (desktop and an emulated Android phone):
manifest and icons, service worker control, stored files, the offline page and subscription rules.

**Not verified:** installation on real iOS or Android devices, Safari or Firefox behaviour, and
delivery through a real push service.
