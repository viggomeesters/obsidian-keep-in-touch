import {
	PluginSettingTab,
	Setting,
	type App,
	type SettingDefinitionItem,
} from "obsidian";
import {
	cleanFolder,
	DEFAULT_SETTINGS,
	DEFAULT_ENTRY,
	DEFAULT_ENTRY_DAY,
	parseFrequency,
	parseProperties,
	propertyNameError,
	type PropertyNames,
} from "./contacts.ts";
import type KeepInTouch from "./main.ts";

const FOLDER_DESC =
	"One note per person in this folder (People/Ann.md), or a folder per person with a note of the same name (People/ann/ann.md).";
const DEFAULT_FREQ_DESC =
	"Days between contacts for people without their own frequency. Leave empty to follow only people you set a frequency for.";
const SNOOZE_DESC = "How many days Later puts someone on hold: grey on the People wall and not counted in Contact now.";
const BIRTHDAY_DESC = "How many days ahead the birthdays section looks.";
const EXTRA_DESC =
	"One key: value per line, added to every contact note the plugin writes (the notes Contact had creates, not the person's own note). For vault rules, for example type: event. Leave empty if you do not need it.";

const ANNIVERSARY_TEMPLATE_DESC =
	"Path of a note to use for each anniversary note (gift, card, congratulate) instead of the built-in one. Placeholders: {{date}} (the anniversary), {{title}}, {{name}}, {{contact}}, {{contactPath}}, {{anniversary}}, {{years}}, {{folder}}, {{folderUrl}}.";
const ENTRY_DAY_DESC =
	"Added once per day before that day's entries; empty for none. Placeholders: {{date}}, {{date:D MMMM YYYY}}, {{date:D MMMM YYYY|nl}}.";
const ENTRY_DESC =
	"Added to the anniversary note for each action. Placeholders: {{date}}, {{time}}, {{action}}, {{note}}, {{noteQuote}}, {{name}}, {{contact}}, {{anniversary}}, {{channelLabel}}. A line holding only {{note}} or {{noteQuote}} is left out when you typed nothing.";
const TEMPLATE_DESC =
	"Path of a note to use for each contact note instead of the built-in one. Placeholders: {{date}}, {{time}}, {{title}}, {{name}}, {{contact}}, {{contactPath}}, {{channel}}, {{channelLabel}}, {{note}}, {{folder}}, {{folderUrl}}. Leave empty for the built-in note.";

const REMINDER_DESC = "On the day of a birthday or other anniversary, show a pop-up when Obsidian opens, once a day on this device.";

const PROPERTY_ROWS: {
	key: keyof PropertyNames;
	name: string;
	desc: string;
}[] = [
	{
		key: "lastContact",
		name: "Last contact",
		desc: "Date of the latest contact, on the person's note.",
	},
	{
		key: "frequency",
		name: "Frequency",
		desc: "Days between contacts, on the person's note (also 2w, 3m, 1y).",
	},
	{
		key: "birthday",
		name: "Birthday",
		desc: "YYYY-MM-DD, or MM-DD when the year is unknown.",
	},
	{
		key: "anniversaries",
		name: "Anniversaries",
		desc: "Other yearly dates, as a list: 2015-06-20 Wedding, or 06-20 Wedding without the year.",
	},
	{
		key: "photo",
		name: "Photo",
		desc: "A picture in the vault for the person's avatar, as a link ([[ann.jpg]]) or a path. Without one the avatar shows initials.",
	},
	{
		key: "anniversarySkip",
		name: "Anniversary actions off",
		desc: "Set from an anniversary's menu: the actions that do not apply, as a list such as Birthday: card.",
	},
	{
		key: "snooze",
		name: "On hold until",
		desc: "Set by Later; the person is on hold until this date.",
	},
	{
		key: "interactionDate",
		name: "Contact date",
		desc: "The date on each logged contact note.",
	},
];

/**
 * Obsidian 1.13 and later render the tab from getSettingDefinitions(), which
 * also puts every setting in the settings search; older versions call display().
 * Both build each row with the same code.
 */
