// The rules of Keep in Touch, free of Obsidian so they can be tested on their own.
// Dates are local calendar days as YYYY-MM-DD. A missing date stays unknown:
// nothing here invents a last contact or a birthday.

export type Frontmatter = Record<string, unknown>;

export const CHANNELS = ["chat", "call", "in-person", "other"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_INFO: Record<Channel, { label: string; icon: string }> = {
	chat: { label: "Chat", icon: "message-circle" },
	call: { label: "Call", icon: "phone" },
	"in-person": { label: "In person", icon: "users" },
	other: { label: "Other", icon: "more-horizontal" },
};

export interface PropertyNames {
	lastContact: string;
	frequency: string;
	birthday: string;
	snooze: string;
	/** The date of an interaction note. */
	interactionDate: string;
	/** Other yearly dates: a list of "YYYY-MM-DD Label" or "MM-DD Label". */
	anniversaries: string;
	/** A picture in the vault: a link or a path. */
	photo: string;
	/** Anniversary actions turned off for a person: a list of "Label: action". */
	anniversarySkip: string;
}

export interface Settings {
	folder: string;
	/** Days between contacts for a contact without its own frequency; 0 means not followed. */
	defaultFrequency: number;
	/** How many days *Later* hides a contact. */
	snoozeDays: number;
	/** How many days ahead the birthdays section looks. */
	birthdayDays: number;
	properties: PropertyNames;
	/** Added to every interaction note the plugin writes. */
	extraProperties: Record<string, string>;
	/** Path of a note to fill for each contact note instead of the built-in one; empty for the built-in. */
	template: string;
	/** Show a pop-up on the day of an anniversary, once per day on this device. */
	anniversaryReminder: boolean;
	/** Path of a note to fill for each anniversary note instead of the built-in one; empty for the built-in. */
	anniversaryTemplate: string;
	/** Written once per day before the entries of that day in an anniversary note. */
	entryDay: string;
	/** One entry in an anniversary note for each action done. */
	entry: string;
}

export const DEFAULT_ENTRY_DAY = "### {{date:D MMMM YYYY}}";
export const DEFAULT_ENTRY = "- {{time}} **{{action}}** {{note}}";

export const DEFAULT_SETTINGS: Settings = {
	folder: "People",
	defaultFrequency: 0,
	snoozeDays: 7,
	birthdayDays: 30,
	properties: {
		lastContact: "last_contact",
		frequency: "contact_frequency",
		birthday: "birthday",
		snooze: "contact_snooze_until",
		interactionDate: "date",
		anniversaries: "anniversaries",
		photo: "photo",
		anniversarySkip: "anniversary_skip",
	},
	extraProperties: {},
	template: "",
	anniversaryReminder: true,
	anniversaryTemplate: "",
	entryDay: DEFAULT_ENTRY_DAY,
	entry: DEFAULT_ENTRY,
};

const KEY = /^[A-Za-z0-9_-]+$/;

/** The longest frequency and snooze, in days. */
export const MAX_DAYS = 3660;

/** Properties every contact note has; the date property may not reuse them. */
const INTERACTION_KEYS = ["contact", "channel"];

/**
 * Why `value` cannot be the property name for `key`, or null when it can:
 * a valid key, not used for another of the plugin's properties.
 */
export function propertyNameError(key: keyof PropertyNames, value: string, current: PropertyNames): string | null {
	if (!KEY.test(value)) return "Use letters, digits, - and _ only.";
	if (key === "interactionDate" && INTERACTION_KEYS.includes(value)) return `"${value}" is already used on contact notes.`;
	const clash = (Object.keys(current) as (keyof PropertyNames)[]).find((other) => other !== key && other !== "interactionDate" && key !== "interactionDate" && current[other] === value);
	return clash ? `"${value}" is already used for another property.` : null;
}

function count(value: unknown, fallback: number, max: number): number {
	const n =
		typeof value === "number"
			? value
			: typeof value === "string"
				? Number(value)
				: NaN;
	return Number.isInteger(n) && n >= 0 && n <= max ? n : fallback;
}

/** A folder path without leading or trailing slashes. */
export function cleanFolder(value: string): string {
	return value
		.trim()
		.replace(/\\/g, "/")
		.replace(/^\/+|\/+$/g, "")
		.replace(/\/{2,}/g, "/");
}

/** Saved data, possibly from an older version or edited by hand, as complete settings. */
export function normalizeSettings(data: unknown): Settings {
	const raw =
		data && typeof data === "object" ? (data as Record<string, unknown>) : {};
	const props =
		raw.properties && typeof raw.properties === "object"
			? (raw.properties as Record<string, unknown>)
			: {};
	const properties = { ...DEFAULT_SETTINGS.properties };
	for (const key of Object.keys(properties) as (keyof PropertyNames)[]) {
		const value = props[key];
		if (typeof value === "string" && propertyNameError(key, value.trim(), properties) === null) properties[key] = value.trim();
	}
	const extra: Record<string, string> = {};
	if (raw.extraProperties && typeof raw.extraProperties === "object") {
		for (const [k, v] of Object.entries(
			raw.extraProperties as Record<string, unknown>,
		)) {
			if (KEY.test(k) && typeof v === "string") extra[k] = v;
		}
	}
	return {
		folder:
			typeof raw.folder === "string" && cleanFolder(raw.folder)
				? cleanFolder(raw.folder)
				: DEFAULT_SETTINGS.folder,
		defaultFrequency: count(
			raw.defaultFrequency,
			DEFAULT_SETTINGS.defaultFrequency,
			MAX_DAYS,
		),
		snoozeDays:
			count(raw.snoozeDays, DEFAULT_SETTINGS.snoozeDays, 366) ||
			DEFAULT_SETTINGS.snoozeDays,
		birthdayDays:
			count(raw.birthdayDays, DEFAULT_SETTINGS.birthdayDays, 366) ||
			DEFAULT_SETTINGS.birthdayDays,
		properties,
		extraProperties: extra,
		template: typeof raw.template === "string" ? cleanFolder(raw.template) : "",
		anniversaryReminder: raw.anniversaryReminder !== false,
		anniversaryTemplate: typeof raw.anniversaryTemplate === "string" ? cleanFolder(raw.anniversaryTemplate) : "",
		entryDay: typeof raw.entryDay === "string" ? raw.entryDay : DEFAULT_ENTRY_DAY,
		entry: typeof raw.entry === "string" && raw.entry.trim() ? raw.entry : DEFAULT_ENTRY,
	};
}

/** `key: value` lines as properties; lines without a valid key are skipped. */
export function parseProperties(text: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const line of text.split("\n")) {
		const at = line.indexOf(":");
		if (at < 1) continue;
		const key = line.slice(0, at).trim();
		const value = line.slice(at + 1).trim();
		if (KEY.test(key) && value) out[key] = value;
	}
	return out;
}

