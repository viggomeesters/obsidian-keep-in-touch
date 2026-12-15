# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.1] - 2026-12-15

### Changed

- README: install from the Obsidian community directory first; installing by hand from the latest release is the alternative.

### Fixed

- The date in a filled template is formatted through types declared in the plugin, which clears the type-safety warnings in the community directory's review of 0.1.0. Nothing changes in use.

## [0.1.0] - 2026-12-14

### Fixed

- The anniversary pop-up has the purple Congratulate button and the open gift and card actions, like the Today bar.
- *Coming up*: the action buttons line up: each kind in its own column, also when one is turned off, whatever the day label.

### Added

- Snooze in the anniversary pop-up: back after 15 minutes, 1 hour or 3 hours, the same day.
- Anniversary actions have deadlines: a gift a week before, a card three days before; the button turns orange, then red when overdue. Congratulate is a filled button, wide with its name in the Today bar. A bell per anniversary turns its pop-up on the day on or off; the pop-up skips anniversaries already congratulated.
- Anniversary actions: gift, card and congratulate as buttons in *Coming up* and *Today*, each with a pop-up; done ones stay green. One note per anniversary holds an entry per action and the done dates; congratulating counts as contact. Per anniversary you choose which actions apply (`anniversary_skip` on the person). *Coming up* keeps anniversaries 3 days after the day. Settings for the anniversary template, day heading and entry.
- Logging a contact asks the time as well as the day (default now); `{{time}}` is that time and the built-in note records it as `time`.
- Template placeholders `{{noteQuote}}` (the note as quote lines, for a callout bubble) and `{{date:FORMAT}}` / `{{date:FORMAT|locale}}`. *Recent contacts* shows the first line of an Activity bubble.
- People: **Add person** picks someone not followed yet and sets how often (also a command).
- *Log contact* saves with Enter; Shift+Enter makes a new line in the note.
- Paste a screenshot into the note of *Log contact*: the image, or the path Clop or Finder puts on the clipboard, is saved next to the interaction note and embedded below the note.
- Dashboard with four tiles (contact now, this week, birthdays, followed), *Contact needed* with **Contact had** and **Later**, upcoming birthdays and recent contacts (#1).
- Contacts from a configurable folder: one note per person or a folder note per person (#1).
- Log a contact (chat, call, in person, other; day; note) as one note per contact in its own folder, which also moves the person's last contact forward (#1).
- Contact frequency per person, a default frequency, and *Later* to hide someone for a number of days (#1).
- `keep-in-touch` code block with a `show:` line to pick sections (#1).
- `obsidian://keep-in-touch` links to open the dashboard, open the log window or log a contact at once (#1).
- Settings for the folder, frequencies, property names and extra properties for contact notes (#1).
- Anniversary calendar: a month view of birthdays and other yearly dates from an `anniversaries` list, one colour per kind, with a day panel (#3).
- *Contact needed* as cards with an avatar (photo from the vault, or initials) in a ring that fills towards the next contact (#3).
- *Today*: a bar for each anniversary of today; a *People* wall of everyone followed in a fixed order, coloured green, orange or red (#9).
- `show: people` in a code block now means the People wall (it used to be an alias of `due`); the section `due` now shows today's anniversaries only, everyone followed is on the People wall (#9, #11).
- An anniversary pop-up once a day when Obsidian opens, and a command to show it (#9).
- A template note for contact notes, with placeholders, for vaults with their own note conventions (#5).
- *Coming up* and the tile include all anniversaries; recent contacts show faces with a channel badge (#3).

### Changed

- People cards: less text. Small labels for the last contact (opens its note) and how often, a small ✓ for *Contact had*; the Later button is gone from the card (the command stays). Hover a card for ⋯ (or right-click): Edit the name, how often and whether you keep in touch, log a contact or open the note.
- Dashboard: the anniversary calendar and *Coming up* sit above *People*. In *Recent contacts* the name opens the person and the date opens the logged note; on a People card "Last contact …" opens that person's latest logged note.
- People: orange only the day before and the day contact is due; red once overdue or never contacted. Ring and label follow the card colour.
