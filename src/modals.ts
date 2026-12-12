import {
	FuzzySuggestModal,
	Modal,
	Notice,
	Setting,
	setIcon,
	type App,
} from "obsidian";
import {
	CHANNEL_INFO,
	CHANNELS,
	dateKey,
	describeFrequency,
	FREQUENCY_CHOICES,
	isDateKey,
	parseFrequency,
	BIRTHDAY,
	colourIndex,
	describeYears,
	type Occasion,
	type Channel,
	type Contact,
} from "./contacts.ts";
import type KeepInTouch from "./main.ts";
import { saveFailure } from "./errors.ts";

/** Pick a contact by name or alias. */
export class ContactSuggest extends FuzzySuggestModal<Contact> {
	constructor(
		app: App,
		private readonly contacts: Contact[],
		private readonly then: (contact: Contact) => void,
	) {
		super(app);
		this.setPlaceholder("Who did you talk to?");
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
	private note = "";
	private saving = false;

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
		new Setting(contentEl).setName("Day").addText((text) => {
			text.inputEl.type = "date";
			text.inputEl.max = today;
			text.setValue(this.date).onChange((value) => (this.date = value));
		});
		const note = contentEl.createEl("textarea", {
			cls: "kit-note",
			attr: { placeholder: "What did you talk about? (optional)", rows: "4" },
		});
		note.addEventListener("input", () => (this.note = note.value));
		note.addEventListener("keydown", (event) => {
			if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				void this.save();
			}
		});

		const footer = contentEl.createDiv({ cls: "kit-modal-footer" });
		const save = footer.createEl("button", { cls: "mod-cta", text: "Save" });
		save.disabled = true;
		save.addEventListener("click", () => void this.save());
	}

	onClose(): void {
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
		this.saving = true;
		try {
			await this.plugin.logContact(
				this.contact,
				this.channel,
				this.date,
				this.note,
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
		const list = this.contentEl.createDiv({ cls: "kit-reminder-list" });
		for (const o of this.occasions) {
			const row = list.createDiv({ cls: ["kit-reminder-row", o.label === BIRTHDAY ? "kit-kind-birthday" : `kit-kind-${colourIndex(o.label, 5)}`] });
			setIcon(row.createSpan({ cls: "kit-reminder-icon", attr: { "aria-hidden": "true" } }), o.label === BIRTHDAY ? "cake" : "party-popper");
			const text = row.createDiv({ cls: "kit-reminder-text" });
			text.createDiv({ cls: "kit-reminder-name", text: o.contact.name });
			const years = describeYears(o);
			text.createDiv({ cls: "kit-reminder-meta", text: `${o.label}${years ? ` · ${years}` : ""}` });
			const done = row.createEl("button", { cls: "mod-cta", text: "Congratulated" });
			done.addEventListener("click", () => {
				this.close();
				this.plugin.openLog(o.contact);
			});
		}
		const footer = this.contentEl.createDiv({ cls: "kit-modal-footer" });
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
