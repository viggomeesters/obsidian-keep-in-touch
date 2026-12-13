import {
	ItemView,
	MarkdownRenderChild,
	Menu,
	Notice,
	setIcon,
	TFile,
	type WorkspaceLeaf,
} from "obsidian";
import {
	BIRTHDAY,
	kindClass,
	dueOf,
	healthOf,
	shortDays,
	shortFrequency,
	peopleWall,
	todaysOccasions,
	ACTION_INFO,
	ACTIONS,
	PAST_DAYS,
	actionsFor,
	occasionKey,
	actionDeadline,
	actionState,
	reminderOn,
	REMINDER,
	CHANNEL_INFO,
	colourIndex,
	dateKey,
	daysBetween,
	describeFrequency,
	describeYears,
	initials,
	monthDays,
	occasionsInMonth,
	progressOf,
	relativeDays,
	shiftMonth,
	summarize,
	summaryOf,
	upcomingOccasions,
	weekdayOf,
	type Contact,
	type Due,
	type Health,
	type Interaction,
	type Occasion,
} from "./contacts.ts";
import type KeepInTouch from "./main.ts";
import type { Snapshot } from "./main.ts";

export const DASHBOARD_VIEW = "keep-in-touch-dashboard";

export const SECTIONS = [
	"tiles",
	"due",
	"calendar",
	"birthdays",
	"people",
	"recent",
] as const;
export type Section = (typeof SECTIONS)[number];

/** Other names a `show:` line may use. */
const SECTION_ALIASES: Record<string, Section> = {
	anniversaries: "birthdays",
	upcoming: "birthdays",
	actions: "due",
	today: "due",
	wall: "people",
};

/** How many interactions the recent list shows. */
const RECENT = 10;
/** Avatar colours, picked per name; the theme's own colours. */
const FACE_TONES = 8;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The sections a `show:` line picks, in its order; null when there is no line or it names no known section. */
export function pickedSections(source: string): Section[] | null {
	const line = source
		.split("\n")
		.map((l) => l.trim())
		.find((l) => /^show\s*:/i.test(l));
	if (!line) return null;
	const picked = line
		.replace(/^show\s*:/i, "")
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.map((s) => SECTION_ALIASES[s] ?? s)
		.filter((s): s is Section => (SECTIONS as readonly string[]).includes(s));
	return picked.length ? [...new Set(picked)] : null;
}


/**
 * Draws the dashboard into `root` and redraws it when a contact or interaction
 * changes or the day turns. Used by the view and the code block.
 */
export class Dashboard {
	private unsubscribe: (() => void) | null = null;
	private clock: number | null = null;
	private shownDay = "";
	/** Bumped on every render, so a slow read of an older render never fills a newer one. */
	private generation = 0;
	/** The calendar's month (YYYY-MM) and selected day. */
	private month: string;
	private selected: string;

	constructor(
		private readonly plugin: KeepInTouch,
		private readonly root: HTMLElement,
		private readonly sections: readonly Section[],
		private readonly embedded: boolean,
		private readonly withHeader = !embedded,
	) {
		const today = dateKey(new Date());
		this.month = today.slice(0, 7);
		this.selected = today;
	}

	start(): void {
		this.unsubscribe = this.plugin.onChange(() => this.render());
		this.clock = window.setInterval(() => {
			if (dateKey(new Date()) !== this.shownDay) this.render();
		}, 60_000);
		this.render();
	}

	stop(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
		if (this.clock !== null) window.clearInterval(this.clock);
		this.clock = null;
		this.generation++;
	}

