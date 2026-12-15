# Keep in Touch

A personal relationship manager for Obsidian. See at a glance who you have not spoken to in a while and whose birthday is coming up, and log a contact in a few taps. Every person stays a plain Markdown note you own; every contact you log becomes a small note of its own.

![The dashboard in a dark theme: four tiles, a birthday of today on top, and the People wall with coloured cards](docs/images/dashboard-dark.png)

**[Keep in Touch in the Obsidian community directory](https://community.obsidian.md/plugins/keep-in-touch)** · [Install](#install) · [Latest release](https://github.com/viggomeesters/obsidian-keep-in-touch/releases/latest) · [MIT license](LICENSE)

> Tested on desktop (macOS). Screenshots use made-up people.

## What it does

- **Dashboard.** Click the people icon in the ribbon (or run **Keep in Touch: Open dashboard**). Four tiles show how many people need contact now, who is due this week, anniversaries in the next 30 days and how many people you follow. Below: *Today*, the *Anniversaries* calendar, *Coming up*, *People* and *Recent contacts*. A name opens the person; a date opens the note the contact was logged in.
- **Today.** A bar for each birthday or other anniversary of today, so you congratulate that day. Nothing when there is none.
- **People.** Everyone you follow as a card, always in the same order (most frequent contact first), with small labels for the last contact (click it to open that note) and how often. Hover a card for ⋯ to edit the name, how often or whether you keep in touch. Colours: green when fine, orange on the day before and the day contact is due, red once overdue or never contacted.
- **Anniversary pop-up.** On the day of a birthday or anniversary, Obsidian shows it when it opens, once a day, even without the dashboard open. Turn it off in the settings, or run **Show today's anniversaries**.
- **Faces and rings.** Each person gets an avatar: their photo, or initials in their own colour. A ring around it fills as the next contact comes closer, turns orange the day before and on the day contact is due, and red once you are overdue; dashed when you have no contact on record.
- **Anniversary calendar.** A month view of birthdays and your own yearly dates (a wedding, the day you met, a pet's adoption), one colour per kind. Click a day to see who and how many years.
- **Contact had.** One click on a person opens a small window: choose Chat, Call, In person or Other, the day (today by default) and an optional note. Saving creates one note for that contact and moves the person's last contact forward.
- **Later.** The command **Remind me later about this contact** puts someone on hold for a week (configurable): grey on the People wall and not counted as needing contact, without pretending you were in touch.
- **How often.** Set a frequency per person: every week, every month, every 3 months, a year or any number of days.
- **In any note.** A `keep-in-touch` code block shows the dashboard, or only the sections you pick.
- **Your notes, your structure.** It reads the people already in your vault. Rename the properties it uses to match your own.
- **Private.** No network access, no telemetry.

## Your contacts

Choose the folder in the settings (default `People`). Two layouts work, side by side:

```text
People/Ann de Vries.md          one note per person
People/ann/ann.md               a folder per person with a note of the same name
```

Every note directly in the folder counts as a person, so keep other notes (such as a note with the dashboard) elsewhere.

A person's note keeps a few properties. All are optional; the plugin only writes the ones it owns (last contact, frequency, hidden until) and never touches the rest of the note.

```yaml
---
name: Ann de Vries
birthday: 1990-07-02        # or 07-02 when you do not know the year
anniversaries:
  - 2015-06-20 Wedding      # or 06-20 Wedding
  - 2019-03-02 Met
photo: "[[ann.jpg]]"         # a picture in the vault; without it, initials
contact_frequency: 30       # days; 2w, 3m and 1y work too
last_contact: 2026-03-14
---
```

Without a known last contact, a followed person is due now. A missing birthday stays unknown.

## Logged contacts

**Contact had** writes one note per contact, next to the person:

```text
People/ann/20260314-contact-ann/20260314-contact-ann.md
People/ann-de-vries/20260314-contact-ann-de-vries/20260314-contact-ann-de-vries.md   (for People/Ann de Vries.md)
```

```markdown
---
date: 2026-03-14
contact: "[[ann]]"
channel: call
---

# Call with Ann de Vries

Talked about the move.
```

The last contact on the dashboard is the latest of the person's `last_contact` and these notes, so a contact note you add by hand counts too. A second contact on the same day gets `-2`, `-3`, and so on. Under *Settings → Contact notes* you can add fixed properties to every contact note, for example `type: event`.

### Your own template

To add someone to the People wall, use **Add person** on the People card (or the command *Add a person to follow*) and choose how often.

To match your vault's conventions, point *Settings → Contact notes → Template* at a note. **Contact had** then fills that note instead of the built-in one:

| Placeholder | Becomes |
|---|---|
| `{{date}}`, `{{time}}` | the day and time of the contact (both chosen when you log it) |
| `{{date:D MMMM YYYY}}`, `{{date:D MMMM YYYY\|nl}}` | the day in a [Moment format](https://momentjs.com/docs/#/displaying/format/), optionally in another language |
| `{{title}}` | "Call with Ann de Vries" |
| `{{name}}`, `{{contact}}`, `{{contactPath}}` | the person's name, a wikilink to their note, and its path |
| `{{channel}}`, `{{channelLabel}}` | `call`, and "Call" |
| `{{note}}` | what you typed, with any pasted screenshots |
| `{{noteQuote}}` | the same as quote lines (`> …`), for a callout such as an Activity bubble; the title when you typed nothing |
| `{{folder}}`, `{{folderUrl}}` | the new note's folder, and its `file://` address on desktop |

In the properties, each value is written so the YAML stays valid (quoted where needed). `{{folderUrl}}` is empty on mobile. Whatever the template holds, the plugin makes sure the date, `contact` and `channel` properties are set, so the contact counts on the dashboard.

![The log window: Chat, Call, In person or Other, the day and a note](docs/images/log-contact.png)

## Anniversary calendar

![The anniversary pop-up: a birthday today with a Congratulated button](docs/images/anniversary-popup.png)

![The anniversary calendar for December: chips with a face and first name on each day, a legend of kinds and the selected day below](docs/images/calendar.png)

Arrows move a month; *Today* jumps back. Anniversaries come from `birthday` and the `anniversaries` list on each person's note. A date without a year shows no age.

### Gift, card, congratulate

Each anniversary in *Coming up* (and in *Today*) has three buttons: **gift**, **card** and **congratulate**. A button opens a pop-up to note what you got, what you wrote or how you congratulated (with how: chat, call, in person or other); Enter saves. The button then stays green. Everything for one anniversary lands in one note next to the person, such as `People/ann/20261215-birthday-ann/20261215-birthday-ann.md`: an entry per action and the day it was done (`gift`, `card`, `congratulated`). Congratulating also counts as contact. A green button opens that note.

A gift is due a week before the day and a card three days before: their buttons turn orange the day before that deadline and on it, and red once it has passed. **Congratulate** is filled in colour so it stands out, and in the *Today* bar it is a wide button with its name. The bell next to the buttons (shown while *Anniversary pop-up* is on) turns the pop-up on the day on or off for that anniversary (`Birthday: reminder` in `anniversary_skip`); the pop-up leaves out anniversaries you already congratulated and shows the same buttons: a wide Congratulate, and gift and card while still open. **Snooze** brings it back after 15 minutes, 1 hour or 3 hours (the same day).

Right-click an anniversary (or use ⋯) to choose which actions apply to it: for a colleague's birthday, turn off gift and card. That choice is kept on the person's note as `anniversary_skip: ["Birthday: gift", "Birthday: card"]` and holds for the next years; the same menu undoes a done action or opens the note. *Coming up* keeps an anniversary for 3 days after it passed.

Under *Settings → Anniversary notes* you can set a template for the note and the shape of each entry, for example an Activity bubble:

```text
Day heading: > [!activity-day|{{date}}] {{date:D MMMM YYYY|nl}}
Entry:       > [!activity-message|human] Me
             > **{{action}}**
             {{noteQuote}}
             >
             > *{{time}} · Me · Keep in touch*
```

## In a note

````markdown
```keep-in-touch
show: tiles, people
```
````

Sections: `tiles`, `today`, `people`, `calendar`, `birthdays` (coming up), `recent`, in the order you write them. Without a `show:` line the block shows the whole dashboard.

![The dashboard embedded in a weekly review note: tiles and the People wall](docs/images/embed.png)

## Commands

| Command | What it does |
|---|---|
| Open dashboard | Opens the dashboard tab, or switches to it. |
| Log a contact | For the open person's note, or pick someone first. |
| Set contact frequency for this contact | On a person's note. |
| Remind me later about this contact | On a person's note; puts them on hold for a week. |
| Show today's anniversaries | The anniversary pop-up, on request. |

## Links

For shortcuts on a phone, launchers or other apps:

```text
obsidian://keep-in-touch                                  open the dashboard
obsidian://keep-in-touch?contact=ann                      open the log window for Ann
obsidian://keep-in-touch?contact=ann&channel=call         log a call with Ann today
obsidian://keep-in-touch?contact=ann&channel=chat&note=Sent%20the%20recipe&date=2026-03-13
```

`contact` matches the note's file name, the `name` property or an alias. `channel` is `chat`, `call`, `in-person` or `other`.

## Settings

| Setting | Default |
|---|---|
| Contacts folder | `People` |
| Default frequency | empty: only people with their own frequency are followed |
| Later | 7 days |
| Anniversary pop-up | on |
| Birthdays ahead | 30 days |
| Property names | `last_contact`, `contact_frequency`, `birthday`, `anniversaries`, `photo`, `contact_snooze_until`, and `date` on contact notes |
| Extra properties for contact notes | none |

## Privacy and access

Keep in Touch reads and writes notes in your contacts folder only, through Obsidian's own file API. Photos come from your vault only; web addresses are ignored. It makes no network requests, collects nothing and has no telemetry.

## Install

Keep in Touch is in the [Obsidian community directory](https://community.obsidian.md/plugins/keep-in-touch).

1. In Obsidian, open *Settings → Community plugins* and turn on community plugins if they are off.
2. Choose **Browse** and search for "Keep in Touch".
3. Choose **Install**, then **Enable**.

By hand instead: put `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/viggomeesters/obsidian-keep-in-touch/releases/latest) in `<your vault>/.obsidian/plugins/keep-in-touch/` (`.obsidian` is a hidden folder), then reload the list of installed plugins in *Settings → Community plugins* and turn on **Keep in Touch**. To build it yourself: `npm ci && npm run build`.

## Development

```bash
npm ci
./scripts/check.sh                                   # manifest, versions, build, tests, official lint
node scripts/make-fixtures.mjs <test-vault>/People   # made-up people and contacts
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [RELEASING.md](RELEASING.md).

## License

[MIT](LICENSE)
