# Phone Push Diagnostics

## Assignment And Scope

The owner reported missing message alerts and then confirmed that the messages
are present in iPhone Notification Center, without the expected banner or sound.
This change corrects the maintained test-notification diagnostics and preserves
ordinary notification metadata in both World Hub workers. It does not claim to
change or verify the phone's notification presentation settings.

Repository: Smarter-Poker/Smarter-Poker-World-Hub.
Exact source base: f1acb50d757f671521e30887cc84b0cb25686297.
The cloud working directory is an isolated source snapshot restored through the
GitHub connector. Existing changed files have retained exact-base preimages and
Git blob identities. Source preparation and local qualification are complete;
protected submission, required hosted checks and Vercel publication remain
separate delivery steps owned by the parent task.

No database migration, message-send route change, production test send, recurring
job, new receipt-token model, permission change or consent change is included.

## Cause And Maintained Correction

The test route read push_subscriptions.last_used_at, which records provider
acceptance, and exposed it as thisDevice. The client and settings screen treated
that hint as a successful device test. The default test body also said that push
notifications were working on the device. A generic last_receipt_at is endpoint
history and is not evidence that this particular test displayed a banner or
played a sound.

The route now reports providerAccepted, queued, deviceReceiptUnknown and
presentationUnknown explicitly. It distinguishes an observed missing enrollment
from an unreadable subscription query. A matching endpoint's lastDeviceReceiptAt
is returned only as historical acknowledgment data. Legacy ok, thisDevice and
devices fields remain for compatibility; the settings screen uses the explicit
states instead of treating the old timestamp hint as display success.

The existing current-device distinction remains available through an explicit
thisDeviceProviderAcceptedRecently observation. It is true or false only when
the matching enrolled endpoint was read successfully, and otherwise remains
unknown. A recent acceptance produces: "Test sent. Check this device for the
notification." Stale or unknown device acceptance produces: "Test sent to your
account. Delivery to this device remains unconfirmed." Another device's recent
acceptance cannot stand in for the phone's acceptance. Neither result claims
that the test displayed a banner or played a sound.

A queued test reports: "Test saved for retry. Delivery has not been confirmed."
It does not claim to know whether an external send occurred without a recorded
acknowledgment. A device that is not registered receives a distinct message.
The iPhone guidance names Banners, Sounds, Silent Mode and Focus when the test
appears only in Notification Center. Device history no longer claims that a
generic acknowledgment proves pixels appeared on screen.

The senders put event and outboxId inside payload.data. Both workers previously
read only the top-level fields for ordinary notifications, losing those IDs
before showNotification. Accounting had its own flattening path. The worker
correction reads each field from the top level and then the nested data when
the top-level value is null or absent. It copies only those named metadata
fields. Accounting redaction and receipt-token handling retain their existing
boundaries.

## Regression Protection

- The executable diagnostics test runs the actual API handler, client adapter
  and settings click handler with local transports. It covers provider
  acceptance, no or old or fresh generic receipts, unreadable subscription
  responses, missing enrollment, queued work, failed persistence, explicit stop
  preferences, authentication, admin targeting, legacy API compatibility and
  repeated or unmounted UI interactions. The full API, adapter and handler path
  also covers a stale enrolled phone alongside a recently accepting sibling.
- Both actual worker sources run in isolated service-worker globals. Ordinary
  nested and legacy metadata, null fallback, top-level precedence, reduced-option
  display fallback, private receipt tokens and accounting redaction are checked.
- The same worker tests preserve ordinary message presentation intent: a visible
  app client does not suppress showNotification, no silent presentation is
  requested, and the existing message tag and renotify behavior remain intact.
  These are application behavior assertions, not proof of iPhone sound or banner
  presentation.
- The existing unconditional "Accounting Push Receipt And Ownership Contracts"
  step in build-safety-gate.yml now also executes the new diagnostics test and
  the expanded both-worker device-receipt test.

## Local Evidence

All 89 tests passed across eight directly related files:

- __tests__/push-test-diagnostics.test.mjs
- __tests__/push-worker-device-receipt.test.mjs
- __tests__/push-worker-delivery-receipt.test.mjs
- __tests__/push-invoice-routing.test.mjs
- __tests__/push-enrollment-nudge.test.mjs
- __tests__/push-service-worker.test.mjs
- __tests__/push-dedicated-worker.test.mjs
- __tests__/accounting-push-privacy.test.mjs

The new regression cases were also run against the retained unmodified source
preimages in an isolated fixture: 25 failures and 16 passes across 41 tests.
The original source fails the diagnostics and ordinary metadata assertions.
API/client/UI and worker JavaScript/JSX syntax
checks passed. The Safety Gate YAML parses and its existing unconditional step
contains the focused commands.

Local transports are stubbed and no notification was sent to a real device.
These checks establish the source contracts and rendering intent; they do not
certify physical-device delivery or iOS notification presentation. The owner
must observe the physical result of the existing Send Test action after the
relevant phone settings are checked. The parent task owns that interaction.

## Remaining Delivery Proof

Required hosted checks, protected merge and the existing hub-vanguard Vercel
source deployment must pass. After publication, verify the selected live
revision and the served dedicated /push/sw.js and generated /sw.js include the
metadata fallback. Verify the updated test result and settings copy through the
normal application. No application-level proof may be reported as confirmation
that iOS played a sound or showed a banner.
