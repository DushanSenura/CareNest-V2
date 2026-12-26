# Offline care drafts: data policy and threat model

## What may be kept on a device

Only unsent ticks and short care notes, and only while the organization administrator has turned the feature on
(Organization profile → Settings). It is off by default.

| Kept                           | Contents                                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Care record not yet sent       | Resident ID, date, activity and time, outcome, amount, notes of at most 500 characters, and the title typed for unscheduled care                             |
| Checklist tick not yet sent    | Checklist item ID                                                                                                                                            |
| Daily-round entry not yet sent | Resident ID, round, activity, status, assistance, service name, time, note of at most 500 characters. Entries with measurements or other detail are not kept |

Never kept: names, medication, observations, resident records, documents, photographs or anything
read from the server. The service worker stores only the application's public files.

A note or title is free text, so a person can type a name into it. Staff should be told not to.

## Lifetime

- Encrypted with AES-GCM under a key generated on the device that the browser will not export.
- Removed once the server accepts it, or after 24 hours, whichever comes first. Expiry is applied
  the next time the application reads the drafts, so an unused device still holds the encrypted
  entry until then.
- Removed, with the key, at sign-out and when the organization turns the feature off.
- Kept when a session ends by timing out, so that care written during a long outage is not lost.
  It is shown and sent only to the same account.

## Sending

Drafts are sent through the ordinary API with the current session. Permission, resident access,
dates and clinical rules are checked again when they arrive. Each draft carries an idempotency key,
so a lost reply never records care twice. A refusal is shown to the person, who can retry or
discard the entry; nothing overwrites another person's record.

Checklist items can only be ticked offline, not reopened. A tick for an item someone else has
already ticked changes nothing.

## Threats

| Threat                               | Protection                                                        | What remains                                                                                     |
| ------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Lost or shared device                | Short life, little content, wiped at sign-out, device screen lock | Someone with the unlocked browser profile and developer tools can use the key to read the drafts |
| Files copied from the device         | Encrypted at rest                                                 | The key is stored by the same browser; this is not protection against a full copy of the profile |
| Script injected into the application | The application's usual defences                                  | Injected script could read drafts, as it could read the screen                                   |
| Next user of a shared computer       | Drafts are tied to an account; others' drafts are deleted on read | A person who does not sign out leaves entries until expiry                                       |
| Access removed while offline         | Re-checked by the server                                          | The entry is refused and stays on the device until discarded or expired                          |

## Limits

- The application must already be open when the connection drops. Pages are not stored, so
  reloading without a connection shows the offline page; kept drafts remain for later.
- Sending happens while the application is open. There is no background sync (iOS does not offer it).
- Private browsing may refuse to store anything; the entry is then not saved and the person is told.
- Devices used for offline work need a screen lock and should not be shared accounts.
