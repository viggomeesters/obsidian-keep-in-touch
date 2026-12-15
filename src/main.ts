import {
	FileSystemAdapter,
	getFrontMatterInfo,
	parseYaml,
	Notice,
	normalizePath,
	Platform,
	Plugin,
	TFile,
	TFolder,
	type ObsidianProtocolData,
	moment,
} from "obsidian";
import { attachmentName, imageExtension, imagePath } from "./images.ts";
import {
	dateKey,
	findContact,
	interactionFolder,
	interactionName,
	interactionNote,
	nameProperty,
	isContactPath,
	normalizeSettings,
	parseUri,
	readChannel,
	readDate,
	recordContact,
	setFrequency,
	snooze,
	toContact,
	CHANNEL_INFO,
	clockTime,
	quoteLines,
	completeInteraction,
	fillTemplate,
	todaysOccasions,
	ownChanges,
	setProperties,
	fileUrl,
	type Channel,
	type Contact,
	type Frontmatter,
	type Interaction,
	type Settings,
	type TemplateValues,
	ACTION_INFO,
	anniversaryName,
	anniversaryNote,
	anniversaryTitle,
	appendEntry,
	completeAnniversary,
	markEmptyNoteLines,
	occasionKey,
	readDone,
	toggleSkip,
	actionsFor,
	reminderOn,
	REMINDER,
	type SkipItem,
	type AnniversaryAction,
	type AnniversaryRecord,
	type Occasion,
} from "./contacts.ts";
import { DASHBOARD_VIEW, DashboardBlock, DashboardView } from "./dashboard.ts";
import { ActionModal, EditContactModal, AnniversaryModal, ContactSuggest, FrequencyModal, LogModal } from "./modals.ts";
import { KeepInTouchSettingTab } from "./settings.ts";
import { PartialSave, saveFailure } from "./errors.ts";

export const URI_ACTION = "keep-in-touch";

/** When a snoozed anniversary pop-up comes back, in ms (per device). */
const SNOOZE_KEY = "keep-in-touch-reminder-snooze";

const IMAGE = /^(png|jpe?g|gif|webp|avif|bmp|svg)$/i;



/** Everything the dashboard needs, read once from the metadata cache. */
export interface Snapshot {
	contacts: Contact[];
	/** Newest first. */
	interactions: Interaction[];
	/** Anniversary notes by occasionKey. */
	anniversaries: Map<string, AnniversaryRecord>;
}

export default class KeepInTouch extends Plugin {
	private unloaded = false;
	/** Anniversary notes made in this session, by occasionKey. */
	private readonly madeAnniversaries = new Map<string, string>();
	settings: Settings = normalizeSettings(undefined);

	async onload(): Promise<void> {
		this.settings = normalizeSettings(await this.loadData());

		this.registerView(DASHBOARD_VIEW, (leaf) => new DashboardView(leaf, this));
		this.registerMarkdownCodeBlockProcessor(
			"keep-in-touch",
			(source, el, ctx) => {
				ctx.addChild(new DashboardBlock(this, el, source));
			},
		);
		this.addRibbonIcon(
			"users",
			"Open keep in touch",
			() => void this.openDashboard(),
		);
		this.addCommand({
			id: "open-dashboard",
			name: "Open dashboard",
			callback: () => void this.openDashboard(),
		});
		this.addCommand({
			id: "log-contact",
			name: "Log a contact",
			callback: () => this.logFromActive(),
		});
		this.addCommand({
			id: "set-frequency",
			name: "Set contact frequency for this contact",
			checkCallback: (checking) =>
				this.withActiveContact(checking, (c) => this.openFrequency(c)),
		});
		this.addCommand({
			id: "snooze",
			name: "Remind me later about this contact",
			checkCallback: (checking) =>
				this.withActiveContact(checking, (c) => void this.snoozeContact(c)),
		});
		this.registerObsidianProtocolHandler(
			URI_ACTION,
			(params) => void this.handleUri(params),
		);
		this.addSettingTab(new KeepInTouchSettingTab(this.app, this));
		this.addCommand({ id: "add-person", name: "Add a person to follow", callback: () => this.addPerson() });
		this.addCommand({ id: "anniversaries-today", name: "Show today's anniversaries", callback: () => this.showAnniversaries(true) });
		this.watch();
		// Once the vault is indexed, and again when the day turns while Obsidian stays open.
		// After the first full index, so a partly read vault never marks the day as shown.
		this.app.workspace.onLayoutReady(() => void this.nextIndex(8000).then(() => this.showAnniversaries(false)));
		// Every five minutes, so a snoozed pop-up comes back on time.
		this.registerInterval(window.setInterval(() => this.showAnniversaries(false), 5 * 60_000));
	}

