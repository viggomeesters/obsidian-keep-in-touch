import {
	FuzzySuggestModal,
	Menu,
	Modal,
	Notice,
	Platform,
	Setting,
	setIcon,
	type App,
} from "obsidian";
import {
	CHANNEL_INFO,
	CHANNELS,
	clockTime,
	dateKey,
	describeFrequency,
	FREQUENCY_CHOICES,
	isClockTime,
	isDateKey,
	parseFrequency,
	BIRTHDAY,
	kindClass,
	describeYears,
	type Occasion,
	ACTION_INFO,
	actionsFor,
	actionState,
	occasionKey,
	type AnniversaryAction,
	type Channel,
	type Contact,
} from "./contacts.ts";
import type KeepInTouch from "./main.ts";
import type { PastedImage } from "./main.ts";
import { clipboardImages } from "./images.ts";
import { saveFailure } from "./errors.ts";
import { longDate } from "./dashboard.ts";

/** Pick a contact by name or alias. */
export class ContactSuggest extends FuzzySuggestModal<Contact> {
	constructor(
		app: App,
		private readonly contacts: Contact[],
		private readonly then: (contact: Contact) => void,
		placeholder = "Who did you talk to?",
	) {
		super(app);
		this.setPlaceholder(placeholder);
	}

	getItems(): Contact[] {
		return this.contacts;
	}

	getItemText(contact: Contact): string {
		return [contact.name, ...contact.aliases].join(" · ");
	}

	onChooseItem(contact: Contact): void {
		this.then(contact);
	}
}

/** Log a contact: channel, day and an optional note. Saving creates one interaction note. */
export class LogModal extends Modal {
	private channel: Channel | null = null;
	private date = dateKey(new Date());
	private time = clockTime(new Date());
	private note = "";
	private images: (PastedImage & { url: string })[] = [];
	/** Screenshots still being read; saving waits for them. */
	private reads: Promise<unknown>[] = [];
	private saving = false;
	private closed = false;

