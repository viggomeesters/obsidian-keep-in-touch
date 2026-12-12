import {
	ItemView,
	MarkdownRenderChild,
	setIcon,
	TFile,
	type WorkspaceLeaf,
} from "obsidian";
import {
	CHANNEL_INFO,
	dateKey,
	daysBetween,
	describeFrequency,
	needingContact,
	relativeDays,
	summarize,
	summaryOf,
	upcomingBirthdays,
	type Contact,
	type Due,
	type Interaction,
} from "./contacts.ts";
import type KeepInTouch from "./main.ts";
import type { Snapshot } from "./main.ts";

export const DASHBOARD_VIEW = "keep-in-touch-dashboard";

export const SECTIONS = ["tiles", "due", "birthdays", "recent"] as const;
export type Section = (typeof SECTIONS)[number];

/** How many interactions the recent list shows. */
const RECENT = 10;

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

	constructor(
		private readonly plugin: KeepInTouch,
		private readonly root: HTMLElement,
		private readonly sections: readonly Section[],
		private readonly embedded: boolean,
		private readonly withHeader = !embedded,
	) {}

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
		this.shownDay = today;
		const { root } = this;
		const scroll = root.scrollTop;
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
			if (section === "birthdays") this.birthdays(root, snapshot, today);
			if (section === "recent") this.recent(root, snapshot, today, generation);
		}
		root.scrollTop = scroll;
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
			"Birthdays",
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

	// ---- Contact needed -----------------------------------------------------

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

	private due(root: HTMLElement, snapshot: Snapshot, today: string): void {
		const card = this.card(root, "Contact needed", "alarm-clock");
		const rows = needingContact(snapshot.contacts, today);
		if (!rows.length) {
			card.createDiv({
				cls: "kit-muted",
				text: snapshot.contacts.some((c) => c.frequency !== null)
					? "Everyone is up to date."
					: "Set how often you want to be in touch with someone: open their note and run Set contact frequency.",
			});
			return;
		}
		const list = card.createDiv({ cls: "kit-list" });
		for (const { contact, due } of rows) {
			const row = list.createDiv({ cls: "kit-row" });
			const main = row.createDiv({ cls: "kit-row-main" });
			this.nameLink(main, contact);
			main.createDiv({
				cls: "kit-row-meta",
				text: this.lastContactText(contact, today),
			});
			row.createSpan({
				cls: ["kit-pill", `kit-pill-${due.state}`],
				text: dueText(due),
			});
			const actions = row.createDiv({ cls: "kit-row-actions" });
			const had = actions.createEl("button", {
				cls: "kit-action",
				attr: { "aria-label": `Log a contact with ${contact.name}` },
			});
			setIcon(had.createSpan({ attr: { "aria-hidden": "true" } }), "check");
			had.createSpan({ cls: "kit-action-label", text: "Contact had" });
			had.addEventListener("click", () => this.plugin.openLog(contact));
			const later = actions.createEl("button", {
				cls: "kit-action clickable-icon",
				attr: {
					"aria-label": `Remind me about ${contact.name} in ${this.plugin.settings.snoozeDays} days`,
				},
			});
			setIcon(later, "alarm-clock-off");
			later.addEventListener(
				"click",
				() => void this.plugin.snoozeContact(contact),
			);
		}
	}

	private lastContactText(contact: Contact, today: string): string {
		const freq =
			contact.frequency !== null ? describeFrequency(contact.frequency) : "";
		const last = contact.lastContact
			? `Last contact ${relativeDays(daysBetween(today, contact.lastContact))}`
			: "No contact recorded yet";
		return freq ? `${last} · ${freq}` : last;
	}

	// ---- Birthdays ----------------------------------------------------------

	private birthdays(
		root: HTMLElement,
		snapshot: Snapshot,
		today: string,
	): void {
		const days = this.plugin.settings.birthdayDays;
		const card = this.card(root, `Birthdays in the next ${days} days`, "cake");
		const rows = upcomingBirthdays(snapshot.contacts, today, days);
		if (!rows.length) {
			card.createDiv({ cls: "kit-muted", text: "No birthdays coming up." });
			return;
		}
		const list = card.createDiv({ cls: "kit-list" });
		for (const b of rows) {
			const row = list.createDiv({
				cls: ["kit-row", ...(b.inDays === 0 ? ["is-today"] : [])],
			});
			const main = row.createDiv({ cls: "kit-row-main" });
			this.nameLink(main, b.contact);
			main.createDiv({
				cls: "kit-row-meta",
				text: `${longDate(b.date)}${b.age !== null ? ` · turns ${b.age}` : ""}`,
			});
			row.createSpan({
				cls: ["kit-pill", b.inDays === 0 ? "kit-pill-birthday" : "kit-pill-ok"],
				text: b.inDays === 0 ? "Today" : relativeDays(b.inDays),
			});
		}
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
			const icon = row.createSpan({
				cls: "kit-row-icon",
				attr: { "aria-hidden": "true" },
			});
			setIcon(
				icon,
				item.channel ? CHANNEL_INFO[item.channel].icon : "message-square",
			);
			const main = row.createDiv({ cls: "kit-row-main" });
			const contact = item.contactPath
				? byPath.get(item.contactPath)
				: undefined;
			const name = main.createDiv({ cls: "kit-row-name" });
			const link = name.createEl("a", {
				cls: "kit-link",
				text: contact?.name ?? noteName(item.path),
				href: "#",
			});
			link.addEventListener("click", (event) => {
				event.preventDefault();
				void this.open(item.path, event);
			});
			const meta = main.createDiv({
				cls: "kit-row-meta",
				text: this.interactionMeta(item, today),
			});
			void this.fillSummary(item, meta, today, generation);
		}
	}

	private interactionMeta(item: Interaction, today: string): string {
		const when = relativeDays(daysBetween(today, item.date));
		const how = item.channel ? CHANNEL_INFO[item.channel].label : "";
		return [`${longDate(item.date)} (${when})`, how]
			.filter(Boolean)
			.join(" · ");
	}

	private async fillSummary(
		item: Interaction,
		meta: HTMLElement,
		today: string,
		generation: number,
	): Promise<void> {
		const file = this.plugin.app.vault.getAbstractFileByPath(item.path);
		if (!(file instanceof TFile)) return;
		const summary = summaryOf(await this.plugin.app.vault.cachedRead(file));
		if (summary && generation === this.generation)
			meta.setText(`${this.interactionMeta(item, today)} · ${summary}`);
	}

	// ---- Links --------------------------------------------------------------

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

/** A `keep-in-touch` code block; `show: due, birthdays` picks sections, in that order. */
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