	render(): void {
		const generation = ++this.generation;
		const snapshot = this.plugin.snapshot();
		const today = dateKey(new Date());
		// At midnight the calendar follows the new day when it showed the old one.
		if (this.shownDay && this.shownDay !== today && this.selected === this.shownDay) {
			this.selected = today;
			this.month = today.slice(0, 7);
		}
		this.shownDay = today;
		const { root } = this;
		const scroll = root.scrollTop;
		const focus = root.querySelector<HTMLElement>(":focus")?.dataset.focus;
		root.empty();
		root.addClass("kit-dashboard");
		root.toggleClass("is-embedded", this.embedded);
		if (this.withHeader) this.header(root);
		if (!snapshot.contacts.length) {
			this.empty(root);
			return;
		}
		for (const section of this.sections) {
			if (section === "tiles") this.tiles(root, snapshot, today);
			if (section === "due") this.due(root, snapshot, today);
			if (section === "people") this.people(root, snapshot, today);
			if (section === "calendar") this.calendar(root, snapshot, today);
			if (section === "birthdays") this.upcoming(root, snapshot, today);
			if (section === "recent") this.recent(root, snapshot, today, generation);
		}
		root.scrollTop = scroll;
		if (focus)
			root
				.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus)}"]`)
				?.focus();
	}

	// ---- Header -----------------------------------------------------------

	private header(root: HTMLElement): void {
		const head = root.createDiv({ cls: "kit-head" });
		if (!this.embedded) {
			const title = head.createDiv({ cls: "kit-title" });
			setIcon(
				title.createSpan({
					cls: "kit-title-icon",
					attr: { "aria-hidden": "true" },
				}),
				"users",
			);
			title.createSpan({ text: "Keep in touch" });
		}
		const actions = head.createDiv({ cls: "kit-head-actions" });
		const log = actions.createEl("button", { cls: "mod-cta kit-log" });
		setIcon(
			log.createSpan({ cls: "kit-log-icon", attr: { "aria-hidden": "true" } }),
			"plus",
		);
		log.createSpan({ text: "Log a contact" });
		log.addEventListener("click", () =>
			this.plugin.pickContact((c) => this.plugin.openLog(c)),
		);
	}

	private empty(root: HTMLElement): void {
		const card = root.createDiv({ cls: "kit-card kit-empty" });
		card.createDiv({ cls: "kit-card-title", text: "No contacts yet" });
		card.createEl("p", {
			text: `Keep in touch reads the notes in "${this.plugin.settings.folder}": one note per person, or a folder per person with a note of the same name. Choose another folder in the settings.`,
		});
	}

	// ---- Tiles ------------------------------------------------------------

	private tiles(root: HTMLElement, snapshot: Snapshot, today: string): void {
		const s = summarize(
			snapshot.contacts,
			today,
			this.plugin.settings.birthdayDays,
		);
		const grid = root.createDiv({ cls: "kit-tiles" });
		this.tile(
			grid,
			"Contact now",
			s.overdue,
			"alarm-clock",
			s.overdue ? "kit-tone-overdue" : "kit-tone-calm",
		);
		this.tile(grid, "This week", s.thisWeek, "calendar-clock", "kit-tone-soon");
		this.tile(
			grid,
			"Anniversaries",
			s.birthdays,
			"cake",
			"kit-tone-birthday",
			`in ${this.plugin.settings.birthdayDays} days`,
		);
		this.tile(
			grid,
			"Followed",
			s.followed,
			"users",
			"kit-tone-calm",
			`of ${snapshot.contacts.length}`,
		);
	}

	private tile(
		parent: HTMLElement,
		label: string,
		value: number,
		icon: string,
		tone: string,
		note?: string,
	): void {
		const tile = parent.createDiv({ cls: ["kit-tile", tone] });
		const top = tile.createDiv({ cls: "kit-tile-top" });
		setIcon(
			top.createSpan({ cls: "kit-tile-icon", attr: { "aria-hidden": "true" } }),
			icon,
		);
		top.createSpan({ cls: "kit-tile-label", text: label });
		tile.createDiv({ cls: "kit-tile-value", text: String(value) });
		if (note) tile.createDiv({ cls: "kit-tile-note", text: note });
	}

	// ---- Cards and faces ------------------------------------------------------

	private card(root: HTMLElement, title: string, icon: string): HTMLElement {
		const card = root.createDiv({ cls: "kit-card" });
		const head = card.createDiv({ cls: "kit-card-title" });
		setIcon(
			head.createSpan({
				cls: "kit-card-icon",
				attr: { "aria-hidden": "true" },
			}),
			icon,
		);
		head.createSpan({ text: title });
		return card;
	}

	/** A round photo, or initials in the person's colour. */
	private face(
		parent: HTMLElement,
		contact: Contact,
		size: "s" | "m" | "l",
	): HTMLElement {
		const face = parent.createDiv({
			cls: [
				"kit-face",
				`kit-face-${size}`,
				`kit-face-tone-${colourIndex(contact.name, FACE_TONES)}`,
			],
			attr: { "aria-hidden": "true" },
		});
		const url = this.plugin.photoUrl(contact);
		const showInitials = () => face.createSpan({ cls: "kit-face-initials", text: initials(contact.name) });
		if (url) {
			const img = face.createEl("img", { attr: { src: url, alt: "" } });
			// An unreadable picture falls back to initials.
			img.addEventListener("error", () => {
				img.remove();
				showInitials();
			});
		} else showInitials();
		return face;
	}

	/**
	 * A face inside a ring that fills towards the next contact: green, orange
	 * in the last week, red once due. Dashed when the last contact is unknown.
	 */
	private ringFace(
		parent: HTMLElement,
		contact: Contact,
		health: Health,
		today: string,
	): void {
		const progress = progressOf(contact, today);
		const wrap = parent.createDiv({
			cls: [
				"kit-ring",
				`kit-ring-${health}`,
				...(progress === Infinity ? ["is-unknown"] : []),
			],
		});
		const svg = wrap.createSvg("svg", {
			attr: { viewBox: "0 0 72 72", "aria-hidden": "true" },
		});
		const r = 33;
		const length = 2 * Math.PI * r;
		svg.createSvg("circle", {
			cls: "kit-ring-track",
			attr: { cx: 36, cy: 36, r },
		});
		const filled = progress === null ? 0 : Math.min(1, progress);
		svg.createSvg("circle", {
			cls: "kit-ring-fill",
			attr: {
				cx: 36,
				cy: 36,
				r,
				"stroke-dasharray": `${(length * filled).toFixed(1)} ${length.toFixed(1)}`,
				transform: "rotate(-90 36 36)",
			},
		});
		this.face(wrap, contact, "l");
	}

	// ---- Today and the people wall ---------------------------------------------

	/** Today's birthdays and other anniversaries, as bars; nothing when there are none. */
	private due(root: HTMLElement, snapshot: Snapshot, today: string): void {
		// All of today's, also once congratulated: their buttons stay visible and green.
		const occasions = todaysOccasions(snapshot.contacts, today, true);
		if (!occasions.length) {
			// In a note an empty block would look broken; the dashboard tab simply leaves it out.
			if (this.embedded) this.card(root, "Today", "cake").createDiv({ cls: "kit-muted", text: "No birthdays or anniversaries today." });
			return;
		}
		const card = this.card(root, "Today", "cake");
		const list = card.createDiv({ cls: "kit-bars", attr: { role: "list" } });
		for (const o of occasions) this.occasionBar(list, o, snapshot);
	}

	private occasionBar(list: HTMLElement, o: Occasion, snapshot: Snapshot): void {
		const bar = list.createDiv({ cls: ["kit-bar", "kit-bar-occasion", kindClass(o.label)], attr: { role: "listitem" } });
		const face = this.face(bar, o.contact, "m");
		face.addClass("kit-face-kind", kindClass(o.label));
		const main = bar.createDiv({ cls: "kit-bar-main" });
		const title = main.createDiv({ cls: "kit-bar-title" });
		setIcon(title.createSpan({ cls: "kit-bar-icon", attr: { "aria-hidden": "true" } }), o.label === BIRTHDAY ? "cake" : "party-popper");
		this.nameLink(title, o.contact);
		const years = describeYears(o);
		main.createDiv({ cls: "kit-bar-meta", text: `${o.label} today${years ? ` · ${years}` : ""}` });
		this.actionButtons(bar, o, snapshot, true);
		this.occasionMenu(bar, o, snapshot);
	}

	/** Gift, card and congratulate for one anniversary: green once done; a done one opens the note. */
	/** `wide`: the Today bar, where Congratulate gets its name; rows keep fixed columns. */
	private actionButtons(parent: HTMLElement, o: Occasion, snapshot: Snapshot, wide = false): void {
		const today = dateKey(new Date());
		const record = snapshot.anniversaries.get(occasionKey(o.contact.path, o.label, o.date));
		const actions = actionsFor(o.contact, o.label);
		const box = parent.createDiv({ cls: "kit-acts" });
		for (const action of ACTIONS) {
			// A turned-off action keeps its place, so each kind stays in its own column.
			if (!actions.includes(action)) {
				box.createSpan({ cls: "kit-act-slot", attr: { "aria-hidden": "true" } });
				continue;
			}
			const info = ACTION_INFO[action];
			const doneOn = record?.done[action];
			const done = doneOn !== undefined;
			const state = done ? "done" : actionState(o.date, action, today);
			const congratulate = action === "congratulate";
			const due = longDate(actionDeadline(o.date, action));
			const button = box.createEl("button", {
				cls: [
					"kit-act",
					"clickable-icon",
					`is-${state}`,
					...(congratulate ? ["kit-act-congratulate"] : []),
					...(congratulate && !done && wide ? ["is-wide"] : []),
				],
				attr: {
					"aria-label": done
						? `${info.done}${doneOn ? ` on ${longDate(doneOn)}` : ""}: open the note`
						: `${info.label}: ${o.contact.name}${congratulate ? "" : ` (by ${due})`}${state === "late" ? ", overdue" : ""}`,
					"aria-pressed": String(done),
					"data-focus": `act:${o.contact.path}:${o.label}:${action}`,
				},
			});
			setIcon(button.createSpan({ cls: "kit-act-icon", attr: { "aria-hidden": "true" } }), info.icon);
			if (button.hasClass("is-wide")) button.createSpan({ cls: "kit-act-label", text: "Congratulate" });
			button.addEventListener("click", (event) => {
				event.stopPropagation();
				if (done && record) this.openPath(record.path);
				else this.plugin.openAction(o, action);
			});
		}
		// The pop-up on the day, on or off for this anniversary (only while pop-ups are on at all).
		if (!this.plugin.settings.anniversaryReminder) return;
		const ringing = reminderOn(o.contact, o.label);
		const bell = box.createEl("button", {
			cls: ["kit-bell", "clickable-icon", ...(ringing ? ["is-on"] : [])],
			attr: {
				"aria-label": ringing ? "Pop-up on the day: on (click to turn off)" : "Pop-up on the day: off (click to turn on)",
				"aria-pressed": String(ringing),
				"data-focus": `bell:${o.contact.path}:${o.label}`,
			},
		});
		setIcon(bell, ringing ? "bell" : "bell-off");
		bell.addEventListener("click", (event) => {
			event.stopPropagation();
			this.plugin.toggleAction(o.contact, o.label, REMINDER).catch((error: unknown) => {
				console.error("Keep in touch: could not change the pop-up", error);
				new Notice(`Keep in touch: could not update ${o.contact.name}. Nothing was changed.`);
			});
		});
	}

	/** Right-click or ⋯ on an anniversary: which actions apply, undo, open the note. */
	private occasionMenu(row: HTMLElement, o: Occasion, snapshot: Snapshot): void {
		const show = (event: MouseEvent) => {
			const record = snapshot.anniversaries.get(occasionKey(o.contact.path, o.label, o.date));
			const applies = actionsFor(o.contact, o.label);
			const menu = new Menu();
			for (const action of ACTIONS) {
				menu.addItem((item) =>
					item
						.setTitle(ACTION_INFO[action].label)
						.setIcon(ACTION_INFO[action].icon)
						.setChecked(applies.includes(action))
						.onClick(() => {
							this.plugin.toggleAction(o.contact, o.label, action).catch((error: unknown) => {
								console.error("Keep in touch: could not change the actions", error);
								new Notice(`Keep in touch: could not update ${o.contact.name}. Nothing was changed.`);
							});
						}),
				);
			}
			const ringing = reminderOn(o.contact, o.label);
			menu.addSeparator();
			menu.addItem((item) =>
				item
					.setTitle("Pop-up on the day")
					.setIcon(ringing ? "bell" : "bell-off")
					.setChecked(ringing)
					.onClick(() => {
						this.plugin.toggleAction(o.contact, o.label, REMINDER).catch((error: unknown) => {
							console.error("Keep in touch: could not change the pop-up", error);
							new Notice(`Keep in touch: could not update ${o.contact.name}. Nothing was changed.`);
						});
					}),
			);
			if (record) {
				menu.addSeparator();
				for (const action of ACTIONS) {
					if (record.done[action] === undefined) continue;
					menu.addItem((item) =>
						item
							.setTitle(`Undo: ${ACTION_INFO[action].done}`)
							.setIcon("undo-2")
							.onClick(() => {
								this.plugin.undoAction(record, action).catch((error: unknown) => {
									console.error("Keep in touch: could not undo", error);
									new Notice(`Keep in touch: could not undo in ${record.path}. Nothing was changed.`);
								});
							}),
					);
				}
				menu.addItem((item) => item.setTitle("Open note").setIcon("file-text").onClick(() => this.openPath(record.path)));
			}
			menu.showAtMouseEvent(event);
		};
		const more = row.createEl("button", {
			cls: "kit-more clickable-icon",
			attr: { "aria-label": `Actions for this ${o.label.toLowerCase()}`, type: "button" },
		});
		setIcon(more, "more-horizontal");
		more.addEventListener("click", (event) => {
			event.stopPropagation();
			show(event);
		});
		row.addEventListener("contextmenu", (event) => {
			event.preventDefault();
			event.stopPropagation();
			show(event);
		});
	}

	private openPath(path: string): void {
		const file = this.plugin.app.vault.getAbstractFileByPath(path);
		if (file instanceof TFile) void this.plugin.app.workspace.getLeaf(!this.embedded).openFile(file);
	}

	/** Everyone followed, always in the same order (most frequent first), coloured by how they are doing. */
	private people(root: HTMLElement, snapshot: Snapshot, today: string): void {
		const people = peopleWall(snapshot.contacts);
		const card = this.card(root, "People", "users");
		if (this.plugin.settings.defaultFrequency <= 0) {
			const add = card.querySelector(".kit-card-title")?.createEl("button", {
				cls: "kit-card-action",
				attr: { "aria-label": "Add a person to keep in touch with" },
			});
			if (add) {
				setIcon(add.createSpan({ attr: { "aria-hidden": "true" } }), "user-plus");
				add.createSpan({ text: "Add person" });
				add.addEventListener("click", () => this.plugin.addPerson());
			}
		}
		if (!people.length) {
			card.createDiv({ cls: "kit-muted", text: this.plugin.settings.defaultFrequency > 0
				? "Nobody followed yet: add person notes to your contacts folder."
				: "Nobody followed yet: use Add person to choose who you want to keep in touch with." });
			return;
		}
		const legend = card.createDiv({ cls: "kit-legend kit-health-legend" });
		for (const [health, label] of [["ok", "Fine"], ["soon", "Due today or tomorrow"], ["neglected", "Needs contact"]] as const) {
			const item = legend.createSpan({ cls: "kit-legend-item" });
			item.createSpan({ cls: ["kit-legend-dot", `kit-health-${health}`] });
			item.createSpan({ text: label });
		}
		// The newest interaction note per person (interactions come newest first).
		const latest = new Map<string, Interaction>();
		for (const item of snapshot.interactions) {
			if (item.contactPath && !latest.has(item.contactPath)) latest.set(item.contactPath, item);
		}
		const grid = card.createDiv({ cls: "kit-people" });
		for (const contact of people) {
			const due = dueOf(contact, today);
			const health = healthOf(due);
			const person = grid.createDiv({ cls: ["kit-person", `kit-person-${health}`] });
			this.ringFace(person, contact, health, today);
			this.moreButton(person, contact);
			person.addEventListener("contextmenu", (event) => {
				event.preventDefault();
				event.stopPropagation();
				this.personMenu(contact).showAtMouseEvent(event);
			});
			const body = person.createDiv({ cls: "kit-person-body" });
			this.nameLink(body, contact);
			const chips = body.createDiv({ cls: "kit-chips" });
			this.lastContactChip(chips, contact, latest.get(contact.path), today);
			if (contact.frequency !== null) {
				const often = chips.createSpan({
					cls: "kit-chip",
					attr: { title: `Contact ${describeFrequency(contact.frequency)}` },
				});
				setIcon(often.createSpan({ cls: "kit-chip-icon", attr: { "aria-hidden": "true" } }), "repeat");
				often.createSpan({ text: shortFrequency(contact.frequency) });
			}
			const foot = body.createDiv({ cls: "kit-person-foot" });
			foot.createSpan({ cls: ["kit-pill", `kit-pill-${health}`], text: due.state === "snoozed" ? "Later" : dueText(due) });
			const had = foot.createEl("button", {
				cls: "kit-had clickable-icon",
				attr: { "aria-label": `Contact had with ${contact.name}`, "data-focus": `had:${contact.path}` },
			});
			setIcon(had, "check");
			had.addEventListener("click", () => this.plugin.openLog(contact));
		}
	}

	/** A small label with the last contact ("9d"); it opens the note it was logged in. */
	private lastContactChip(parent: HTMLElement, contact: Contact, item: Interaction | undefined, today: string): void {
		const last = contact.lastContact;
		const text = last ? shortDays(daysBetween(today, last)) : "never";
		const title = last ? `Last contact ${longDate(last)} (${relativeDays(daysBetween(today, last))})` : "No contact recorded yet";
		const linked = last && item && item.date === last;
		const chip = linked
			? parent.createEl("a", { cls: "kit-chip kit-chip-link", href: "#", attr: { title: `${title}: open the note` } })
			: parent.createSpan({ cls: "kit-chip", attr: { title } });
		setIcon(chip.createSpan({ cls: "kit-chip-icon", attr: { "aria-hidden": "true" } }), "history");
		chip.createSpan({ text });
		if (linked) {
			chip.addEventListener("click", (event) => {
				event.preventDefault();
				void this.open(item.path, event);
			});
		}
	}

	/** The ⋯ button that shows on hover, like Marquee's cards. */
	private moreButton(parent: HTMLElement, contact: Contact): void {
		const button = parent.createEl("button", {
			cls: "kit-more clickable-icon",
			attr: { "aria-label": `Actions for ${contact.name}`, type: "button", "data-focus": `more:${contact.path}` },
		});
		setIcon(button, "more-horizontal");
		button.addEventListener("click", (event) => {
			event.stopPropagation();
			this.personMenu(contact).showAtMouseEvent(event);
		});
	}

	private personMenu(contact: Contact): Menu {
		const menu = new Menu();
		menu.addItem((item) =>
			item.setTitle("Edit…").setIcon("pencil").onClick(() => this.plugin.openEdit(contact)),
		);
		menu.addItem((item) =>
			item.setTitle("Contact had…").setIcon("check").onClick(() => this.plugin.openLog(contact)),
		);
		menu.addItem((item) =>
			item.setTitle("Open note").setIcon("file-text").onClick(() => {
				const file = this.plugin.app.vault.getAbstractFileByPath(contact.path);
				if (file instanceof TFile) void this.plugin.app.workspace.getLeaf(!this.embedded).openFile(file);
			}),
		);
		return menu;
	}

	// ---- Calendar ---------------------------------------------------------------

	private calendar(root: HTMLElement, snapshot: Snapshot, today: string): void {
		const card = this.card(root, "Anniversaries", "calendar-heart");
		card.addClass("kit-calendar");
		const nav = card.createDiv({ cls: "kit-cal-nav" });
		nav.createDiv({ cls: "kit-cal-month", text: monthName(this.month) });
		const buttons = nav.createDiv({ cls: "kit-cal-buttons" });
		const todayButton = buttons.createEl("button", {
			cls: "kit-text-button",
			text: "Today",
			attr: { "data-focus": "cal:today" },
		});
		todayButton.addEventListener("click", () => {
			this.month = today.slice(0, 7);
			this.selected = today;
			this.render();
		});
		this.navButton(buttons, "chevron-left", "Previous month", "cal:prev", () =>
			this.setMonth(shiftMonth(this.month, -1)),
		);
		this.navButton(buttons, "chevron-right", "Next month", "cal:next", () =>
			this.setMonth(shiftMonth(this.month, 1)),
		);

		const occasions = occasionsInMonth(snapshot.contacts, this.month);
		const grid = card.createDiv({
			cls: "kit-cal-grid",
		});
		for (const name of WEEKDAYS)
			grid.createDiv({ cls: "kit-cal-weekday", text: name });
		const days = monthDays(this.month);
		for (let i = 0; i < weekdayOf(days[0]); i++)
			grid.createDiv({ cls: "kit-cal-blank" });
		for (const date of days) {
			const items = occasions.get(date) ?? [];
			const cell = grid.createEl("button", {
				cls: [
					"kit-cal-day",
					...(date === today ? ["is-today"] : []),
					...(date === this.selected ? ["is-selected"] : []),
					...(items.length ? ["has-items"] : []),
				],
				attr: {
					"aria-label": `${longDate(date)}${items.length ? `: ${items.map((o) => `${o.contact.name}, ${o.label.toLowerCase()}`).join("; ")}` : ""}`,
					"aria-pressed": String(date === this.selected),
					"data-focus": `day:${date}`,
				},
			});
			cell.createDiv({
				cls: "kit-cal-number",
				text: String(Number(date.slice(8))),
			});
			if (items.length) {
				const chips = cell.createDiv({ cls: "kit-cal-chips" });
				for (const o of items.slice(0, 2)) {
					const chip = chips.createDiv({ cls: ["kit-cal-chip", kindClass(o.label)] });
					this.face(chip, o.contact, "s");
					chip.createSpan({ cls: "kit-cal-chip-name", text: o.contact.name.split(/\s+/)[0] });
				}
				if (items.length > 2) chips.createSpan({ cls: "kit-cal-more", text: `+${items.length - 2}` });
			}
			cell.addEventListener("click", () => {
				this.selected = date;
				this.render();
			});
		}

		this.legend(card, occasions);
		this.dayPanel(
			card,
			occasions.get(this.selected) ?? [],
			this.selected.startsWith(this.month) ? this.selected : null,
		);
	}

	private navButton(
		parent: HTMLElement,
		icon: string,
		label: string,
		focus: string,
		onClick: () => void,
	): void {
		const button = parent.createEl("button", {
			cls: "clickable-icon kit-icon-button",
			attr: { "aria-label": label, "data-focus": focus },
		});
		setIcon(button, icon);
		button.addEventListener("click", onClick);
	}

	private setMonth(month: string): void {
		this.month = month;
		// Keep the selection inside the month shown.
		if (!this.selected.startsWith(month)) this.selected = `${month}-01`;
		this.render();
	}

	/** The kinds shown this month, each with its colour. */
	private legend(card: HTMLElement, occasions: Map<string, Occasion[]>): void {
		const labels = [
			...new Set([...occasions.values()].flat().map((o) => o.label)),
		].sort((a, b) =>
			a === BIRTHDAY ? -1 : b === BIRTHDAY ? 1 : a.localeCompare(b),
		);
		if (!labels.length) {
			card.createDiv({
				cls: "kit-muted kit-cal-note",
				text: "No anniversaries this month.",
			});
			return;
		}
		const legend = card.createDiv({ cls: "kit-legend" });
		for (const label of labels) {
			const item = legend.createSpan({ cls: "kit-legend-item" });
			item.createSpan({ cls: ["kit-legend-dot", kindClass(label)] });
			item.createSpan({ text: label });
		}
	}

	private dayPanel(
		card: HTMLElement,
		items: Occasion[],
		date: string | null,
	): void {
		if (!date) return;
		const panel = card.createDiv({ cls: "kit-day" });
		panel.createDiv({ cls: "kit-day-title", text: longDate(date) });
		if (!items.length) {
			panel.createDiv({ cls: "kit-muted", text: "Nothing on this day." });
			return;
		}
		for (const o of items) this.occasionRow(panel, o, null);
	}

	private occasionRow(
		parent: HTMLElement,
		o: Occasion,
		inDays: number | null,
		snapshot: Snapshot | null = null,
	): void {
		const row = parent.createDiv({
			cls: ["kit-row", ...(inDays === 0 ? ["is-today"] : [])],
		});
		const face = this.face(row, o.contact, "m");
		face.addClass("kit-face-kind", kindClass(o.label));
		const main = row.createDiv({ cls: "kit-row-main" });
		this.nameLink(main, o.contact);
		const years = describeYears(o);
		main.createDiv({
			cls: "kit-row-meta",
			text: [o.label, inDays === null ? "" : longDate(o.date), years]
				.filter(Boolean)
				.join(" · "),
		});
		if (snapshot) this.actionButtons(row, o, snapshot);
		if (inDays !== null) {
			row.createSpan({
				cls: ["kit-pill", inDays === 0 ? "kit-pill-birthday" : inDays < 0 ? "kit-pill-past" : "kit-pill-ok"],
				text: inDays === 0 ? "Today" : relativeDays(inDays),
			});
		}
		if (snapshot) this.occasionMenu(row, o, snapshot);
	}

	// ---- Upcoming anniversaries -----------------------------------------------

	private upcoming(root: HTMLElement, snapshot: Snapshot, today: string): void {
		const days = this.plugin.settings.birthdayDays;
		const card = this.card(root, `Coming up in the next ${days} days`, "cake");
		const rows = upcomingOccasions(snapshot.contacts, today, days, PAST_DAYS);
		if (!rows.length) {
			card.createDiv({
				cls: "kit-muted",
				text: "No birthdays or anniversaries coming up.",
			});
			return;
		}
		const list = card.createDiv({ cls: "kit-list" });
		for (const o of rows) this.occasionRow(list, o, o.inDays, snapshot);
	}

	// ---- Recent interactions ------------------------------------------------

	private recent(
		root: HTMLElement,
		snapshot: Snapshot,
		today: string,
		generation: number,
	): void {
		const card = this.card(root, "Recent contacts", "history");
		const items = snapshot.interactions.slice(0, RECENT);
		if (!items.length) {
			card.createDiv({
				cls: "kit-muted",
				text: "Contacts you log appear here.",
			});
			return;
		}
		const byPath = new Map(snapshot.contacts.map((c) => [c.path, c]));
		const list = card.createDiv({ cls: "kit-list" });
		for (const item of items) {
			const row = list.createDiv({ cls: "kit-row" });
			const contact = item.contactPath
				? byPath.get(item.contactPath)
				: undefined;
			const faceWrap = row.createDiv({ cls: "kit-row-face" });
			if (contact) this.face(faceWrap, contact, "m");
			else faceWrap.createDiv({ cls: "kit-face kit-face-m kit-face-tone-0" });
			const badge = faceWrap.createSpan({
				cls: "kit-channel",
				attr: { "aria-hidden": "true" },
			});
			setIcon(
				badge,
				item.channel ? CHANNEL_INFO[item.channel].icon : "message-square",
			);
			const main = row.createDiv({ cls: "kit-row-main" });
			const name = main.createDiv({ cls: "kit-row-name" });
			this.noteLink(name, contact?.path ?? item.path, contact?.name ?? noteName(item.path));
			const meta = main.createDiv({ cls: "kit-row-meta" });
			this.noteLink(meta, item.path, `${longDate(item.date)} (${relativeDays(daysBetween(today, item.date))})`, "Open the logged note");
			const rest = meta.createSpan({ text: this.interactionRest(item) });
			void this.fillSummary(item, rest, generation);
		}
	}

	/** What follows the date link: " · Chat". */
	private interactionRest(item: Interaction): string {
		return item.channel ? ` · ${CHANNEL_INFO[item.channel].label}` : "";
	}

	private async fillSummary(
		item: Interaction,
		rest: HTMLElement,
		generation: number,
	): Promise<void> {
		const file = this.plugin.app.vault.getAbstractFileByPath(item.path);
		if (!(file instanceof TFile)) return;
		const summary = summaryOf(await this.plugin.app.vault.cachedRead(file));
		if (summary && generation === this.generation)
			rest.setText(`${this.interactionRest(item)} · ${summary}`);
	}

	// ---- Links --------------------------------------------------------------

	/** A link that opens a note (Cmd/Ctrl-click: in a new tab). */
	private noteLink(parent: HTMLElement, path: string, text: string, label?: string): void {
		const link = parent.createEl("a", {
			cls: "kit-link",
			text,
			href: "#",
			attr: label ? { title: label } : {},
		});
		link.addEventListener("click", (event) => {
			event.preventDefault();
			void this.open(path, event);
		});
	}

	private nameLink(parent: HTMLElement, contact: Contact): void {
		const name = parent.createDiv({ cls: "kit-row-name" });
		const link = name.createEl("a", {
			cls: "kit-link",
			text: contact.name,
			href: "#",
		});
		link.addEventListener("click", (event) => {
			event.preventDefault();
			void this.open(contact.path, event);
		});
	}

	private async open(path: string, event: MouseEvent): Promise<void> {
		const file = this.plugin.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) return;
		const leaf = this.plugin.app.workspace.getLeaf(
			event.metaKey || event.ctrlKey ? "tab" : !this.embedded,
		);
		await leaf.openFile(file);
	}
}