	constructor(
		app: App,
		private readonly plugin: KeepInTouch,
		private readonly contact: Contact,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("kit-modal");
		this.setTitle(`Contact with ${this.contact.name}`);
		const { contentEl } = this;
		contentEl.createDiv({ cls: "kit-section", text: "How" });
		const grid = contentEl.createDiv({ cls: "kit-choices" });
		const buttons = new Map<Channel, HTMLButtonElement>();
		for (const channel of CHANNELS) {
			const info = CHANNEL_INFO[channel];
			const button = grid.createEl("button", {
				cls: "kit-choice",
				attr: { "aria-pressed": "false" },
			});
			setIcon(
				button.createSpan({
					cls: "kit-choice-icon",
					attr: { "aria-hidden": "true" },
				}),
				info.icon,
			);
			button.createSpan({ text: info.label });
			button.addEventListener("click", () => {
				this.channel = channel;
				for (const [c, b] of buttons) {
					b.toggleClass("is-selected", c === channel);
					b.setAttr("aria-pressed", String(c === channel));
				}
				save.disabled = false;
			});
			buttons.set(channel, button);
		}

		const today = dateKey(new Date());
		const when = new Setting(contentEl).setName("When").addText((text) => {
			text.inputEl.type = "date";
			text.inputEl.max = today;
			text.inputEl.setAttr("aria-label", "Day");
			text.setValue(this.date).onChange((value) => (this.date = value));
		});
		when.addText((text) => {
			text.inputEl.type = "time";
			text.inputEl.setAttr("aria-label", "Time");
			text.setValue(this.time).onChange((value) => (this.time = value));
		});
		when.settingEl.addClass("kit-when");
		const note = contentEl.createEl("textarea", {
			cls: "kit-note",
			attr: {
				placeholder: Platform.isMobile
					? "What did you talk about? (optional)"
					: "What did you talk about? Optional. Enter saves, Shift+Enter is a new line; you can paste a screenshot.",
				rows: "4",
			},
		});
		note.addEventListener("input", () => (this.note = note.value));
		const shots = contentEl.createDiv({ cls: "kit-shots" });
		const drawShots = () => {
			shots.empty();
			// A wider window while a screenshot is attached, so it stays readable.
			this.modalEl.toggleClass("kit-with-shots", this.images.length > 0);
			this.images.forEach((image, i) => {
				const shot = shots.createDiv({ cls: "kit-shot" });
				shot.createEl("img", { attr: { src: image.url, alt: "Pasted screenshot" } });
				const remove = shot.createEl("button", {
					cls: "kit-shot-remove clickable-icon",
					attr: { "aria-label": "Remove screenshot" },
				});
				setIcon(remove, "x");
				remove.addEventListener("click", () => {
					URL.revokeObjectURL(image.url);
					this.images.splice(i, 1);
					drawShots();
				});
			});
		};
		const add = (image: PastedImage) => {
			if (this.closed) return;
			const type = `image/${image.ext === "svg" ? "svg+xml" : image.ext === "jpg" ? "jpeg" : image.ext}`;
			const url = URL.createObjectURL(new Blob([image.data], { type }));
			this.images.push({ ...image, url });
			drawShots();
		};
		note.addEventListener("paste", (event) => {
			const pasted = clipboardImages(event.clipboardData);
			if (pasted.length) {
				event.preventDefault();
				for (const { file, ext } of pasted) {
					this.reads.push(
						file.arrayBuffer().then(
							(data) => add({ data, name: file.name, ext }),
							(error) => {
								console.error("Keep in touch: could not read the pasted image", error);
								new Notice("Could not read the pasted image.");
							},
						),
					);
				}
				return;
			}
			// Clop and Finder put the screenshot's path on the clipboard as text.
			const text = event.clipboardData?.getData("text/plain") ?? "";
			const path = this.plugin.pastedImagePath(text);
			if (!path) return;
			event.preventDefault();
			this.reads.push(this.plugin.readImage(path).then(add, (error) => {
				console.error("Keep in touch: could not read the pasted image", error);
				new Notice("Could not read that image; pasted its path as text.");
				note.setRangeText(text, note.selectionStart, note.selectionEnd, "end");
				this.note = note.value;
			}));
		});
		// Enter saves from anywhere in the window; Shift+Enter is a new line.
		this.modalEl.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" || event.shiftKey || event.altKey || event.repeat) return;
			// Confirming an input-method candidate is not a save.
			if (event.isComposing) return;
			// A phone keyboard has no Shift+Enter: there Return stays a new line.
			if (Platform.isMobile && event.target === note) return;
			// A focused button (a channel, Save, close) keeps its own Enter.
			if ((event.target as HTMLElement | null)?.tagName === "BUTTON") return;
			event.preventDefault();
			void this.save();
		});

		const footer = contentEl.createDiv({ cls: "kit-modal-footer" });
		const save = footer.createEl("button", { cls: "mod-cta", text: "Save" });
		save.disabled = true;
		save.addEventListener("click", () => void this.save());
	}

	onClose(): void {
		this.closed = true;
		for (const image of this.images) URL.revokeObjectURL(image.url);
		this.images = [];
		this.contentEl.empty();
	}

	private async save(): Promise<void> {
		if (this.saving) return;
		if (!this.channel) {
			new Notice("Choose how you were in touch.");
			return;
		}
		const today = dateKey(new Date());
		if (!isDateKey(this.date) || this.date > today) {
			new Notice("Choose a day up to today.");
			return;
		}
		if (!isClockTime(this.time)) {
			new Notice("Choose a time.");
			return;
		}
		this.saving = true;
		try {
			await Promise.all(this.reads);
			this.reads = [];
			// Closed while a screenshot was still being read: save nothing.
			if (this.closed) return;
			await this.plugin.logContact(
				this.contact,
				this.channel,
				this.date,
				this.note,
				this.images.map(({ data, name, ext }) => ({ data, name, ext })),
				this.time,
			);
			new Notice(`Contact saved: ${this.contact.name}`);
			this.close();
		} catch (error) {
			console.error("Keep in touch: could not save", error);
			new Notice(saveFailure(this.contact.name, error));
		} finally {
			this.saving = false;
		}
	}
}