	/** Shows today's anniversaries: on request always, else once per day on this device when the setting is on. */
	showAnniversaries(asked: boolean): void {
		const today = dateKey(new Date());
		const key = "keep-in-touch-reminded";
		if (this.unloaded) return;
		if (!asked) {
			// Never a second pop-up on top of one that is open.
			if (!this.settings.anniversaryReminder || activeDocument.querySelector(".kit-reminder")) return;
			const snoozed: unknown = this.app.loadLocalStorage(SNOOZE_KEY);
			if (typeof snoozed === "number" && dateKey(new Date(snoozed)) === today) {
				// Snoozed today: wait until then, then show it once more.
				if (Date.now() < snoozed) return;
				this.app.saveLocalStorage(SNOOZE_KEY, null);
			} else if (this.app.loadLocalStorage(key) === today) return;
		}
		const snapshot = this.snapshot();
		// Not for an anniversary already congratulated, nor (unless asked) one whose pop-up is off.
		const occasions = todaysOccasions(snapshot.contacts, today).filter(
			(o) =>
				snapshot.anniversaries.get(occasionKey(o.contact.path, o.label, o.date))?.done.congratulate === undefined &&
				(asked || reminderOn(o.contact, o.label)),
		);
		if (!occasions.length) {
			if (asked) new Notice("Keep in touch: no anniversaries today.");
			return;
		}
		this.app.saveLocalStorage(key, today);
		new AnniversaryModal(this.app, this, occasions).open();
	}

	/** Shows today's pop-up again after `minutes` (the same day only). */
	snoozeAnniversaries(minutes: number): void {
		// Never past midnight: a new day has its own pop-up.
		const end = new Date();
		end.setHours(23, 59, 0, 0);
		this.app.saveLocalStorage(SNOOZE_KEY, Math.min(Date.now() + minutes * 60_000, end.getTime()));
	}

	onunload(): void {
		this.unloaded = true;
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.timer = null;
		this.listeners.clear();
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.notify();
	}

	async onExternalSettingsChange(): Promise<void> {
		this.settings = normalizeSettings(await this.loadData());
		this.notify();
	}

	/** Opens the dashboard, reusing an open one. */
	async openDashboard(): Promise<void> {
		const { workspace } = this.app;
		const leaf =
			workspace.getLeavesOfType(DASHBOARD_VIEW)[0] ?? workspace.getLeaf("tab");
		await leaf.setViewState({ type: DASHBOARD_VIEW, active: true });
		await workspace.revealLeaf(leaf);
	}

	// ---- Reading ----------------------------------------------------------

	private folder(): string {
		return normalizePath(this.settings.folder);
	}

	private inFolder(path: string): boolean {
		const folder = this.folder();
		return folder === "/" || path.startsWith(`${folder}/`);
	}