export class DashboardView extends ItemView {
	private dashboard: Dashboard | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: KeepInTouch,
	) {
		super(leaf);
	}

	getViewType(): string {
		return DASHBOARD_VIEW;
	}

	getDisplayText(): string {
		return "Keep in touch";
	}

	getIcon(): string {
		return "users";
	}

	async onOpen(): Promise<void> {
		this.dashboard = new Dashboard(
			this.plugin,
			this.contentEl,
			SECTIONS,
			false,
		);
		this.dashboard.start();
	}

	async onClose(): Promise<void> {
		this.dashboard?.stop();
	}
}

/** A `keep-in-touch` code block; `show: due, calendar` picks sections, in that order. */
export class DashboardBlock extends MarkdownRenderChild {
	private dashboard: Dashboard;

	constructor(plugin: KeepInTouch, el: HTMLElement, source: string) {
		super(el);
		const picked = pickedSections(source);
		this.dashboard = new Dashboard(
			plugin,
			el,
			picked ?? SECTIONS,
			true,
			picked === null,
		);
	}

	onload(): void {
		this.dashboard.start();
	}

	onunload(): void {
		this.dashboard.stop();
	}
}

// ---- Formatting -------------------------------------------------------------

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

/** "14 March 2026". */
export function longDate(key: string): string {
	return `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
}

/** "March 2026". */
export function monthName(month: string): string {
	return `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

export function dueText(due: Due): string {
	if (due.inDays === null) return "Due now";
	if (due.inDays < 0)
		return `${-due.inDays} ${-due.inDays === 1 ? "day" : "days"} overdue`;
	if (due.inDays === 0) return "Due today";
	return `Due ${relativeDays(due.inDays)}`;
}

function noteName(path: string): string {
	return (path.split("/").pop() ?? path).replace(/\.md$/, "");
}