// ---- Dates --------------------------------------------------------------

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** YYYY-MM-DD of a local date. */
export function dateKey(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function isDateKey(value: string): boolean {
	const m = DATE.exec(value);
	if (!m) return false;
	const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
	return (
		d.getUTCFullYear() === Number(m[1]) &&
		d.getUTCMonth() === Number(m[2]) - 1 &&
		d.getUTCDate() === Number(m[3])
	);
}

function utc(key: string): number {
	return Date.UTC(
		Number(key.slice(0, 4)),
		Number(key.slice(5, 7)) - 1,
		Number(key.slice(8, 10)),
	);
}

export function addDays(key: string, days: number): string {
	return new Date(utc(key) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (positive when `b` is later). */
export function daysBetween(a: string, b: string): number {
	return Math.round((utc(b) - utc(a)) / 86_400_000);
}

/**
 * A date property as YYYY-MM-DD: a string (a datetime keeps its date part) or
 * a Date. Anything else, or an impossible date, is unknown.
 */
export function readDate(value: unknown): string | null {
	if (value instanceof Date && !Number.isNaN(value.getTime()))
		return value.toISOString().slice(0, 10);
	if (typeof value !== "string") return null;
	const key = value.trim().slice(0, 10);
	return isDateKey(key) ? key : null;
}

// ---- Frequency ----------------------------------------------------------

const UNIT_DAYS: Record<string, number> = { d: 1, w: 7, m: 30, y: 365 };

/**
 * Days between contacts: a number of days, or text such as "14", "2w",
 * "3 months" or "1 year". Zero, negative or unreadable values mean none.
 */
export function parseFrequency(value: unknown): number | null {
	if (typeof value === "number")
		return Number.isFinite(value) && value >= 1 ? Math.round(value) : null;
	if (typeof value !== "string") return null;
	const m = /^\s*(\d+(?:\.\d+)?)\s*([a-z]*)\s*$/i.exec(value);
	if (!m) return null;
	const unit = m[2].toLowerCase();
	const letter =
		unit === "" ? "d" : unit === "mo" || unit.startsWith("mon") ? "m" : unit[0];
	if (unit && !/^(d|days?|w|weeks?|m|mo|months?|y|years?)$/.test(unit))
		return null;
	const days = Math.round(Number(m[1]) * UNIT_DAYS[letter]);
	return days >= 1 && days <= MAX_DAYS ? days : null;
}

/**
 * The property to write a new display name to: `title` when that is where the
 * name comes from, else `name`. Null when `name` holds something other than
 * text (a list or map), so it is never overwritten.
 */
export function nameProperty(fm: Frontmatter): "name" | "title" | null {
	if (text(fm.name) === null && text(fm.title) !== null) return "title";
	const name: unknown = fm.name;
	return name === undefined || name === null || typeof name === "string" ? "name" : null;
}

/** A short number of days for a label: "today", "9d", "6w", "3mo", "2y". */
export function shortDays(days: number): string {
	const n = Math.abs(days);
	if (n === 0) return "today";
	if (n < 28) return `${n}d`;
	if (n < 60) return `${Math.round(n / 7)}w`;
	if (n < 365) return `${Math.round(n / 30)}mo`;
	return `${Math.round(n / 365)}y`;
}

/** A frequency as a short label: "1w", "2w", "1mo", "3mo", "1y", "45d". */
export function shortFrequency(days: number): string {
	if (days % 365 === 0) return `${days / 365}y`;
	if (days % 30 === 0) return `${days / 30}mo`;
	if (days % 7 === 0) return `${days / 7}w`;
	return `${days}d`;
}

/** "every 2 weeks", "every month", "every 45 days". */
export function describeFrequency(days: number): string {
	if (days % 365 === 0)
		return days === 365 ? "every year" : `every ${days / 365} years`;
	if (days % 30 === 0)
		return days === 30 ? "every month" : `every ${days / 30} months`;
	if (days % 7 === 0)
		return days === 7 ? "every week" : `every ${days / 7} weeks`;
	return days === 1 ? "every day" : `every ${days} days`;
}

/** The choices in the frequency picker, in days. */
export const FREQUENCY_CHOICES: { label: string; days: number }[] = [
	{ label: "Every week", days: 7 },
	{ label: "Every 2 weeks", days: 14 },
	{ label: "Every month", days: 30 },
	{ label: "Every 3 months", days: 90 },
	{ label: "Every 6 months", days: 180 },
	{ label: "Every year", days: 365 },
];

// ---- Birthdays ----------------------------------------------------------

export interface Birthday {
	month: number;
	day: number;
	year: number | null;
}

/** YYYY-MM-DD, MM-DD or --MM-DD (vCard without a year). */
export function parseBirthday(value: unknown): Birthday | null {
	if (value instanceof Date && !Number.isNaN(value.getTime())) {
		return {
			year: value.getUTCFullYear(),
			month: value.getUTCMonth() + 1,
			day: value.getUTCDate(),
		};
	}
	if (typeof value !== "string") return null;
	const text = value.trim();
	const full = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
	if (full) {
		return isDateKey(`${full[1]}-${full[2]}-${full[3]}`)
			? { year: Number(full[1]), month: Number(full[2]), day: Number(full[3]) }
			: null;
	}
	const short = /^(?:--)?(\d{2})-(\d{2})$/.exec(text);
	if (!short) return null;
	const month = Number(short[1]);
	const day = Number(short[2]);
	// 2024 is a leap year, so 02-29 is allowed.
	return isDateKey(`2024-${short[1]}-${short[2]}`)
		? { year: null, month, day }
		: null;
}

/** The birthday in `year`; 29 February falls on 28 February in other years. */
function inYear(b: Birthday, year: number): string {
	const key = `${year}-${String(b.month).padStart(2, "0")}-${String(b.day).padStart(2, "0")}`;
	return isDateKey(key) ? key : `${year}-02-28`;
}

/** The next birthday on or after `today`, and the age then when the year is known. */
export function nextBirthday(
	b: Birthday,
	today: string,
): { date: string; age: number | null; inDays: number } {
	const year = Number(today.slice(0, 4));
	let date = inYear(b, year);
	if (date < today) date = inYear(b, year + 1);
	const age = b.year === null ? null : Number(date.slice(0, 4)) - b.year;
	return {
		date,
		age: age !== null && age >= 0 ? age : null,
		inDays: daysBetween(today, date),
	};
}

// ---- Contacts -----------------------------------------------------------

export interface Contact {
	/** Path of the contact note. */
	path: string;
	/** The note's file name without .md; used to find a contact from a link. */
	slug: string;
	name: string;
	aliases: string[];
	/** The latest of the property and the interaction notes, or null when unknown. */
	lastContact: string | null;
	/** Days between contacts, own or default; null when not followed. */
	frequency: number | null;
	/** True when the frequency comes from the contact itself. */
	ownFrequency: boolean;
	birthday: Birthday | null;
	snoozedUntil: string | null;
	/** The birthday first, then other yearly dates. */
	anniversaries: Anniversary[];
	/** The photo property as written: a link or path, resolved by the plugin. */
	photo: string | null;
	/** Anniversary actions turned off, as written: "Birthday: gift". */
	skip: string[];
}

function text(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

function list(value: unknown): string[] {
	if (typeof value === "string") return value.trim() ? [value.trim()] : [];
	return Array.isArray(value)
		? value
				.filter((v): v is string => typeof v === "string" && v.trim() !== "")
				.map((v) => v.trim())
		: [];
}

/** A contact from its note's properties and the date of its latest interaction note, if any. */
export function toContact(
	path: string,
	fm: Frontmatter,
	settings: Settings,
	latestInteraction: string | null,
): Contact {
	const p = settings.properties;
	const slug = (path.split("/").pop() ?? path).replace(/\.md$/, "");
	const own = parseFrequency(fm[p.frequency]);
	const parsedBirthday = parseBirthday(fm[p.birthday]);
	const birthday = parsedBirthday ? withoutPlaceholderYear(parsedBirthday) : null;
	const property = readDate(fm[p.lastContact]);
	const last =
		[property, latestInteraction]
			.filter((d): d is string => d !== null)
			.sort()
			.pop() ?? null;
	return {
		path,
		slug,
		name: text(fm.name) ?? text(fm.title) ?? slug,
		aliases: list(fm.aliases),
		lastContact: last,
		frequency: own ?? (settings.defaultFrequency || null),
		ownFrequency: own !== null,
		birthday,
		snoozedUntil: readDate(fm[p.snooze]),
		anniversaries: [
			...(birthday ? [{ ...birthday, label: BIRTHDAY }] : []),
			...parseAnniversaries(fm[p.anniversaries]).filter((a) => !(birthday && a.label === BIRTHDAY)),
		],
		photo: photoOf(fm[p.photo]),
		skip: list(fm[p.anniversarySkip]),
	};
}

/**
 * Whether `path` is a contact note in `folder`: a note directly in the folder
 * (`People/Ann.md`) or a folder note one level down (`People/ann/ann.md`).
 * The folder's own folder note and dated notes (interactions) are not contacts.
 */
export function isContactPath(path: string, folder: string): boolean {
	const root = cleanFolder(folder);
	if (!path.endsWith(".md")) return false;
	const prefix = root ? `${root}/` : "";
	if (!path.startsWith(prefix)) return false;
	const parts = path.slice(prefix.length).split("/");
	const name = parts[parts.length - 1].replace(/\.md$/, "");
	if (/^\d{8}/.test(name)) return false;
	if (parts.length === 1) return name.toLowerCase() !== (root.split("/").pop() ?? "").toLowerCase();
	return parts.length === 2 && parts[0].toLowerCase() === name.toLowerCase();
}

export type DueState =
	| "overdue"
	| "due"
	| "upcoming"
	| "ok"
	| "snoozed"
	| "unfollowed";

export interface Due {
	state: DueState;
	/** The date contact is due, or null without a last contact or frequency. */
	date: string | null;
	/** Days until due: negative when overdue. Null when there is no due date. */
	inDays: number | null;
}

/** How many days ahead "this week" looks. */
export const WEEK = 7;

/**
 * When a followed contact is due. Without a known last contact it is due now.
 * A snooze until a later day hides it until then.
 */
export function dueOf(contact: Contact, today: string): Due {
	if (contact.frequency === null)
		return { state: "unfollowed", date: null, inDays: null };
	const date = contact.lastContact
		? addDays(contact.lastContact, contact.frequency)
		: null;
	const inDays = date ? daysBetween(today, date) : null;
	if (contact.snoozedUntil && contact.snoozedUntil > today)
		return { state: "snoozed", date, inDays };
	if (inDays === null) return { state: "due", date: null, inDays: null };
	if (inDays < 0) return { state: "overdue", date, inDays };
	if (inDays === 0) return { state: "due", date, inDays };
	if (inDays <= WEEK) return { state: "upcoming", date, inDays };
	return { state: "ok", date, inDays };
}

/** Contacts that need contact now or within a week, most urgent first; never-contacted first among equals. */
export function needingContact(
	contacts: Contact[],
	today: string,
): { contact: Contact; due: Due }[] {
	return contacts
		.map((contact) => ({ contact, due: dueOf(contact, today) }))
		.filter(
			({ due }) =>
				due.state === "overdue" ||
				due.state === "due" ||
				due.state === "upcoming",
		)
		.sort(
			(a, b) =>
				(a.due.inDays ?? -Infinity) - (b.due.inDays ?? -Infinity) ||
				a.contact.name.localeCompare(b.contact.name),
		);
}

/** Birthdays from today up to `days` ahead, soonest first. */
export function upcomingBirthdays(
	contacts: Contact[],
	today: string,
	days: number,
): { contact: Contact; date: string; age: number | null; inDays: number }[] {
	return contacts
		.filter((c) => c.birthday)
		.map((contact) => ({
			contact,
			...nextBirthday(contact.birthday as Birthday, today),
		}))
		.filter((b) => b.inDays <= days)
		.sort(
			(a, b) =>
				a.inDays - b.inDays || a.contact.name.localeCompare(b.contact.name),
		);
}

export interface Summary {
	overdue: number;
	thisWeek: number;
	birthdays: number;
	followed: number;
}

export function summarize(
	contacts: Contact[],
	today: string,
	birthdayDays: number,
): Summary {
	const dues = contacts.map((c) => dueOf(c, today));
	return {
		overdue: dues.filter((d) => d.state === "overdue" || d.state === "due")
			.length,
		thisWeek: dues.filter((d) => d.state === "upcoming").length,
		birthdays: upcomingOccasions(contacts, today, birthdayDays).length,
		followed: contacts.filter((c) => c.frequency !== null).length,
	};
}

/** "today", "yesterday", "3 days ago", "in 5 days". */
export function relativeDays(days: number): string {
	if (days === 0) return "today";
	if (days === -1) return "yesterday";
	if (days === 1) return "tomorrow";
	return days < 0 ? `${-days} days ago` : `in ${days} days`;
}

// ---- Interactions -------------------------------------------------------

export interface Interaction {
	path: string;
	date: string;
	/** Path of the contact note, when the interaction could be matched. */
	contactPath: string | null;
	channel: Channel | null;
	/** The first line of the note's text, if any. */
	summary: string;
}

/** A name in kebab-case for paths: lower case, letters and digits, accents removed. */
export function slugify(value: string): string {
	const slug = value
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return slug || "contact";
}

/**
 * Where a contact's interactions live: the contact's own folder for a folder
 * note (`People/ann/ann.md` → `People/ann`), else a folder named after the
 * contact next to its note (`People/Ann.md` → `People/ann`).
 */
export function interactionFolder(contactPath: string): string {
	const parts = contactPath.split("/");
	const name = parts[parts.length - 1].replace(/\.md$/, "");
	if (parts.length >= 2 && parts[parts.length - 2].toLowerCase() === name.toLowerCase())
		return parts.slice(0, -1).join("/");
	return [...parts.slice(0, -1), slugify(name)].join("/");
}

/** The package name of an interaction: `20261212-contact-ann`, with `-2`, `-3` … when taken. */
export function interactionName(
	date: string,
	contactSlug: string,
	taken: (name: string) => boolean,
): string {
	const base = `${date.replace(/-/g, "")}-contact-${slugify(contactSlug)}`;
	if (!taken(base)) return base;
	for (let n = 2; ; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`;
}

/** YAML for a scalar: quoted when plain text could be read as something else. */
export function yamlValue(value: string): string {
	return /^[\w ./-]+$/.test(value) &&
		!/^(true|false|null|yes|no|on|off|~)$/i.test(value) &&
		!/^[\d.-]+$/.test(value)
		? value
		: JSON.stringify(value);
}

/** The Markdown of an interaction note. `link` is the link to the contact as the vault writes links. */
export function interactionNote(input: {
	date: string;
	time?: string;
	channel: Channel;
	link: string;
	name: string;
	note: string;
	settings: Settings;
}): string {
	const { settings } = input;
	const lines: string[] = [];
	const own = new Set([
		settings.properties.interactionDate,
		"contact",
		"channel",
	]);
	if (input.time) own.add("time");
	for (const [key, value] of Object.entries(settings.extraProperties)) {
		if (!own.has(key)) lines.push(`${key}: ${yamlValue(value)}`);
	}
	lines.push(`${settings.properties.interactionDate}: ${input.date}`);
	// Quoted, so YAML never reads 14:05 as a number.
	if (input.time) lines.push(`time: "${input.time}"`);
	lines.push(`contact: ${JSON.stringify(input.link)}`);
	lines.push(`channel: ${input.channel}`);
	const body = input.note.trim();
	return `---\n${lines.join("\n")}\n---\n\n# ${CHANNEL_INFO[input.channel].label} with ${input.name}\n${body ? `\n${body}\n` : ""}`;
}

/** The first line of text after the title, for the recent list. */
export function summaryOf(content: string): string {
	const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
	const lines = body.split(/\r?\n/);
	const clip = (t: string) => (t.length > 120 ? `${t.slice(0, 119)}…` : t);
	// A note written as Activity bubbles: the first line of the first message.
	const bubble = lines.findIndex((line) => /^>\s*\[!activity-message\b/i.test(line));
	if (bubble >= 0) {
		for (const line of lines.slice(bubble + 1)) {
			if (!line.startsWith(">")) break;
			const t = line.replace(/^>\s?/, "").trim();
			// Skip embeds, hidden lines and the footer (*09:30 · author · source*).
			if (t && !t.startsWith("![[") && !t.startsWith("%%") && !/^\*(?:\d{1,2}:\d{2}|—)\s.*\*$/.test(t)) return clip(t);
		}
	}
	for (const line of lines) {
		const t = line.trim();
		if (
			t &&
			!t.startsWith("#") &&
			!t.startsWith(">") &&
			!t.startsWith("```") &&
			!t.startsWith("![[")
		) {
			return t.length > 120 ? `${t.slice(0, 119)}…` : t;
		}
	}
	return "";
}

export function readChannel(value: unknown): Channel | null {
	return typeof value === "string"
		? (CHANNELS.find((c) => c === value.trim().toLowerCase()) ?? null)
		: null;
}

// ---- Frontmatter changes ------------------------------------------------

/** Records a contact on `date`; an earlier date never replaces a later last contact. A snooze is no longer needed. */
export function recordContact(fm: Frontmatter, date: string, settings: Settings): void {
	const p = settings.properties;
	const current = readDate(fm[p.lastContact]);
	if (!current || date > current) fm[p.lastContact] = date;
	delete fm[p.snooze];
}

export function setFrequency(
	fm: Frontmatter,
	days: number | null,
	settings: Settings,
): void {
	if (days === null) delete fm[settings.properties.frequency];
	else fm[settings.properties.frequency] = days;
}

export function snooze(
	fm: Frontmatter,
	today: string,
	settings: Settings,
): string {
	const until = addDays(today, settings.snoozeDays);
	fm[settings.properties.snooze] = until;
	return until;
}

// ---- Contact lookup and URI ---------------------------------------------

/** A contact by slug, path, name or alias, ignoring case; null when none or more than one name matches. */
export function findContact(
	contacts: Contact[],
	query: string,
): Contact | null {
	const q = query.trim().replace(/\.md$/, "").toLowerCase();
	if (!q) return null;
	const exact = contacts.find(
		(c) => c.path.toLowerCase() === `${q}.md` || c.slug.toLowerCase() === q,
	);
	if (exact) return exact;
	const byName = contacts.filter(
		(c) =>
			c.name.toLowerCase() === q ||
			c.aliases.some((a) => a.toLowerCase() === q) ||
			slugify(c.name) === slugify(q),
	);
	return byName.length === 1 ? byName[0] : null;
}

export type UriAction =
	| { kind: "dashboard" }
	| { kind: "open"; contact: string }
	| {
			kind: "log";
			contact: string;
			channel: Channel;
			date: string;
			note: string;
	  }
	| { kind: "error"; message: string };

/**
 * `obsidian://keep-in-touch` opens the dashboard; `?contact=ann` opens the log
 * window for Ann; adding `channel=call` (and optionally `note`, `date`) logs at once.
 */
export function parseUri(
	params: Record<string, string | undefined>,
	today: string,
): UriAction {
	const contact = params.contact?.trim();
	if (!contact) return { kind: "dashboard" };
	if (!params.channel) return { kind: "open", contact };
	const channel = readChannel(params.channel);
	if (!channel)
		return {
			kind: "error",
			message: `unknown channel "${params.channel}". Use ${CHANNELS.join(", ")}.`,
		};
	const date = params.date?.trim() || today;
	if (!isDateKey(date))
		return { kind: "error", message: `"${date}" is not a date (YYYY-MM-DD).` };
	if (date > today)
		return { kind: "error", message: "the date is in the future." };
	return { kind: "log", contact, channel, date, note: params.note ?? "" };
}

// ---- Anniversaries --------------------------------------------------------

export const BIRTHDAY = "Birthday";

/** A yearly date: a birthday or another day such as a wedding. */
export interface Anniversary extends Birthday {
	label: string;
}

/** Year placeholders some address books write for "year unknown". */
const NO_YEAR = new Set([1604, 1900]);

/** A known label in its usual spelling, so "birthday" and "Birthday" are one kind. */
function cleanLabel(label: string | null): string {
	const l = (label ?? "").trim();
	if (!l) return "Anniversary";
	return l.toLowerCase() === BIRTHDAY.toLowerCase() ? BIRTHDAY : l;
}

function withoutPlaceholderYear<T extends Birthday>(b: T): T {
	return b.year !== null && NO_YEAR.has(b.year) ? { ...b, year: null } : b;
}

function oneAnniversary(value: unknown): Anniversary | null {
	if (value instanceof Date) {
		const date = parseBirthday(value);
		return date ? withoutPlaceholderYear({ ...date, label: "Anniversary" }) : null;
	}
	if (value && typeof value === "object" && !Array.isArray(value)) {
		const o = value as Record<string, unknown>;
		const date = parseBirthday(o.date);
		return date ? withoutPlaceholderYear({ ...date, label: cleanLabel(text(o.label) ?? text(o.name) ?? text(o.title)) }) : null;
	}
	if (typeof value !== "string") return null;
	// A date, an optional time, then the label after a space or separator.
	const m = /^\s*(\d{4}-\d{2}-\d{2}|\d{2}-\d{2}|--\d{2}-\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2})?)?(?:\s*[:—–]\s*|\s+-\s+|\s+|$)(.*)$/.exec(value);
	if (!m) return null;
	const date = parseBirthday(m[1]);
	return date ? withoutPlaceholderYear({ ...date, label: cleanLabel(m[2]) }) : null;
}

/** "2015-06-20 Wedding", "06-20 Wedding", or {date, label}; one or a list. Unreadable entries are skipped. */
export function parseAnniversaries(value: unknown): Anniversary[] {
	const items = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
	return items.map(oneAnniversary).filter((a): a is Anniversary => a !== null);
}

/** A photo property as a link target or path: [[a.jpg]], ![[a.jpg|80]] or a.jpg. Web addresses are ignored: no network. */
export function photoOf(value: unknown): string | null {
	const raw: unknown = Array.isArray(value) ? (value as unknown[])[0] : value;
	if (typeof raw !== "string") return null;
	const t = raw.trim();
	const link = /^!?\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]$/.exec(t);
	const target = (link ? link[1] : t).trim();
	if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) return null;
	return target;
}

export interface Occasion {
	contact: Contact;
	label: string;
	/** The day it falls on, YYYY-MM-DD. */
	date: string;
	/** Age or number of years, when the first year is known. */
	years: number | null;
}

/** Every anniversary in a month (YYYY-MM), by day, in name order per day. */
export function occasionsInMonth(contacts: Contact[], month: string): Map<string, Occasion[]> {
	const year = Number(month.slice(0, 4));
	const m = Number(month.slice(5, 7));
	const out = new Map<string, Occasion[]>();
	for (const contact of contacts) {
		for (const a of contact.anniversaries) {
			if (a.year !== null && year < a.year) continue;
			const date = inYear(a, year);
			if (Number(date.slice(5, 7)) !== m) continue;
			const years = a.year === null || a.year > year ? null : year - a.year;
			const list = out.get(date) ?? [];
			list.push({ contact, label: a.label, date, years });
			out.set(date, list);
		}
	}
	for (const list of out.values()) list.sort((x, y) => x.contact.name.localeCompare(y.contact.name) || x.label.localeCompare(y.label));
	return out;
}

/** Anniversaries from `past` days ago up to `days` ahead, soonest first (past ones have negative inDays). */
export function upcomingOccasions(contacts: Contact[], today: string, days: number, past = 0): (Occasion & { inDays: number })[] {
	const out: (Occasion & { inDays: number })[] = [];
	const from = addDays(today, -past);
	for (const contact of contacts) {
		for (const a of contact.anniversaries) {
			const next = nextBirthday(a, from);
			if (a.year !== null && Number(next.date.slice(0, 4)) < a.year) continue;
			const inDays = next.inDays - past;
			if (inDays <= days) out.push({ contact, label: a.label, date: next.date, years: next.age, inDays });
		}
	}
	return out.sort((a, b) => a.inDays - b.inDays || a.contact.name.localeCompare(b.contact.name));
}

/** "Turns 36", "10 years", or "" when the first year is unknown. */
export function describeYears(o: { label: string; years: number | null }): string {
	if (o.years === null || o.years < 1) return "";
	return o.label === BIRTHDAY ? `turns ${o.years}` : `${o.years} ${o.years === 1 ? "year" : "years"}`;
}

/** Days in a month, YYYY-MM-DD. */
export function monthDays(month: string): string[] {
	const days: string[] = [];
	for (let d = `${month}-01`; d.startsWith(month); d = addDays(d, 1)) days.push(d);
	return days;
}

/** The month before or after: shiftMonth("2026-12", 1) is "2027-01". */
export function shiftMonth(month: string, by: number): string {
	const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;
	return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((((index % 12) + 12) % 12) + 1).padStart(2, "0")}`;
}

/** 0 for Monday … 6 for Sunday. */
export function weekdayOf(key: string): number {
	return (new Date(utc(key)).getUTCDay() + 6) % 7;
}

// ---- Faces ------------------------------------------------------------------

/** One or two letters for an avatar: "Ann de Vries" → "AV". */
export function initials(name: string): string {
	const words = name.trim().split(/\s+/).filter((w) => /\p{L}|\d/u.test(w));
	if (!words.length) return "?";
	const first = [...words[0]][0] ?? "?";
	const lastWord = words.length > 1 ? words[words.length - 1] : "";
	const last = lastWord ? ([...lastWord][0] ?? "") : "";
	return (first + last).toUpperCase();
}

/** A stable colour index for a name or label, 0 … size-1. */
export function colourIndex(value: string, size: number): number {
	let h = 0;
	for (const ch of value.toLowerCase()) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
	return h % size;
}

/**
 * How far along the way to the next contact someone is: 0 just after a
 * contact, 1 on the due day; above 1 when overdue. Null when not followed;
 * Infinity without a known last contact.
 */
export function progressOf(contact: Contact, today: string): number | null {
	if (contact.frequency === null) return null;
	if (!contact.lastContact) return Infinity;
	return Math.max(0, daysBetween(contact.lastContact, today)) / contact.frequency;
}

// ---- Templates ----------------------------------------------------------------

export const TEMPLATE_KEYS = ["date", "time", "title", "name", "contact", "contactPath", "channel", "channelLabel", "note", "noteQuote", "folder", "folderUrl"] as const;
export type TemplateValues = Record<(typeof TEMPLATE_KEYS)[number], string>;

/** A day formatted for `{{date:FORMAT}}` or `{{date:FORMAT|locale}}`. */
export type DateFormatter = (date: string, format: string, locale: string | null) => string;

/** The text as quote lines (`> `), for a callout; empty lines stay `>`. */
export function quoteLines(text: string): string {
	return text
		.split(/\r?\n/)
		.map((line) => (line.trim() ? `> ${line}` : ">"))
		.join("\n");
}

/** The text with every {{key}} replaced; unknown keys stay as they are. */
export function fillTemplate(template: string, values: TemplateValues | Record<string, string>, formatDate?: DateFormatter): string {
	const known = (key: string): key is string => Object.prototype.hasOwnProperty.call(values, key);
	const fill = (text: string, inYaml: boolean) =>
		text
			.split("\n")
			.map((line) =>
				line.replace(
					/\{\{\s*([A-Za-z]+)\s*(?::([^|}]+?)\s*(?:\|\s*([A-Za-z-]+)\s*)?)?\}\}/g,
					(match: string, key: string, format: string | undefined, locale: string | undefined, at: number) => {
						let value: string;
						if (format !== undefined) {
							if (key !== "date" || !formatDate || !known("date")) return match;
							value = formatDate((values as Record<string, string>).date, format, locale ?? null);
						} else {
							if (!known(key)) return match;
							value = (values as Record<string, string>)[key];
						}
						return inYaml ? yamlInLine(value, line.slice(0, at)) : value;
					},
				),
			)
			.join("\n");
	// In the properties a value is written so it stays one valid YAML value.
	const fm = /^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/.exec(template);
	if (!fm) return fill(template, false);
	return fm[1] + fill(fm[2], true) + fm[3] + fill(template.slice(fm[0].length), false);
}

/** A value for a placeholder in a YAML line: escaped inside quotes, else plain when safe, else double-quoted. */
function yamlInLine(value: string, before: string): string {
	let doubles = 0;
	let singles = 0;
	for (let i = 0; i < before.length; i++) {
		if (before[i] === '"' && before[i - 1] !== "\\") doubles++;
		if (before[i] === "'") singles++;
	}
	if (doubles % 2 === 1) return JSON.stringify(value).slice(1, -1);
	if (singles % 2 === 1) return value.replace(/'/g, "''").replace(/\n/g, " ");
	return /^[\w./-]+(?: [\w./-]+)*$/.test(value) && !/^(true|false|null|yes|no|on|off|~)$/i.test(value) ? value : JSON.stringify(value);
}

/**
 * Fills in what the dashboard needs on a contact note made from a template:
 * the date, the contact link and the channel, each only when missing, and the
 * extra properties from the settings.
 */
export function completeInteraction(fm: Frontmatter, input: { date: string; link: string; channel: Channel; settings: Settings }): void {
	const { settings } = input;
	for (const [key, value] of Object.entries(settings.extraProperties)) if (!(key in fm)) fm[key] = value;
	const hasDate = readDate(fm[settings.properties.interactionDate]) ?? readDate(fm.event_date) ?? readDate(fm.date);
	if (!hasDate) fm[settings.properties.interactionDate] = input.date;
	// The link must be a quoted wikilink, or Obsidian does not see it.
	if (typeof fm.contact !== "string" || !fm.contact.includes("[[")) fm.contact = input.link;
	if (!readChannel(fm.channel)) fm.channel = input.channel;
}

/** A time of day as HH:MM (00:00–23:59). */
export function isClockTime(value: string): boolean {
	return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** HH:MM of a local time. */
export function clockTime(now: Date): string {
	return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** A file:// address for an absolute path, with each part encoded (also on Windows). */
export function fileUrl(base: string, folder: string): string {
	const path = `${base}/${folder}`.replace(/\\/g, "/");
	const parts = path.split("/").map((part, i) => (i === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)));
	const joined = parts.join("/");
	return `file://${joined.startsWith("/") ? "" : "/"}${joined}`;
}

// ---- Minimal frontmatter edits ------------------------------------------------

/** A property value as one YAML scalar, in the quote style of the value it replaces. */
function scalar(value: string | number | string[], previous: string | null): string {
	if (typeof value === "number") return String(value);
	// A list as one flow sequence on the property's line.
	if (Array.isArray(value)) return `[${value.map((v) => JSON.stringify(v)).join(", ")}]`;
	const quote = previous?.trim()[0];
	if (quote === "'") return `'${value.replace(/'/g, "''")}'`;
	if (quote === '"') return JSON.stringify(value);
	// Plain only when YAML cannot read it as anything else.
	const plain = /^\d{4}-\d{2}-\d{2}$/.test(value) || (/^[A-Za-z_][\w./-]*$/.test(value) && !/^(true|false|null|yes|no|on|off)$/i.test(value));
	return plain ? value : JSON.stringify(value);
}

const OPEN = /^---[ \t]*$/;
const CLOSE = /^(?:---|\.\.\.)[ \t]*$/;

/**
 * The note with only the named top-level properties changed: a value replaces
 * that property's line (and any indented lines under it), null removes it, a
 * missing property is added before the closing ---. Every other byte stays.
 */
export type PropertyValue = string | number | string[] | null;

export function setProperties(content: string, changes: Record<string, PropertyValue>): string {
	const bom = content.startsWith("\uFEFF") ? "\uFEFF" : "";
	const text = content.slice(bom.length);
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.split(eol);
	const end = OPEN.test(lines[0]) ? lines.findIndex((l, i) => i > 0 && CLOSE.test(l)) : -1;
	if (end === -1) {
		const added = Object.entries(changes).filter((e): e is [string, string | number | string[]] => e[1] !== null);
		if (!added.length) return content;
		return bom + ["---", ...added.map(([k, v]) => `${k}: ${scalar(v, null)}`), "---", ""].join(eol) + text;
	}
	const head = lines.slice(1, end);
	const continues = (i: number) => i < head.length && (/^[ \t]+\S/.test(head[i]) || head[i].startsWith("- "));
	for (const [key, value] of Object.entries(changes)) {
		const match = new RegExp(`^(["']?)${key}\\1[ \\t]*:`);
		const at = head.findIndex((l) => match.test(l));
		if (at === -1) {
			if (value !== null) head.push(`${key}: ${scalar(value, null)}`);
			continue;
		}
		// The property's own block: its line and the indented or list lines under it,
		// with blank lines only when more of the block follows them.
		let stop = at + 1;
		for (;;) {
			if (continues(stop)) stop++;
			else {
				let next = stop;
				while (next < head.length && head[next].trim() === "") next++;
				if (next > stop && continues(next)) stop = next;
				else break;
			}
		}
		const line = head[at];
		const previous = line.slice(line.indexOf(":") + 1);
		// A trailing comment stays, unless the old value was quoted (a # may sit inside the quotes).
		const comment = /^\s*["']/.test(previous) ? "" : (/\s#.*$/.exec(previous)?.[0] ?? "");
		if (value === null) head.splice(at, stop - at);
		else head.splice(at, stop - at, `${line.slice(0, line.indexOf(":") + 1)} ${scalar(value, previous)}${comment}`);
	}
	return bom + [lines[0], ...head, ...lines.slice(end)].join(eol);
}

/** The plugin's own properties whose value differs between two readings of a note's properties. */
export function ownChanges(
	before: Frontmatter,
	after: Frontmatter,
	settings: Settings,
	extra: string[] = [],
): Record<string, PropertyValue> {
	const p = settings.properties;
	const out: Record<string, PropertyValue> = {};
	for (const key of [p.lastContact, p.frequency, p.snooze, ...extra]) {
		const a = before[key];
		const b = after[key];
		if (JSON.stringify(a) === JSON.stringify(b)) continue;
		out[key] =
			b === undefined || b === null || (Array.isArray(b) && b.length === 0)
				? null
				: typeof b === "number" || typeof b === "string"
					? b
					: Array.isArray(b) && b.every((v) => typeof v === "string")
						? b
						: JSON.stringify(b);
	}
	return out;
}

// ---- Action items and the people wall -------------------------------------------

/** Everyone followed, in a fixed order: the most frequent contact first, then by name. */
export function peopleWall(contacts: Contact[]): Contact[] {
	return contacts
		.filter((c) => c.frequency !== null)
		.sort((a, b) => (a.frequency ?? 0) - (b.frequency ?? 0) || a.name.localeCompare(b.name));
}

/** Green, orange or red for a followed person; grey while hidden by Later. */
export type Health = "ok" | "soon" | "neglected" | "snoozed";

export function healthOf(due: Due): Health {
	if (due.state === "snoozed") return "snoozed";
	// Orange only on the day before and the day itself; overdue or never contacted is red.
	if (due.state === "overdue" || due.inDays === null) return "neglected";
	if (due.inDays <= 1) return "soon";
	return "ok";
}

/** Today's anniversaries that still need congratulating (no contact logged with that person today), or all of them. */
export function todaysOccasions(contacts: Contact[], today: string, all = false): Occasion[] {
	return (occasionsInMonth(contacts, today.slice(0, 7)).get(today) ?? []).filter((o) => all || o.contact.lastContact !== today);
}

/** The CSS class for an anniversary's kind: birthdays one colour, other labels one of five. */
export function kindClass(label: string): string {
	return label === BIRTHDAY ? "kit-kind-birthday" : `kit-kind-${colourIndex(label, 5)}`;
}

// ---- Anniversary actions -----------------------------------------------------

export const ACTIONS = ["gift", "card", "congratulate"] as const;
export type AnniversaryAction = (typeof ACTIONS)[number];

/** Label, icon, the done property in the anniversary note, and the question in its pop-up. */
export const ACTION_INFO: Record<AnniversaryAction, { label: string; done: string; icon: string; property: string; prompt: string; lead: number }> = {
	gift: { label: "Gift", done: "Gift sorted", icon: "gift", property: "gift", prompt: "What did you get? (optional)", lead: 7 },
	card: { label: "Card", done: "Card sent", icon: "mail", property: "card", prompt: "What did you write? (optional)", lead: 3 },
	congratulate: { label: "Congratulate", done: "Congratulated", icon: "party-popper", property: "congratulated", prompt: "How did it go? (optional)", lead: 0 },
};

/** The pop-up on the day, turned off per anniversary like an action. */
export const REMINDER = "reminder";
export type SkipItem = AnniversaryAction | typeof REMINDER;

/** The day an action is due: a gift a week before, a card three days before, congratulating on the day. */
export function actionDeadline(date: string, action: AnniversaryAction): string {
	return addDays(date, -ACTION_INFO[action].lead);
}

/** Like People: orange on the day before the deadline and on it, red once past. */
export function actionState(date: string, action: AnniversaryAction, today: string): "ok" | "soon" | "late" {
	const left = daysBetween(today, actionDeadline(date, action));
	return left < 0 ? "late" : left <= 1 ? "soon" : "ok";
}

/** Whether the pop-up on the day is on for this anniversary (on unless turned off). */
export function reminderOn(contact: Contact, label: string): boolean {
	return !contact.skip.some((entry) => sameSkip(entry, label, REMINDER));
}

/** How many days after an anniversary it stays in Coming up. */
export const PAST_DAYS = 3;

/** The skip entry for one action of one anniversary: "Birthday: gift". */
export function skipKey(label: string, action: SkipItem): string {
	return `${label}: ${action}`;
}

function sameSkip(entry: string, label: string, action: SkipItem): boolean {
	return entry.trim().toLowerCase().replace(/\s+/g, " ") === skipKey(label, action).toLowerCase().replace(/\s+/g, " ");
}

/** The actions that apply to one anniversary of a contact, in the fixed order. */
export function actionsFor(contact: Contact, label: string): AnniversaryAction[] {
	return ACTIONS.filter((a) => !contact.skip.some((entry) => sameSkip(entry, label, a)));
}

/** The skip list with one action turned on or off; the other entries stay as written. */
export function toggleSkip(skip: string[], label: string, action: SkipItem, on: boolean): string[] {
	const rest = skip.filter((entry) => !sameSkip(entry, label, action));
	return on ? rest : [...rest, skipKey(label, action)];
}

/** One anniversary note: which actions are done, and when. */
export interface AnniversaryRecord {
	path: string;
	contactPath: string | null;
	label: string;
	/** The day of the anniversary, YYYY-MM-DD. */
	date: string;
	done: Partial<Record<AnniversaryAction, string>>;
}

/** The key that ties an occasion to its note. */
export function occasionKey(contactPath: string, label: string, date: string): string {
	return `${contactPath}|${label.trim().toLowerCase()}|${date}`;
}

/** The done dates written in an anniversary note's properties. */
export function readDone(fm: Frontmatter): Partial<Record<AnniversaryAction, string>> {
	const out: Partial<Record<AnniversaryAction, string>> = {};
	for (const action of ACTIONS) {
		const value = fm[ACTION_INFO[action].property];
		const date = readDate(value) ?? (value === true ? "" : null);
		if (date !== null) out[action] = date;
	}
	return out;
}

/** The package name of an anniversary note: `20261215-birthday-ann`, with `-2` … when taken by something else. */
export function anniversaryName(date: string, label: string, contactSlug: string, taken: (name: string) => boolean): string {
	const base = `${date.replace(/-/g, "")}-${slugify(label)}-${slugify(contactSlug)}`;
	if (!taken(base)) return base;
	for (let n = 2; ; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`;
}

/** The title of an anniversary note: "Birthday Ann de Vries 2026". */
export function anniversaryTitle(label: string, name: string, date: string): string {
	return `${label} ${name} ${date.slice(0, 4)}`;
}

/** The built-in anniversary note. */
export function anniversaryNote(input: { label: string; date: string; link: string; name: string; settings: Settings }): string {
	const { settings } = input;
	const own = new Set([settings.properties.interactionDate, "contact", "anniversary"]);
	const lines: string[] = [];
	for (const [key, value] of Object.entries(settings.extraProperties)) {
		if (!own.has(key)) lines.push(`${key}: ${yamlValue(value)}`);
	}
	lines.push(`${settings.properties.interactionDate}: ${input.date}`);
	lines.push(`contact: ${JSON.stringify(input.link)}`);
	lines.push(`anniversary: ${yamlValue(input.label)}`);
	return `---\n${lines.join("\n")}\n---\n\n# ${anniversaryTitle(input.label, input.name, input.date)}\n`;
}

/** Sets what an anniversary note needs, whatever its template holds. */
export function completeAnniversary(fm: Frontmatter, input: { label: string; date: string; link: string; settings: Settings }): void {
	const { settings } = input;
	for (const [key, value] of Object.entries(settings.extraProperties)) if (!(key in fm)) fm[key] = value;
	if (!readDate(fm[settings.properties.interactionDate])) fm[settings.properties.interactionDate] = input.date;
	if (typeof fm.contact !== "string" || !fm.contact.includes("[[")) fm.contact = input.link;
	fm.anniversary = input.label;
}

/**
 * The note with an entry added at the end (an Activity section belongs last): the day block first when the note
 * does not hold it yet, each block after a blank line. A line that was only a
 * placeholder and came out empty is dropped, so a callout stays one callout.
 */
export function appendEntry(content: string, day: string, entry: string): string {
	const clean = (block: string) => block.split("\n").filter((line) => line !== "\u0000").join("\n").replace(/\s+$/, "");
	const blocks: string[] = [];
	const dayBlock = clean(day);
	// Only the text after the properties counts: a date there is no day heading.
	const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
	if (dayBlock && !body.includes(dayBlock)) blocks.push(dayBlock);
	blocks.push(clean(entry));
	return `${content.replace(/\s+$/, "")}\n\n${blocks.join("\n\n")}\n`;
}

/** Template lines that are only `{{note}}` or `{{noteQuote}}` are marked, so appendEntry can drop them when empty. */
export function markEmptyNoteLines(template: string, noteEmpty: boolean): string {
	if (!noteEmpty) return template;
	return template.split("\n").map((line) => (/^\s*\{\{\s*note(?:Quote)?\s*\}\}\s*$/.test(line) ? "\u0000" : line)).join("\n");
}