	private frontmatter(file: TFile): Frontmatter {
		return {
			...(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}),
		};
	}

	/** The contact a note's `contact` property links to, if it resolves to a contact. */
	private linkedContact(file: TFile): string | null {
		const cache = this.app.metadataCache.getFileCache(file);
		const link = cache?.frontmatterLinks?.find((l) => l.key === "contact" || l.key.startsWith("contact."));
		if (!link) return null;
		const target = this.app.metadataCache.getFirstLinkpathDest(
			link.link.split("#")[0],
			file.path,
		);
		return target && isContactPath(target.path, this.folder())
			? target.path
			: null;
	}

	/** Contacts and interaction notes in the contacts folder. */
	snapshot(): Snapshot {
		const folder = this.folder();
		const contactFiles: TFile[] = [];
		const interactions: Interaction[] = [];
		const anniversaries = new Map<string, AnniversaryRecord>();
		for (const file of this.app.vault.getMarkdownFiles()) {
			if (!this.inFolder(file.path)) continue;
			if (isContactPath(file.path, folder) && file.path !== this.templatePath() && file.path !== this.templatePath(this.settings.anniversaryTemplate)) {
				contactFiles.push(file);
				continue;
			}
			const fm = this.frontmatter(file);
			if (!("contact" in fm)) continue;
			const date =
				readDate(fm[this.settings.properties.interactionDate]) ??
				readDate(fm.event_date) ??
				readDate(fm.date);
			if (!date) continue;
			if (typeof fm.anniversary === "string" && fm.anniversary.trim()) {
				// An anniversary note: a contact only once congratulated, on that day.
				const record: AnniversaryRecord = {
					path: file.path,
					contactPath: this.linkedContact(file),
					label: fm.anniversary.trim(),
					date,
					done: readDone(fm),
				};
				if (record.contactPath) {
					const key = occasionKey(record.contactPath, record.label, date);
					if (!anniversaries.has(key)) anniversaries.set(key, record);
				}
				const congratulated = record.done.congratulate;
				if (congratulated) {
					interactions.push({
						path: file.path,
						date: congratulated,
						contactPath: record.contactPath,
						channel: readChannel(fm.channel),
						summary: "",
					});
				}
				continue;
			}
			interactions.push({
				path: file.path,
				date,
				contactPath: this.linkedContact(file),
				channel: readChannel(fm.channel),
				summary: "",
			});
		}
		const latest = new Map<string, string>();
		for (const i of interactions) {
			if (i.contactPath && (latest.get(i.contactPath) ?? "") < i.date)
				latest.set(i.contactPath, i.date);
		}
		const contacts = contactFiles
			.map((file) =>
				toContact(
					file.path,
					this.frontmatter(file),
					this.settings,
					latest.get(file.path) ?? null,
				),
			)
			.sort((a, b) => a.name.localeCompare(b.name));
		interactions.sort(
			(a, b) => b.date.localeCompare(a.date) || b.path.localeCompare(a.path),
		);
		return { contacts, interactions, anniversaries };
	}

	/** A browser URL for the contact's photo, when it points to an image in the vault. */
	photoUrl(contact: Contact): string | null {
		if (!contact.photo) return null;
		const file =
			this.app.metadataCache.getFirstLinkpathDest(contact.photo, contact.path) ??
			this.app.vault.getAbstractFileByPath(normalizePath(contact.photo));
		if (!(file instanceof TFile) || !IMAGE.test(file.extension)) return null;
		return this.app.vault.getResourcePath(file);
	}

	contactFile(path: string): TFile | null {
		const file = this.app.vault.getAbstractFileByPath(path);
		return file instanceof TFile ? file : null;
	}

	/** The contact shown in the active editor, if it is one. */
	activeContact(): Contact | null {
		const file = this.app.workspace.getActiveFile();
		if (!file || !isContactPath(file.path, this.folder())) return null;
		// Only this note: the palette checks this on every keystroke.
		return toContact(file.path, this.frontmatter(file), this.settings, null);
	}

	private withActiveContact(
		checking: boolean,
		run: (contact: Contact) => void,
	): boolean {
		const contact = this.activeContact();
		if (!contact) return false;
		if (!checking) run(contact);
		return true;
	}

	// ---- Actions ----------------------------------------------------------

	/** Log a contact for the active contact note, or pick one first. */
	logFromActive(): void {
		const contact = this.activeContact();
		if (contact) this.openLog(contact);
		else this.pickContact((c) => this.openLog(c));
	}

	pickContact(then: (contact: Contact) => void): void {
		const { contacts } = this.snapshot();
		if (!contacts.length) {
			new Notice(
				`Keep in touch: no contacts in "${this.settings.folder}". Choose the folder in the settings.`,
			);
			return;
		}
		new ContactSuggest(this.app, contacts, then).open();
	}

	/** Pick someone not followed yet and choose how often. */
	addPerson(): void {
		if (this.settings.defaultFrequency > 0) {
			new Notice("Keep in touch: everyone is already followed with the default frequency.");
			return;
		}
		const candidates = this.snapshot().contacts.filter((c) => c.frequency === null);
		if (!candidates.length) {
			new Notice("Keep in touch: everyone in your contacts is already followed. Add a person note first.");
			return;
		}
		new ContactSuggest(
			this.app,
			candidates,
			(contact) => new EditContactModal(this.app, this, contact, true).open(),
			"Who do you want to keep in touch with?",
		).open();
	}

	openEdit(contact: Contact): void {
		new EditContactModal(this.app, this, contact).open();
	}

	openLog(contact: Contact): void {
		new LogModal(this.app, this, contact).open();
	}

	openFrequency(contact: Contact): void {
		new FrequencyModal(this.app, this, contact).open();
	}

	/** Writes run one after the other, so a double tap or a second link never loses another. */
	private writes: Promise<unknown> = Promise.resolve();

	private queue<T>(task: () => Promise<T>): Promise<T> {
		const run = this.writes.then(task);
		this.writes = run.catch(() => undefined);
		return run;
	}

	private async changeContact(
		contact: Contact,
		change: (fm: Frontmatter) => void,
		extra: (fm: Frontmatter) => string[] = () => [],
	): Promise<void> {
		const file = this.contactFile(contact.path);
		if (!file) throw new Error(`${contact.path} no longer exists.`);
		// Only the plugin's own lines change; the rest of the note stays byte for byte.
		await this.app.vault.process(file, (content) => {
			const info = getFrontMatterInfo(content);
			const parsed: unknown = info.exists ? parseYaml(info.frontmatter) : null;
			const before: Frontmatter = parsed && typeof parsed === "object" ? { ...(parsed as Frontmatter) } : {};
			const after: Frontmatter = { ...before };
			change(after);
			const edits = ownChanges(before, after, this.settings, extra(before));
			return Object.keys(edits).length ? setProperties(content, edits) : content;
		});
	}

	/** Creates the interaction note and moves the contact's last contact forward. Returns the new note's path. */
	logContact(
		contact: Contact,
		channel: Channel,
		date: string,
		note: string,
		images: PastedImage[] = [],
		time: string = clockTime(new Date()),
	): Promise<string> {
		return this.queue(async () => {
			const file = this.contactFile(contact.path);
			if (!file) throw new Error(`${contact.path} no longer exists.`);
			const parent = interactionFolder(contact.path);
			const exists = (name: string) =>
				this.app.vault.getAbstractFileByPath(
					normalizePath(`${parent}/${name}`),
				) !== null;
			const name = interactionName(date, contact.slug, exists);
			const folder = normalizePath(`${parent}/${name}`);
			const path = normalizePath(`${folder}/${name}.md`);
			// Always a wikilink: Obsidian indexes links in properties only in that form.
			const link = `[[${this.app.metadataCache.fileToLinktext(file, path, true)}]]`;
			const template = await this.readTemplate();
			const title = `${CHANNEL_INFO[channel].label} with ${contact.name}`;
			const fill = (text: string) =>
				template === null ? null : this.fillChecked(template, {
					date,
					time,
					title,
					name: contact.name,
					contact: link,
					contactPath: contact.path.replace(/\.md$/, ""),
					channel,
					channelLabel: CHANNEL_INFO[channel].label,
					note: text,
					// Quote lines for a callout bubble; the title when nothing was written.
					noteQuote: quoteLines(text || title),
					folder,
					folderUrl: this.folderUrl(folder),
				});
			// A broken template stops here, before anything is written.
			fill(note.trim());
			await this.ensureFolder(folder);
			const saved: TFile[] = [];
			let created: TFile;
			try {
				const embeds: string[] = [];
				const at = new Date();
				for (const image of images) {
					const shot = await this.app.vault.createBinary(
						this.freePath(folder, attachmentName(image.name, image.ext, at)),
						image.data,
					);
					saved.push(shot);
					embeds.push(`!${this.app.fileManager.generateMarkdownLink(shot, path)}`);
				}
				const text = [note.trim(), ...embeds].filter(Boolean).join("\n\n");
				let content = fill(text);
				// A template without {{note}} still shows the screenshots.
				if (content !== null && embeds.length && !/\{\{\s*note(?:Quote)?\s*\}\}/.test(template ?? "")) {
					content = `${content.replace(/\s*$/, "")}\n\n${embeds.join("\n\n")}\n`;
				}
				created = await this.app.vault.create(
					path,
					content ?? interactionNote({ date, time, channel, link, name: contact.name, note: text, settings: this.settings }),
				);
			} catch (error) {
				// Nothing half-written: take back the screenshots and the empty folder.
				for (const shot of saved) await this.app.fileManager.trashFile(shot).catch(() => undefined);
				const dir = this.app.vault.getAbstractFileByPath(folder);
				if (dir instanceof TFolder && dir.children.length === 0) {
					await this.app.fileManager.trashFile(dir).catch(() => undefined);
				}
				throw error;
			}
			try {
				if (template !== null) {
					// The dashboard needs these, whatever the template holds.
					await this.app.fileManager.processFrontMatter(created, (fm: Frontmatter) =>
						completeInteraction(fm, { date, link, channel, settings: this.settings }),
					);
				}
				await this.changeContact(contact, (fm) => recordContact(fm, date, this.settings));
			} catch (error) {
				throw new PartialSave(path, error);
			}
			return path;
		});
	}

	/** `name` in `folder`, with -2, -3 … before the extension when taken. */
	private freePath(folder: string, name: string): string {
		const dot = name.lastIndexOf(".");
		for (let n = 1; ; n++) {
			const candidate = normalizePath(
				`${folder}/${n === 1 ? name : `${name.slice(0, dot)}-${n}${name.slice(dot)}`}`,
			);
			if (!this.app.vault.getAbstractFileByPath(candidate)) return candidate;
		}
	}

	/** The local image path when pasted text is just that (desktop only), else null. */
	pastedImagePath(text: string): string | null {
		const node = nodeModules();
		return node ? imagePath(text, node.home) : null;
	}

	/** The image at a local path from pastedImagePath. */
	async readImage(path: string): Promise<PastedImage> {
		const node = nodeModules();
		const ext = imageExtension(path);
		if (!node || !ext) throw new Error(`${path} is not an image this device can read.`);
		const bytes = await node.readFile(path);
		const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
		return { data, name: path, ext };
	}

	// ---- Anniversary actions ----------------------------------------------------

	openAction(occasion: Occasion, action: AnniversaryAction): void {
		new ActionModal(this.app, this, occasion, action).open();
	}

	/**
	 * Records one action for an anniversary: the anniversary note (made on first
	 * use) gets an entry and the done date; congratulating also counts as contact.
	 */
	doAction(occasion: Occasion, action: AnniversaryAction, note: string, channel: Channel | null = null): Promise<string> {
		return this.queue(async () => {
			const contact = occasion.contact;
			const file = this.contactFile(contact.path);
			if (!file) throw new Error(`${contact.path} no longer exists.`);
			const now = new Date();
			const today = dateKey(now);
			const time = clockTime(now);
			const target = await this.anniversaryFile(occasion, file, time);
			const link = `[[${this.app.metadataCache.fileToLinktext(file, target.path, true)}]]`;
			const info = ACTION_INFO[action];
			const text = note.trim();
			const values: Record<string, string> = {
				date: today,
				time,
				action: channel ? `${info.done} · ${CHANNEL_INFO[channel].label}` : info.done,
				note: text,
				noteQuote: text ? quoteLines(text) : "",
				name: contact.name,
				contact: link,
				anniversary: occasion.label,
				channel: channel ?? "",
				channelLabel: channel ? CHANNEL_INFO[channel].label : "",
			};
			const day = this.settings.entryDay.trim() ? this.fillChecked(markEmptyNoteLines(this.settings.entryDay, !text), values) : "";
			const entry = this.fillChecked(markEmptyNoteLines(this.settings.entry, !text), values);
			await this.app.vault.process(target, (content) => {
				const changes: Record<string, string | null> = { [info.property]: today };
				if (channel) changes.channel = channel;
				return setProperties(appendEntry(content, day, entry), changes);
			});
			if (action === "congratulate") {
				try {
					await this.changeContact(contact, (fm) => recordContact(fm, today, this.settings));
				} catch (error) {
					throw new PartialSave(target.path, error);
				}
			}
			return target.path;
		});
	}

	/** The anniversary's note, made from the template (or the built-in note) when there is none yet. */
	private async anniversaryFile(occasion: Occasion, person: TFile, time: string): Promise<TFile> {
		const contact = occasion.contact;
		const key = occasionKey(contact.path, occasion.label, occasion.date);
		// Made in this session (the metadata cache may not know it yet), else from the cache.
		const existing = this.madeAnniversaries.get(key) ?? this.snapshot().anniversaries.get(key)?.path;
		const found = existing ? this.app.vault.getAbstractFileByPath(existing) : null;
		if (found instanceof TFile) return found;
		const parent = interactionFolder(contact.path);
		// The note under its own name is this anniversary's, also before the cache has read it.
		const own = anniversaryName(occasion.date, occasion.label, contact.slug, () => false);
		const ownFile = this.app.vault.getAbstractFileByPath(normalizePath(`${parent}/${own}/${own}.md`));
		if (ownFile instanceof TFile) return ownFile;
		const name = anniversaryName(occasion.date, occasion.label, contact.slug, (n) =>
			this.app.vault.getAbstractFileByPath(normalizePath(`${parent}/${n}`)) !== null,
		);
		const folder = normalizePath(`${parent}/${name}`);
		const path = normalizePath(`${folder}/${name}.md`);
		const link = `[[${this.app.metadataCache.fileToLinktext(person, path, true)}]]`;
		const template = await this.readTemplate(this.settings.anniversaryTemplate);
		const content =
			template === null
				? anniversaryNote({ label: occasion.label, date: occasion.date, link, name: contact.name, settings: this.settings })
				: this.fillChecked(template, {
						date: occasion.date,
						time,
						title: anniversaryTitle(occasion.label, contact.name, occasion.date),
						name: contact.name,
						contact: link,
						contactPath: contact.path.replace(/\.md$/, ""),
						anniversary: occasion.label,
						years: occasion.years === null ? "" : String(occasion.years),
						// Shared with the contact template; empty here.
						note: "",
						noteQuote: "",
						channel: "",
						channelLabel: "",
						folder,
						folderUrl: this.folderUrl(folder),
					});
		await this.ensureFolder(folder);
		const created = await this.app.vault.create(path, content);
		this.madeAnniversaries.set(key, created.path);
		if (template !== null) {
			// The dashboard needs these, whatever the template holds.
			await this.app.fileManager.processFrontMatter(created, (fm: Frontmatter) =>
				completeAnniversary(fm, { label: occasion.label, date: occasion.date, link, settings: this.settings }),
			);
		}
		return created;
	}

	/** Takes back the done mark of one action; the entry stays. */
	async undoAction(record: AnniversaryRecord, action: AnniversaryAction): Promise<void> {
		const file = this.contactFile(record.path);
		if (!file) return;
		await this.queue(() => this.app.vault.process(file, (content) => setProperties(content, { [ACTION_INFO[action].property]: null })));
	}

	/** Turns one action of one anniversary on or off (from the note as it is now); only that property line changes. */
	toggleAction(contact: Contact, label: string, action: SkipItem): Promise<void> {
		const key = this.settings.properties.anniversarySkip;
		return this.queue(() =>
			this.changeContact(
				contact,
				(fm) => {
					const value = fm[key];
					const current = Array.isArray(value)
						? value.filter((v): v is string => typeof v === "string")
						: typeof value === "string" && value.trim()
							? [value.trim()]
							: [];
					const now = { ...contact, skip: current };
					const on = action === REMINDER ? reminderOn(now, label) : actionsFor(now, label).includes(action);
					fm[key] = toggleSkip(current, label, action, !on);
				},
				() => [key],
			),
		);
	}

	/** The filled template; throws before anything is written when its properties are not valid YAML. */
	private fillChecked(template: string, values: TemplateValues | Record<string, string>): string {
		const text = fillTemplate(template, values, (date, format, locale) => {
			// Day and time together, so HH:mm tokens show the chosen time.
			const day = parseDay(`${date} ${(values as Record<string, string>).time ?? "00:00"}`, "YYYY-MM-DD HH:mm");
			if (locale) day.locale(locale);
			return day.format(format);
		});
		const info = getFrontMatterInfo(text);
		if (info.exists) {
			try {
				parseYaml(info.frontmatter);
			} catch (error) {
				throw new Error(`The template's properties are not valid YAML after filling in: ${String(error)}`);
			}
		}
		return text;
	}

	/** The template's path as stored, with .md. */
	private templatePath(path: string = this.settings.template): string {
		return path ? normalizePath(/\.md$/i.test(path) ? path : `${path}.md`) : "";
	}

	/** The template note's text, or null for the built-in note (also when the file is missing, with a notice). */
	private async readTemplate(path: string = this.settings.template): Promise<string | null> {
		if (!path) return null;
		const file = this.app.vault.getAbstractFileByPath(normalizePath(/\.md$/i.test(path) ? path : `${path}.md`));
		if (file instanceof TFile) return this.app.vault.cachedRead(file);
		new Notice(`Keep in touch: template "${path}" not found; used the built-in note.`);
		return null;
	}

	/** A file:// address of a vault folder on desktop, for "open in Finder" links; empty on mobile. */
	private folderUrl(folder: string): string {
		const adapter = this.app.vault.adapter;
		if (!(adapter instanceof FileSystemAdapter)) return "";
		return fileUrl(adapter.getBasePath(), folder);
	}

	/**
	 * Rename a contact (the property its name comes from) and set how often:
	 * null stops following, undefined leaves the frequency as it is.
	 */
	editContact(contact: Contact, name: string, days: number | null | undefined): Promise<void> {
		const renamed = name.trim() !== "" && name.trim() !== contact.name;
		return this.queue(() =>
			this.changeContact(
				contact,
				(fm) => {
					if (renamed) {
						const key = nameProperty(fm);
						if (key === null) throw new Error("its name property is not plain text");
						fm[key] = name.trim();
					}
					if (days !== undefined) setFrequency(fm, days, this.settings);
				},
				(fm) => {
					const key = renamed ? nameProperty(fm) : null;
					return key ? [key] : [];
				},
			),
		);
	}

	setContactFrequency(contact: Contact, days: number | null): Promise<void> {
		return this.queue(() =>
			this.changeContact(contact, (fm) =>
				setFrequency(fm, days, this.settings),
			),
		);
	}

	async snoozeContact(contact: Contact): Promise<void> {
		try {
			let until = "";
			await this.queue(() =>
				this.changeContact(
					contact,
					(fm) => (until = snooze(fm, dateKey(new Date()), this.settings)),
				),
			);
			new Notice(`${contact.name}: reminder hidden until ${until}.`);
		} catch (error) {
			console.error("Keep in touch: could not snooze", error);
			new Notice(
				`Keep in touch: could not update ${contact.name}. Nothing was changed.`,
			);
		}
	}

	private async ensureFolder(path: string): Promise<void> {
		const parts = path.split("/");
		for (let i = 1; i <= parts.length; i++) {
			const sub = parts.slice(0, i).join("/");
			const existing = this.app.vault.getAbstractFileByPath(sub);
			if (existing instanceof TFolder) continue;
			if (existing) throw new Error(`${sub} is a file, not a folder.`);
			try {
				await this.app.vault.createFolder(sub);
			} catch (error) {
				// Created meanwhile (sync, another device) is fine; anything else is not.
				if (!(this.app.vault.getAbstractFileByPath(sub) instanceof TFolder))
					throw error;
			}
		}
	}

	/** Resolves after the layout is ready, so a link that starts Obsidian waits for the vault. */
	private whenLayoutReady(): Promise<void> {
		return new Promise((resolve) => this.app.workspace.onLayoutReady(resolve));
	}

	/** Resolves on the next full index of the vault, or after `ms`, whichever comes first. */
	private nextIndex(ms: number): Promise<void> {
		return new Promise((resolve) => {
			const ref = this.app.metadataCache.on("resolved", done);
			const timer = window.setTimeout(done, ms);
			const cache = this.app.metadataCache;
			function done(): void {
				window.clearTimeout(timer);
				cache.offref(ref);
				resolve();
			}
		});
	}

	/** The contact a link names; on a cold start the index may still be filling, so it tries once more after it. */
	private async findForLink(query: string): Promise<Contact | null> {
		await this.whenLayoutReady();
		const found = findContact(this.snapshot().contacts, query);
		if (found) return found;
		await this.nextIndex(5000);
		return findContact(this.snapshot().contacts, query);
	}

	private async handleUri(params: ObsidianProtocolData): Promise<void> {
		const action = parseUri(params, dateKey(new Date()));
		if (action.kind === "error") {
			new Notice(`Keep in touch: ${action.message}`);
			return;
		}
		if (action.kind === "dashboard") {
			await this.openDashboard();
			return;
		}
		const contact = await this.findForLink(action.contact);
		if (!contact) {
			new Notice(
				`Keep in touch: no single contact matches "${action.contact}".`,
			);
			return;
		}
		if (action.kind === "open") {
			this.openLog(contact);
			return;
		}
		try {
			await this.logContact(contact, action.channel, action.date, action.note);
			new Notice(
				`Contact saved: ${contact.name} (${CHANNEL_INFO[action.channel].label.toLowerCase()}, ${action.date}).`,
			);
		} catch (error) {
			console.error("Keep in touch: could not save", error);
			new Notice(saveFailure(contact.name, error));
		}
	}

	// ---- Change notifications -------------------------------------------

	private listeners = new Set<() => void>();
	private timer: number | null = null;

	/** Calls `listener` (debounced) whenever a note in the contacts folder changes; returns an unsubscribe. */
	onChange(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private notify(): void {
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => {
			this.timer = null;
			for (const listener of this.listeners) listener();
		}, 150);
	}

	private watch(): void {
		// Notes in the contacts folder, and pictures anywhere (a photo may live elsewhere).
		const check = (path: string) => {
			if (this.inFolder(path) || IMAGE.test(path.split(".").pop() ?? "")) this.notify();
		};
		this.registerEvent(this.app.vault.on("create", (file) => check(file.path)));
		this.registerEvent(
			this.app.metadataCache.on("changed", (file) => check(file.path)),
		);
		this.registerEvent(this.app.vault.on("delete", (file) => check(file.path)));
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				check(file.path);
				check(oldPath);
			}),
		);
		// A dashboard restored at startup may draw before the vault is indexed.
		this.app.workspace.onLayoutReady(() => this.notify());
	}
}