/** How often to be in touch with one contact. */
export class FrequencyModal extends Modal {
	constructor(
		app: App,
		private readonly plugin: KeepInTouch,
		private readonly contact: Contact,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("kit-modal");
		this.setTitle(`How often with ${this.contact.name}?`);
		const { contentEl } = this;
		const current = this.contact.ownFrequency ? this.contact.frequency : null;
		const grid = contentEl.createDiv({ cls: "kit-choices kit-choices-wide" });
		for (const choice of FREQUENCY_CHOICES) {
			const selected = current === choice.days;
			const button = grid.createEl("button", {
				cls: ["kit-choice", ...(selected ? ["is-selected"] : [])],
				text: choice.label,
				attr: { "aria-pressed": String(selected) },
			});
			button.addEventListener("click", () => void this.set(choice.days));
		}
		let custom =
			current !== null && !FREQUENCY_CHOICES.some((c) => c.days === current)
				? String(current)
				: "";
		new Setting(contentEl)
			.setName("Other")
			.setDesc("Days, or for example 10d, 6w, 2m, 1y.")
			.addText((text) =>
				text
					.setPlaceholder("45")
					.setValue(custom)
					.onChange((value) => (custom = value)),
			)
			.addButton((button) =>
				button.setButtonText("Set").onClick(() => {
					const days = parseFrequency(custom);
					if (days === null)
						new Notice("Enter a number of days, or for example 6w or 2m.");
					else void this.set(days);
				}),
			);
		if (current !== null) {
			new Setting(contentEl)
				.setName("Stop following")
				.setDesc(`Now ${describeFrequency(current)}.`)
				.addButton((button) =>
					button
						.setButtonText("Remove frequency")
						.onClick(() => void this.set(null)),
				);
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async set(days: number | null): Promise<void> {
		try {
			await this.plugin.setContactFrequency(this.contact, days);
			new Notice(
				days === null
					? `${this.contact.name}: no frequency.`
					: `${this.contact.name}: ${describeFrequency(days)}.`,
			);
			this.close();
		} catch (error) {
			console.error("Keep in touch: could not set the frequency", error);
			new Notice(
				`Keep in touch: could not update ${this.contact.name}. Nothing was changed.`,
			);
		}
	}
}

/** Edit a person: name, how often, and whether they are followed at all. */
export class EditContactModal extends Modal {
	private saving = false;

	constructor(
		app: App,
		private readonly plugin: KeepInTouch,
		private readonly contact: Contact,
		/** Opened from Add person: Keep in touch starts on. */
		private readonly adding = false,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("kit-modal");
		this.setTitle(this.adding ? `Keep in touch with ${this.contact.name}` : `Edit ${this.contact.name}`);
		const { contentEl } = this;
		const fallback = this.plugin.settings.defaultFrequency;
		let name = this.contact.name;
		let following = this.adding || (this.contact.ownFrequency || !fallback ? this.contact.frequency !== null : true);
		let often = this.contact.ownFrequency && this.contact.frequency !== null ? String(this.contact.frequency) : "";

		new Setting(contentEl).setName("Name").addText((text) =>
			text.setValue(name).onChange((value) => (name = value)),
		);
		const follow = new Setting(contentEl)
			.setName("Keep in touch")
			.setDesc(
				fallback
					? `Everyone is followed with the default (${describeFrequency(fallback)}); set it to 0 in the settings to choose per person.`
					: "Off: the person leaves the People wall and their frequency is removed.",
			)
			.addToggle((toggle) =>
				toggle
					.setValue(following)
					.setDisabled(Boolean(fallback))
					.onChange((value) => {
						following = value;
						frequency.settingEl.toggle(value);
					}),
			);
		follow.settingEl.addClass("kit-edit-follow");
		const frequency = new Setting(contentEl)
			.setName("How often")
			.setDesc("Days, or for example 1w, 2w, 1m, 3m, 1y.")
			.addDropdown((dropdown) => {
				dropdown.addOption("", "Other…");
				for (const choice of FREQUENCY_CHOICES) dropdown.addOption(String(choice.days), choice.label);
				dropdown.setValue(FREQUENCY_CHOICES.some((c) => String(c.days) === often) ? often : "");
				dropdown.onChange((value) => {
					if (value) {
						often = value;
						custom.setValue(value);
					}
				});
			});
		let custom: { setValue(value: string): unknown };
		frequency.addText((text) => {
			custom = text;
			text.setPlaceholder("45").setValue(often).onChange((value) => (often = value));
			text.inputEl.addClass("kit-edit-days");
		});
		frequency.settingEl.toggle(following);

		const footer = contentEl.createDiv({ cls: "kit-modal-footer" });
		const save = footer.createEl("button", { cls: "mod-cta", text: "Save" });
		save.addEventListener("click", () => void this.save(name, following, often));
		this.modalEl.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.repeat) return;
			if ((event.target as HTMLElement | null)?.tagName === "BUTTON") return;
			event.preventDefault();
			void this.save(name, following, often);
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async save(name: string, following: boolean, often: string): Promise<void> {
		if (this.saving) return;
		if (!name.trim()) {
			new Notice("Enter a name.");
			return;
		}
		const fallback = this.plugin.settings.defaultFrequency;
		let days: number | null = null;
		if (following && (often.trim() || !fallback)) {
			days = parseFrequency(often);
			if (days === null) {
				new Notice("Enter how often: a number of days, or for example 2w or 3m.");
				return;
			}
		}
		// Unchanged stays untouched, so a written "2w" is not rewritten as 14.
		const before = this.contact.ownFrequency ? this.contact.frequency : null;
		this.saving = true;
		try {
			await this.plugin.editContact(this.contact, name, days === before ? undefined : days);
			new Notice(`Saved: ${name.trim()}.`);
			this.close();
		} catch (error) {
			console.error("Keep in touch: could not edit", error);
			new Notice(`Keep in touch: could not update ${this.contact.name}. Nothing was changed.`);
		} finally {
			this.saving = false;
		}
	}
}

/** Today's birthdays and other anniversaries, shown once a day. */
export class AnniversaryModal extends Modal {
	constructor(
		app: App,
		private readonly plugin: KeepInTouch,
		private readonly occasions: Occasion[],
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("kit-modal", "kit-reminder");
		const count = this.occasions.length;
		this.setTitle(count === 1 ? "An anniversary today" : `${count} anniversaries today`);
		const snapshot = this.plugin.snapshot();
		const today = dateKey(new Date());
		const list = this.contentEl.createDiv({ cls: "kit-reminder-list" });
		for (const o of this.occasions) {
			const row = list.createDiv({ cls: ["kit-reminder-row", kindClass(o.label)] });
			setIcon(row.createSpan({ cls: "kit-reminder-icon", attr: { "aria-hidden": "true" } }), o.label === BIRTHDAY ? "cake" : "party-popper");
			const text = row.createDiv({ cls: "kit-reminder-text" });
			text.createDiv({ cls: "kit-reminder-name", text: o.contact.name });
			const years = describeYears(o);
			text.createDiv({ cls: "kit-reminder-meta", text: `${o.label}${years ? ` · ${years}` : ""}` });
			// Gift and card while still open, then a wide Congratulate, as in the Today bar.
			const record = snapshot.anniversaries.get(occasionKey(o.contact.path, o.label, o.date));
			const acts = row.createDiv({ cls: "kit-acts" });
			for (const action of actionsFor(o.contact, o.label)) {
				if (record?.done[action] !== undefined) continue;
				const info = ACTION_INFO[action];
				const congratulate = action === "congratulate";
				const button = acts.createEl("button", {
					cls: [
						"kit-act",
						"clickable-icon",
						`is-${actionState(o.date, action, today)}`,
						...(congratulate ? ["kit-act-congratulate", "is-wide"] : []),
					],
					attr: { "aria-label": `${info.label}: ${o.contact.name}` },
				});
				setIcon(button.createSpan({ cls: "kit-act-icon", attr: { "aria-hidden": "true" } }), info.icon);
				if (congratulate) button.createSpan({ cls: "kit-act-label", text: "Congratulate" });
				button.addEventListener("click", () => {
					this.close();
					this.plugin.openAction(o, action);
				});
			}
		}
		const footer = this.contentEl.createDiv({ cls: "kit-modal-footer" });
		const later = footer.createEl("button", { cls: "kit-snooze", text: "Snooze" });
		setIcon(later.createSpan({ cls: "kit-snooze-icon", attr: { "aria-hidden": "true" } }), "alarm-clock");
		later.prepend(later.lastElementChild as HTMLElement);
		later.addEventListener("click", (event) => {
			// The same click must not reach the document, or it closes the menu at once.
			event.stopPropagation();
			const menu = new Menu();
			for (const [label, minutes] of [["15 minutes", 15], ["1 hour", 60], ["3 hours", 180]] as const) {
				menu.addItem((item) =>
					item.setTitle(label).onClick(() => {
						this.plugin.snoozeAnniversaries(minutes);
						new Notice(`Anniversary reminder snoozed for ${label}.`);
						this.close();
					}),
				);
			}
			menu.showAtMouseEvent(event);
		});
		const open = footer.createEl("button", { text: "Open dashboard" });
		open.addEventListener("click", () => {
			this.close();
			void this.plugin.openDashboard();
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** One anniversary action (gift, card, congratulate): an optional note, and for congratulating how. */
export class ActionModal extends Modal {
	private channel: Channel | null = null;
	private note = "";
	private saving = false;

	constructor(
		app: App,
		private readonly plugin: KeepInTouch,
		private readonly occasion: Occasion,
		private readonly action: AnniversaryAction,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("kit-modal");
		const { contact, label, date } = this.occasion;
		const info = ACTION_INFO[this.action];
		this.setTitle(
			this.action === "gift" ? `Gift for ${contact.name}` : this.action === "card" ? `Card for ${contact.name}` : `Congratulate ${contact.name}`,
		);
		const { contentEl } = this;
		contentEl.createDiv({ cls: "kit-action-meta", text: `${label} · ${longDate(date)}` });
		const congratulating = this.action === "congratulate";
		if (congratulating) {
			contentEl.createDiv({ cls: "kit-section", text: "How" });
			const grid = contentEl.createDiv({ cls: "kit-choices" });
			const buttons = new Map<Channel, HTMLButtonElement>();
			for (const channel of CHANNELS) {
				const c = CHANNEL_INFO[channel];
				const button = grid.createEl("button", { cls: "kit-choice", attr: { "aria-pressed": "false" } });
				setIcon(button.createSpan({ cls: "kit-choice-icon", attr: { "aria-hidden": "true" } }), c.icon);
				button.createSpan({ text: c.label });
				button.addEventListener("click", () => {
					this.channel = channel;
					for (const [k, b] of buttons) {
						b.toggleClass("is-selected", k === channel);
						b.setAttr("aria-pressed", String(k === channel));
					}
				});
				buttons.set(channel, button);
			}
		}
		const note = contentEl.createEl("textarea", {
			cls: "kit-note",
			attr: { placeholder: info.prompt, rows: "3" },
		});
		note.addEventListener("input", () => (this.note = note.value));
		window.setTimeout(() => note.focus(), 0);
		this.modalEl.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" || event.shiftKey || event.altKey || event.repeat || event.isComposing) return;
			if (Platform.isMobile && event.target === note) return;
			if ((event.target as HTMLElement | null)?.tagName === "BUTTON") return;
			event.preventDefault();
			void this.save();
		});
		const footer = contentEl.createDiv({ cls: "kit-modal-footer" });
		const save = footer.createEl("button", { cls: "mod-cta", text: info.done });
		save.addEventListener("click", () => void this.save());
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async save(): Promise<void> {
		if (this.saving) return;
		if (this.action === "congratulate" && !this.channel) {
			new Notice("Choose how you congratulated.");
			return;
		}
		this.saving = true;
		const name = this.occasion.contact.name;
		try {
			await this.plugin.doAction(this.occasion, this.action, this.note, this.channel);
			new Notice(`${ACTION_INFO[this.action].done}: ${name}`);
			this.close();
		} catch (error) {
			console.error("Keep in touch: could not save the action", error);
			new Notice(saveFailure(name, error));
		} finally {
			this.saving = false;
		}
	}
}
