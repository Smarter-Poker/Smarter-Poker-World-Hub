# Notes are always readable, and the server decides how far saved hands go back

- **Player notes:** `/api/poker/player-notes` refused everything without Bankroll Pro, so a player could not read their own notes. It has no gate now. 25 notes are free and members keep unlimited; the database applies that to new notes only (Club Arena migration 20261223151946) and every note screen says so in words. The Player Notes section of the Bankroll Manager opens for everyone too.
- **Notes from a profile page could never be saved:** the page sent a hex colour and the table accepts a colour name. It is translated now, and a colour the player did not change is not rewritten.
- **Saved hands:** the browser used to ask for 50 or 1000. The server now lists the newest 50, or everything for a member, the free week, the All-Access pass, or a pass for Hand History or the Personal Assistant. Older hands stay saved, open by link, and are in the export.
- **Table hand history:** the action log of a hand older than 7 days opens for members, as in Club Arena. Results and money are always there.