/** A screenshot pasted into the log note, saved next to the interaction note. */
export interface PastedImage {
	data: ArrayBuffer;
	name: string;
	ext: string;
}

/** The part of a Moment.js day this plugin uses. */
interface Day {
	locale(locale: string): unknown;
	format(format: string): string;
}

type DayParser = (input: string, format: string) => Day;

function isDayParser(value: unknown): value is DayParser {
	return typeof value === "function";
}

/**
 * Obsidian's `moment`, called through types declared here: its own types come from the separate
 * `moment` package, and where that is not installed next to Obsidian's types the call is untyped.
 */
function parseDay(input: string, format: string): Day {
	const parse: unknown = moment;
	if (!isDayParser(parse)) throw new Error("Obsidian's moment is not available");
	return parse(input, format);
}

/** Node's file reading and home folder on desktop; null on mobile. */
function nodeModules(): { readFile(path: string): Promise<Uint8Array>; home: string } | null {
	if (!Platform.isDesktopApp) return null;
	const load = (window as unknown as { require?: (id: string) => unknown }).require;
	if (!load) return null;
	const fs = load("fs") as { promises: { readFile(path: string): Promise<Uint8Array> } };
	const os = load("os") as { homedir(): string };
	return { readFile: (path) => fs.promises.readFile(path), home: os.homedir() };
}