export class KeepInTouchSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: KeepInTouch,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "Contacts folder",
				desc: FOLDER_DESC,
				render: (s) => this.folderRow(s),
			},
			{
				name: "Default frequency",
				desc: DEFAULT_FREQ_DESC,
				render: (s) => this.defaultFrequencyRow(s),
			},
			{
				name: "Later",
				desc: SNOOZE_DESC,
				render: (s) => this.numberRow(s, "snoozeDays"),
			},
			{
				name: "Anniversary pop-up",
				desc: REMINDER_DESC,
				render: (s) => this.reminderRow(s),
			},
			{
				name: "Birthdays ahead",
				desc: BIRTHDAY_DESC,
				render: (s) => this.numberRow(s, "birthdayDays"),
			},
			{
				type: "group",
				heading: "Property names",
				items: PROPERTY_ROWS.map((row) => ({
					name: row.name,
					desc: row.desc,
					render: (s: Setting) => this.propertyRow(s, row.key),
				})),
			},
			{
				type: "group",
				heading: "Contact notes",
				items: [
					{
						name: "Extra properties",
						desc: EXTRA_DESC,
						render: (s) => this.extraRow(s),
					},
					{
						name: "Template",
						desc: TEMPLATE_DESC,
						render: (s) => this.templateRow(s),
					},
				],
			},
			{
				type: "group",
				heading: "Anniversary notes",
				items: [
					{ name: "Template", desc: ANNIVERSARY_TEMPLATE_DESC, render: (s) => this.anniversaryTemplateRow(s) },
					{ name: "Day heading", desc: ENTRY_DAY_DESC, render: (s) => this.entryRow(s, "entryDay") },
					{ name: "Entry", desc: ENTRY_DESC, render: (s) => this.entryRow(s, "entry") },
				],
			},
		];
	}

	/** Before Obsidian 1.13 only. */
	display(): void {
		const el = this.containerEl;
		el.empty();
		this.folderRow(
			new Setting(el).setName("Contacts folder").setDesc(FOLDER_DESC),
		);
		this.defaultFrequencyRow(
			new Setting(el).setName("Default frequency").setDesc(DEFAULT_FREQ_DESC),
		);
		this.numberRow(
			new Setting(el).setName("Later").setDesc(SNOOZE_DESC),
			"snoozeDays",
		);
		this.reminderRow(new Setting(el).setName("Anniversary pop-up").setDesc(REMINDER_DESC));
		this.numberRow(
			new Setting(el).setName("Birthdays ahead").setDesc(BIRTHDAY_DESC),
			"birthdayDays",
		);
		new Setting(el).setName("Property names").setHeading();
		for (const row of PROPERTY_ROWS)
			this.propertyRow(
				new Setting(el).setName(row.name).setDesc(row.desc),
				row.key,
			);
		new Setting(el).setName("Contact notes").setHeading();
		this.extraRow(
			new Setting(el).setName("Extra properties").setDesc(EXTRA_DESC),
		);
		this.templateRow(new Setting(el).setName("Template").setDesc(TEMPLATE_DESC));
		new Setting(el).setName("Anniversary notes").setHeading();
		this.anniversaryTemplateRow(new Setting(el).setName("Template").setDesc(ANNIVERSARY_TEMPLATE_DESC));
		this.entryRow(new Setting(el).setName("Day heading").setDesc(ENTRY_DAY_DESC), "entryDay");
		this.entryRow(new Setting(el).setName("Entry").setDesc(ENTRY_DESC), "entry");
	}

	private anniversaryTemplateRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addText((text) =>
			text
				.setPlaceholder("Templates/Anniversary.md")
				.setValue(settings.anniversaryTemplate)
				.onChange(async (value) => {
					settings.anniversaryTemplate = cleanFolder(value);
					await this.plugin.saveSettings();
				}),
		);
	}

	private entryRow(s: Setting, key: "entryDay" | "entry"): void {
		const settings = this.plugin.settings;
		s.addTextArea((text) => {
			text
				.setPlaceholder(key === "entry" ? DEFAULT_ENTRY : DEFAULT_ENTRY_DAY)
				.setValue(settings[key])
				.onChange(async (value) => {
					settings[key] = key === "entry" && !value.trim() ? DEFAULT_ENTRY : value;
					await this.plugin.saveSettings();
				});
			text.inputEl.rows = key === "entry" ? 5 : 2;
			text.inputEl.addClass("kit-entry-setting");
		});
	}

	private reminderRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addToggle((toggle) =>
			toggle.setValue(settings.anniversaryReminder).onChange(async (value) => {
				settings.anniversaryReminder = value;
				await this.plugin.saveSettings();
			}),
		);
	}

	private templateRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addText((text) =>
			text
				.setPlaceholder("Templates/Contact.md")
				.setValue(settings.template)
				.onChange(async (value) => {
					settings.template = cleanFolder(value);
					await this.plugin.saveSettings();
				}),
		);
	}

	private folderRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addText((text) =>
			text
				.setPlaceholder(DEFAULT_SETTINGS.folder)
				.setValue(settings.folder)
				.onChange(async (value) => {
					settings.folder = cleanFolder(value) || DEFAULT_SETTINGS.folder;
					await this.plugin.saveSettings();
				}),
		);
	}

	private defaultFrequencyRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addText((text) =>
			text
				.setPlaceholder("Days")
				.setValue(
					settings.defaultFrequency ? String(settings.defaultFrequency) : "",
				)
				.onChange(async (value) => {
					settings.defaultFrequency = value.trim()
						? (parseFrequency(value) ?? 0)
						: 0;
					await this.plugin.saveSettings();
				}),
		);
	}

	private numberRow(s: Setting, key: "snoozeDays" | "birthdayDays"): void {
		const settings = this.plugin.settings;
		s.addText((text) => {
			text.inputEl.type = "number";
			text.inputEl.min = "1";
			text
				.setPlaceholder(String(DEFAULT_SETTINGS[key]))
				.setValue(String(settings[key]))
				.onChange(async (value) => {
					const n = Number(value);
					settings[key] =
						Number.isInteger(n) && n >= 1 && n <= 366
							? n
							: DEFAULT_SETTINGS[key];
					await this.plugin.saveSettings();
				});
		});
	}

	private propertyRow(s: Setting, key: keyof PropertyNames): void {
		const properties = this.plugin.settings.properties;
		s.addText((text) =>
			text
				.setPlaceholder(DEFAULT_SETTINGS.properties[key])
				.setValue(properties[key])
				.onChange(async (value) => {
					const clean = value.trim();
					const error = clean ? propertyNameError(key, clean, properties) : null;
					if (error) {
						text.inputEl.setCustomValidity(error);
						text.inputEl.reportValidity();
						return;
					}
					text.inputEl.setCustomValidity("");
					properties[key] = clean || DEFAULT_SETTINGS.properties[key];
					await this.plugin.saveSettings();
				}),
		);
	}

	private extraRow(s: Setting): void {
		const settings = this.plugin.settings;
		s.addTextArea((text) =>
			text
				.setPlaceholder("type: event\ncategory: contact")
				.setValue(
					Object.entries(settings.extraProperties)
						.map(([k, v]) => `${k}: ${v}`)
						.join("\n"),
				)
				.onChange(async (value) => {
					settings.extraProperties = parseProperties(value);
					await this.plugin.saveSettings();
				}),
		);
	}
}
