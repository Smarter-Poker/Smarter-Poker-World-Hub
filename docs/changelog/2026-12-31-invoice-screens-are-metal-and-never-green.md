# Invoice screens are metal and never green, and the day before reminder is on (2026-12-31)

- **Flat look.** Each card drew its own flat frame, so there was no one place to make them premium.
  `src/lib/invoiceSkin.mjs` is now that place: navy steel, silver text, ice links, cobalt keys. The
  owner saw it in the chat before it was published.
- **Green.** Owner: "we don't use green anywhere either!" Paid and owed-to-you amounts were green
  because `docs/SMARTERDESIGN.md` allows it for real gains. They are chrome white now; unpaid stays
  ice blue, overdue stays red, and the words beside them say the same thing.
- **A zero in red.** Union Owes Clubs was red at 0.00, which read as a debt. Red needs an amount.
- **Reminder.** `invoice_reminder_settings.before_due_enabled` is on, with the words the owner saw.

Held by `__tests__/invoice-week.test.mjs`: no green on any invoice surface, every state its own
colour, every colour readable on the card, and every surface taking its look from the skin.
