// The rules of Keep in Touch, with made-up people only.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	addDays,
	daysBetween,
	DEFAULT_SETTINGS,
	describeFrequency,
	dueOf,
	findContact,
	interactionFolder,
	interactionName,
	interactionNote,
	isContactPath,
	isDateKey,
	needingContact,
	nextBirthday,
	normalizeSettings,
	parseBirthday,
	parseFrequency,
	parseProperties,
	parseUri,
	fillTemplate,
	quoteLines,
	isClockTime,
	todaysOccasions,
	peopleWall,
	healthOf,
	nameProperty,
	shortDays,
	shortFrequency,
	ownChanges,
	setProperties,
	fileUrl,
	completeInteraction,
	clockTime,
	parseAnniversaries,
	photoOf,
	occasionsInMonth,
	upcomingOccasions,
	describeYears,
	monthDays,
	shiftMonth,
	weekdayOf,
	initials,
	colourIndex,
	progressOf,
	propertyNameError,
	readDate,
	recordContact,
	relativeDays,
	setFrequency,
	slugify,
	snooze,
	summarize,
	summaryOf,
	toContact,
	upcomingBirthdays,
	yamlValue,
	actionsFor,
	actionDeadline,
	actionState,
	reminderOn,
	toggleSkip,
	readDone,
	anniversaryName,
	occasionKey,
	anniversaryNote,
	completeAnniversary,
	appendEntry,
	markEmptyNoteLines,
	type Contact,
	type Frontmatter,
} from "../src/contacts.ts";

const S = DEFAULT_SETTINGS;
const TODAY = "2026-03-14";

function contact(over: Partial<Contact>): Contact {
	return {
		path: "People/ann.md",
		slug: "ann",
		name: "Ann",
		aliases: [],
		lastContact: null,
		frequency: null,
		ownFrequency: false,
		birthday: null,
		snoozedUntil: null,
		anniversaries: [],
		photo: null,
		skip: [],
		...over,
	};
}

test("dates", () => {
	assert.ok(isDateKey("2024-02-29"));
	assert.ok(!isDateKey("2026-02-29"));
	assert.equal(addDays("2026-12-31", 1), "2027-01-01");
	assert.equal(daysBetween("2026-03-01", "2026-03-14"), 13);
	assert.equal(readDate("2026-03-14T10:00"), "2026-03-14");
	assert.equal(readDate("14-03-2026"), null);
	assert.equal(readDate(42), null);
	assert.equal(relativeDays(0), "today");
	assert.equal(relativeDays(-1), "yesterday");
	assert.equal(relativeDays(-5), "5 days ago");
	assert.equal(relativeDays(3), "in 3 days");
});

test("frequency", () => {
	assert.equal(parseFrequency(30), 30);
	assert.equal(parseFrequency("14"), 14);
	assert.equal(parseFrequency("2w"), 14);
	assert.equal(parseFrequency("3 months"), 90);
	assert.equal(parseFrequency("1 year"), 365);
	assert.equal(parseFrequency("1mo"), 30);
	assert.equal(parseFrequency("0"), null);
	assert.equal(parseFrequency("-3"), null);
	assert.equal(parseFrequency("often"), null);
	assert.equal(parseFrequency("5 minutes"), null);
	assert.equal(describeFrequency(7), "every week");
	assert.equal(describeFrequency(14), "every 2 weeks");
	assert.equal(describeFrequency(90), "every 3 months");
	assert.equal(describeFrequency(365), "every year");
	assert.equal(describeFrequency(10), "every 10 days");
});

test("birthdays", () => {
	assert.deepEqual(parseBirthday("1990-07-02"), {
		year: 1990,
		month: 7,
		day: 2,
	});
	assert.deepEqual(parseBirthday("04-22"), { year: null, month: 4, day: 22 });
	assert.deepEqual(parseBirthday("--12-03"), { year: null, month: 12, day: 3 });
	assert.deepEqual(parseBirthday("02-29"), { year: null, month: 2, day: 29 });
	assert.equal(parseBirthday("13-01"), null);
	assert.equal(parseBirthday("1990-02-30"), null);
	assert.equal(parseBirthday(""), null);

	const born = { year: 1990, month: 3, day: 20 };
	assert.deepEqual(nextBirthday(born, TODAY), {
		date: "2026-03-20",
		age: 36,
		inDays: 6,
	});
	assert.deepEqual(nextBirthday(born, "2026-03-20"), {
		date: "2026-03-20",
		age: 36,
		inDays: 0,
	});
	assert.deepEqual(nextBirthday(born, "2026-03-21"), {
		date: "2027-03-20",
		age: 37,
		inDays: 364,
	});
	// 29 February in a common year falls on the 28th.
	assert.equal(
		nextBirthday({ year: null, month: 2, day: 29 }, "2026-01-01").date,
		"2026-02-28",
	);
	assert.equal(
		nextBirthday({ year: null, month: 2, day: 29 }, "2028-01-01").date,
		"2028-02-29",
	);
});

test("contact paths", () => {
	assert.ok(isContactPath("People/Ann.md", "People"));
	assert.ok(isContactPath("People/ann/ann.md", "People"));
	assert.ok(isContactPath("contacts/people/ann/ann.md", "contacts/people/"));
	assert.ok(
		!isContactPath("People/People.md", "People"),
		"the folder's own folder note",
	);
	assert.ok(!isContactPath("contacts/people/people.md", "contacts/people"));
	assert.ok(!isContactPath("People/ann/notes.md", "People"));
	assert.ok(
		!isContactPath(
			"People/ann/20260314-contact-ann/20260314-contact-ann.md",
			"People",
		),
	);
	assert.ok(!isContactPath("People/20260314-meeting.md", "People"));
	assert.ok(!isContactPath("Other/ann.md", "People"));
	assert.ok(!isContactPath("Peoplex/ann.md", "People"));
	assert.ok(!isContactPath("People/ann.canvas", "People"));
});

test("a contact from its properties", () => {
	const fm: Frontmatter = {
		name: "Ann de Vries",
		aliases: ["Annie"],
		last_contact: "2026-02-01",
		contact_frequency: "2w",
		birthday: "04-22",
	};
	const c = toContact("People/ann/ann.md", fm, S, "2026-03-01");
	assert.equal(c.name, "Ann de Vries");
	assert.equal(c.slug, "ann");
	assert.deepEqual(c.aliases, ["Annie"]);
	assert.equal(
		c.lastContact,
		"2026-03-01",
		"a later interaction note wins over the property",
	);
	assert.equal(c.frequency, 14);
	assert.ok(c.ownFrequency);
	assert.deepEqual(c.birthday, { year: null, month: 4, day: 22 });

	const bare = toContact("People/Bob.md", {}, S, null);
	assert.equal(bare.name, "Bob");
	assert.equal(bare.lastContact, null);
	assert.equal(bare.frequency, null);

	const followedByDefault = toContact(
		"People/Bob.md",
		{},
		{ ...S, defaultFrequency: 60 },
		null,
	);
	assert.equal(followedByDefault.frequency, 60);
	assert.ok(!followedByDefault.ownFrequency);

	const custom = {
		...S,
		properties: { ...S.properties, lastContact: "seen", frequency: "every" },
	};
	const c2 = toContact(
		"People/Cy.md",
		{ title: "Cy", seen: "2026-01-10", every: 30 },
		custom,
		null,
	);
	assert.equal(c2.name, "Cy");
	assert.equal(c2.lastContact, "2026-01-10");
	assert.equal(c2.frequency, 30);
});

test("when contact is due", () => {
	assert.equal(dueOf(contact({}), TODAY).state, "unfollowed");
	assert.deepEqual(dueOf(contact({ frequency: 30 }), TODAY), {
		state: "due",
		date: null,
		inDays: null,
	});
	assert.deepEqual(
		dueOf(contact({ frequency: 30, lastContact: "2026-02-01" }), TODAY),
		{ state: "overdue", date: "2026-03-03", inDays: -11 },
	);
	assert.equal(
		dueOf(contact({ frequency: 30, lastContact: "2026-02-12" }), TODAY).state,
		"due",
	);
	assert.equal(
		dueOf(contact({ frequency: 30, lastContact: "2026-02-18" }), TODAY).state,
		"upcoming",
	);
	assert.equal(
		dueOf(contact({ frequency: 30, lastContact: "2026-03-10" }), TODAY).state,
		"ok",
	);
	assert.equal(
		dueOf(
			contact({
				frequency: 30,
				lastContact: "2026-02-01",
				snoozedUntil: "2026-03-20",
			}),
			TODAY,
		).state,
		"snoozed",
	);
	assert.equal(
		dueOf(
			contact({
				frequency: 30,
				lastContact: "2026-02-01",
				snoozedUntil: TODAY,
			}),
			TODAY,
		).state,
		"overdue",
		"a snooze ends on its day",
	);
});

test("contact needed: most urgent first, nothing that is fine", () => {
	const list = [
		contact({
			path: "a.md",
			name: "Soon",
			frequency: 30,
			lastContact: "2026-02-18",
		}),
		contact({
			path: "b.md",
			name: "Late",
			frequency: 30,
			lastContact: "2026-01-01",
		}),
		contact({ path: "c.md", name: "Never", frequency: 30 }),
		contact({
			path: "d.md",
			name: "Fine",
			frequency: 30,
			lastContact: "2026-03-10",
		}),
		contact({ path: "e.md", name: "Unfollowed", lastContact: "2020-01-01" }),
	];
	assert.deepEqual(
		needingContact(list, TODAY).map((r) => r.contact.name),
		["Never", "Late", "Soon"],
	);
	assert.deepEqual(summarize(list, TODAY, 30), {
		overdue: 2,
		thisWeek: 1,
		birthdays: 0,
		followed: 4,
	});
});

test("upcoming birthdays", () => {
	const list = [
		contact({ name: "Later", birthday: { year: null, month: 5, day: 1 } }),
		contact({ name: "Today", birthday: { year: 2000, month: 3, day: 14 } }),
		contact({ name: "Soon", birthday: { year: null, month: 3, day: 30 } }),
		contact({ name: "Past", birthday: { year: null, month: 3, day: 1 } }),
	];
	const rows = upcomingBirthdays(list, TODAY, 30);
	assert.deepEqual(
		rows.map((r) => [r.contact.name, r.inDays, r.age]),
		[
			["Today", 0, 26],
			["Soon", 16, null],
		],
	);
});

test("recording a contact", () => {
	const fm: Frontmatter = {
		last_contact: "2026-03-01",
		contact_snooze_until: "2026-03-20",
		other: "kept",
	};
	recordContact(fm, "2026-02-01", S);
	assert.equal(
		fm.last_contact,
		"2026-03-01",
		"an earlier date never moves the last contact back",
	);
	assert.equal(
		fm.contact_snooze_until,
		undefined,
		"a snooze is no longer needed",
	);
	recordContact(fm, TODAY, S);
	assert.equal(fm.last_contact, TODAY);
	assert.equal(fm.other, "kept");

	const fresh: Frontmatter = {};
	recordContact(fresh, TODAY, S);
	assert.deepEqual({ ...fresh }, { last_contact: TODAY });

	setFrequency(fresh, 14, S);
	assert.equal(fresh.contact_frequency, 14);
	setFrequency(fresh, null, S);
	assert.ok(!("contact_frequency" in fresh));

	assert.equal(snooze(fresh, TODAY, S), "2026-03-21");
	assert.equal(fresh.contact_snooze_until, "2026-03-21");
});

test("interaction notes", () => {
	assert.equal(slugify("Ann-Sophie de Vriés"), "ann-sophie-de-vries");
	assert.equal(slugify("!!!"), "contact");
	assert.equal(interactionFolder("People/ann/ann.md"), "People/ann");
	assert.equal(
		interactionFolder("People/Ann de Vries.md"),
		"People/ann-de-vries",
	);
	const taken = new Set(["20260314-contact-ann", "20260314-contact-ann-2"]);
	assert.equal(
		interactionName(TODAY, "ann", (n) => taken.has(n)),
		"20260314-contact-ann-3",
	);
	assert.equal(
		interactionName(TODAY, "Bob", () => false),
		"20260314-contact-bob",
	);

	const note = interactionNote({
		date: TODAY,
		channel: "call",
		link: "[[ann]]",
		name: "Ann",
		note: "Talked about the move.\n\nCall again in May.",
		settings: {
			...S,
			extraProperties: {
				type: "event",
				category: "contact",
				channel: "ignored",
			},
		},
	});
	assert.equal(
		note,
		'---\ntype: event\ncategory: contact\ndate: 2026-03-14\ncontact: "[[ann]]"\nchannel: call\n---\n\n# Call with Ann\n\nTalked about the move.\n\nCall again in May.\n',
	);
	assert.equal(summaryOf(note), "Talked about the move.");
	assert.equal(summaryOf("---\na: 1\n---\n# Title\n"), "");
	assert.equal(yamlValue("event"), "event");
	assert.equal(yamlValue("yes"), '"yes"');
	assert.equal(yamlValue("12"), '"12"');
	assert.equal(yamlValue("a: b"), '"a: b"');
});

test("finding a contact", () => {
	const list = [
		contact({
			path: "People/ann/ann.md",
			slug: "ann",
			name: "Ann de Vries",
			aliases: ["Annie"],
		}),
		contact({ path: "People/Bob.md", slug: "Bob", name: "Bob" }),
		contact({ path: "People/bob-2.md", slug: "bob-2", name: "Bob" }),
	];
	assert.equal(findContact(list, "ann")?.slug, "ann");
	assert.equal(findContact(list, "ANNIE")?.slug, "ann");
	assert.equal(findContact(list, "ann-de-vries")?.slug, "ann");
	assert.equal(findContact(list, "People/ann/ann")?.slug, "ann");
	assert.equal(
		findContact(list, "bob")?.slug,
		"Bob",
		"an exact file name wins",
	);
	assert.equal(findContact(list, "nobody"), null);
	assert.equal(findContact(list, " "), null);
});

test("links", () => {
	assert.deepEqual(parseUri({}, TODAY), { kind: "dashboard" });
	assert.deepEqual(parseUri({ contact: "ann" }, TODAY), {
		kind: "open",
		contact: "ann",
	});
	assert.deepEqual(
		parseUri({ contact: "ann", channel: "Call", note: "hi" }, TODAY),
		{ kind: "log", contact: "ann", channel: "call", date: TODAY, note: "hi" },
	);
	assert.equal(
		parseUri({ contact: "ann", channel: "fax" }, TODAY).kind,
		"error",
	);
	assert.equal(
		parseUri({ contact: "ann", channel: "chat", date: "2026-03-15" }, TODAY)
			.kind,
		"error",
	);
	assert.equal(
		parseUri({ contact: "ann", channel: "chat", date: "yesterday" }, TODAY)
			.kind,
		"error",
	);
});

test("settings", () => {
	assert.deepEqual(normalizeSettings(undefined), S);
	const s = normalizeSettings({
		folder: "/contacts/people/",
		defaultFrequency: "45",
		snoozeDays: 0,
		birthdayDays: "x",
		properties: { lastContact: " seen ", birthday: "bad key!" },
		extraProperties: { type: "event", "bad key": "x", n: 3 },
	});
	assert.equal(s.folder, "contacts/people");
	assert.equal(s.defaultFrequency, 45);
	assert.equal(s.snoozeDays, 7);
	assert.equal(s.birthdayDays, 30);
	assert.equal(s.properties.lastContact, "seen");
	assert.equal(s.properties.birthday, "birthday");
	assert.deepEqual(s.extraProperties, { type: "event" });
	assert.deepEqual(
		parseProperties(
			"type: event\nnot a line\nbad key: x\nempty:\nsource: keep-in-touch",
		),
		{ type: "event", source: "keep-in-touch" },
	);
});

test("property names", () => {
	const p = S.properties;
	assert.equal(propertyNameError("lastContact", "seen", p), null);
	assert.ok(propertyNameError("lastContact", "bad key", p));
	assert.ok(propertyNameError("snooze", "last_contact", p), "two properties on the person's note");
	assert.ok(propertyNameError("interactionDate", "contact", p));
	assert.ok(propertyNameError("interactionDate", "channel", p));
	assert.equal(propertyNameError("interactionDate", "last_contact", p), null, "contact notes are other notes");
	assert.equal(normalizeSettings({ properties: { snooze: "last_contact", interactionDate: "channel" } }).properties.snooze, "contact_snooze_until");
	assert.equal(normalizeSettings({ properties: { interactionDate: "channel" } }).properties.interactionDate, "date");
});

test("limits and case", () => {
	assert.equal(parseFrequency("100y"), null);
	assert.equal(normalizeSettings({ snoozeDays: 366 }).snoozeDays, 366);
	assert.ok(isContactPath("People/Ann/ann.md", "People"));
	assert.ok(!isContactPath("people/people.md", "People".toLowerCase()));
	assert.equal(interactionFolder("People/Ann/ann.md"), "People/Ann");
});

test("anniversaries", () => {
	assert.deepEqual(parseAnniversaries(["2015-06-20 Wedding", "03-02: Met", { date: "2010-01-05", label: "Adopted Pip" }, "nonsense", 4]), [
		{ year: 2015, month: 6, day: 20, label: "Wedding" },
		{ year: null, month: 3, day: 2, label: "Met" },
		{ year: 2010, month: 1, day: 5, label: "Adopted Pip" },
	]);
	assert.deepEqual(parseAnniversaries("2001-09-09"), [{ year: 2001, month: 9, day: 9, label: "Anniversary" }]);
	assert.deepEqual(parseAnniversaries(undefined), []);

	const c = toContact("People/ann/ann.md", { birthday: "1990-03-20", anniversaries: ["2015-03-20 Wedding", "2020-04-01 Moved"] }, S, null);
	assert.deepEqual(c.anniversaries.map((a) => a.label), ["Birthday", "Wedding", "Moved"]);

	const march = occasionsInMonth([c], "2026-03");
	assert.deepEqual([...march.keys()], ["2026-03-20"]);
	assert.deepEqual(march.get("2026-03-20")?.map((o) => [o.label, o.years]), [["Birthday", 36], ["Wedding", 11]]);
	assert.equal(occasionsInMonth([c], "2026-02").size, 0);

	assert.deepEqual(upcomingOccasions([c], TODAY, 30).map((o) => [o.label, o.inDays, o.years]), [["Birthday", 6, 36], ["Wedding", 6, 11], ["Moved", 18, 6]]);
	assert.equal(describeYears({ label: "Birthday", years: 36 }), "turns 36");
	assert.equal(describeYears({ label: "Wedding", years: 1 }), "1 year");
	assert.equal(describeYears({ label: "Met", years: null }), "");
});

test("calendar helpers", () => {
	assert.equal(monthDays("2026-02").length, 28);
	assert.equal(monthDays("2028-02").length, 29);
	assert.equal(shiftMonth("2026-12", 1), "2027-01");
	assert.equal(shiftMonth("2026-01", -1), "2025-12");
	assert.equal(weekdayOf("2026-12-14"), 0, "a Monday");
	assert.equal(weekdayOf("2026-12-13"), 6, "a Sunday");
});

test("faces", () => {
	assert.equal(initials("Ann de Vries"), "AV");
	assert.equal(initials("Mila"), "M");
	assert.equal(initials("  "), "?");
	assert.equal(initials("Émile Zola"), "ÉZ");
	assert.equal(colourIndex("Ann", 8), colourIndex("ann", 8));
	assert.ok(colourIndex("Ann", 8) < 8);
	assert.equal(photoOf("[[ann.jpg]]"), "ann.jpg");
	assert.equal(photoOf("![[faces/ann.png|80]]"), "faces/ann.png");
	assert.equal(photoOf("faces/ann.png"), "faces/ann.png");
	assert.equal(photoOf("https://example.com/ann.png"), null, "no network");
	assert.equal(photoOf(""), null);
	assert.equal(progressOf(contact({}), TODAY), null);
	assert.equal(progressOf(contact({ frequency: 30 }), TODAY), Infinity);
	assert.equal(progressOf(contact({ frequency: 10, lastContact: "2026-03-09" }), TODAY), 0.5);
	assert.equal(progressOf(contact({ frequency: 10, lastContact: "2026-02-22" }), TODAY), 2);
});

test("anniversary edge cases", () => {
	assert.deepEqual(parseAnniversaries(["2015-06-20T10:00 Wedding", "2015-06-20 - Met", "06-20: birthday"]), [
		{ year: 2015, month: 6, day: 20, label: "Wedding" },
		{ year: 2015, month: 6, day: 20, label: "Met" },
		{ year: null, month: 6, day: 20, label: "Birthday" },
	]);
	assert.deepEqual(parseAnniversaries([new Date("2015-06-20T00:00:00Z")]), [{ year: 2015, month: 6, day: 20, label: "Anniversary" }]);
	assert.equal(parseAnniversaries(["12-25-2020 Wedding"]).length, 0, "a US date is not read as 12-25 with label 2020");
	const future = toContact("People/a.md", { anniversaries: ["2027-06-20 Wedding"] }, S, null);
	assert.equal(occasionsInMonth([future], "2026-06").size, 0, "not before it happened");
	assert.equal(occasionsInMonth([future], "2027-06").size, 1);
	assert.equal(upcomingOccasions([future], "2026-06-01", 30).length, 0);
	const apple = toContact("People/b.md", { birthday: "1604-03-20", anniversaries: ["03-20 Birthday"] }, S, null);
	assert.equal(apple.birthday?.year, null, "Apple's year placeholder");
	assert.equal(apple.anniversaries.length, 1, "a list entry does not repeat the birthday");
	assert.equal(shiftMonth("0001-01", -1), "0000-12");
});

test("templates", () => {
	const values = {
		date: TODAY,
		time: "14:05",
		title: "Call with Ann",
		name: "Ann",
		contact: "[[ann]]",
		contactPath: "People/ann/ann",
		channel: "call",
		channelLabel: "Call",
		note: "Talked about the move.",
		noteQuote: "> Talked about the move.",
		folder: "People/ann/20260314-contact-ann",
		folderUrl: "file:///v/People/ann/20260314-contact-ann",
	};
	assert.equal(
		fillTemplate("---\nevent_date: {{date}}\ncontact: \"{{ contact }}\"\n---\n# {{title}}\n[Back]({{contactPath}}) {{unknown}}\n{{note}}", values),
		"---\nevent_date: 2026-03-14\ncontact: \"[[ann]]\"\n---\n# Call with Ann\n[Back](People/ann/ann) {{unknown}}\nTalked about the move.",
	);
	const fm: Frontmatter = { contact: "[[ann]]", type: "kept" };
	completeInteraction(fm, { date: TODAY, link: "[[other]]", channel: "chat", settings: { ...S, extraProperties: { type: "event", category: "contact" } } });
	assert.deepEqual({ ...fm }, { contact: "[[ann]]", type: "kept", category: "contact", date: TODAY, channel: "chat" });
	assert.equal(clockTime(new Date(2026, 0, 1, 9, 5)), "09:05");
	assert.equal(normalizeSettings({ template: "/Templates/Contact.md" }).template, "Templates/Contact.md");
});

test("templates keep valid YAML", () => {
	const values = {
		date: TODAY, time: "14:05", title: "Call with Ann: work", name: "#Bo", contact: "[[ann]]", contactPath: "People/ann/ann",
		channel: "call", channelLabel: "Call", note: 'Line one\nsays "hi"', noteQuote: "> x", folder: "People/a b", folderUrl: "file:///x",
	};
	const out = fillTemplate('---\ncreated: {{date}}\ntitle: {{title}}\nwho: {{name}}\ncontact: {{contact}}\nquoted: "{{note}}"\nsingle: \'{{name}}\'\n---\n# {{title}}\n{{note}}\n', values);
	assert.equal(
		out,
		'---\ncreated: 2026-03-14\ntitle: "Call with Ann: work"\nwho: "#Bo"\ncontact: "[[ann]]"\nquoted: "Line one\\nsays \\"hi\\""\nsingle: \'#Bo\'\n---\n# Call with Ann: work\nLine one\nsays "hi"\n',
	);
	assert.equal(fillTemplate("no properties {{date}}", values), "no properties 2026-03-14");

	const fm: Frontmatter = { event_date: TODAY, contact: ["ann"] };
	completeInteraction(fm, { date: TODAY, link: "[[ann]]", channel: "call", settings: S });
	assert.ok(!("date" in fm), "event_date already holds the date");
	assert.equal(fm.contact, "[[ann]]", "an unquoted link is replaced");

	assert.equal(fileUrl("/Users/me/My vault", "People/a#b"), "file:///Users/me/My%20vault/People/a%23b");
	assert.equal(fileUrl("C:\\Users\\me\\vault", "People"), "file:///C:/Users/me/vault/People");
});

test("only the plugin's own property lines change", () => {
	const note = "---\ncontact_kind: person\nlast_contact: '2026-11-11'\nmigration:\n  materialized_on: '2026-09-21'\nsnooze_like: x\ncontact_snooze_until: 2026-03-20\ntags:\n- a\n- b\n---\n\n# Ann\n";
	assert.equal(
		setProperties(note, { last_contact: "2026-12-12", contact_frequency: 14, contact_snooze_until: null }),
		"---\ncontact_kind: person\nlast_contact: '2026-12-12'\nmigration:\n  materialized_on: '2026-09-21'\nsnooze_like: x\ntags:\n- a\n- b\ncontact_frequency: 14\n---\n\n# Ann\n",
	);
	assert.equal(setProperties("# Bare\n", { last_contact: "2026-12-12" }), "---\nlast_contact: 2026-12-12\n---\n# Bare\n");
	assert.equal(setProperties("# Bare\n", { last_contact: null }), "# Bare\n");
	assert.equal(setProperties('---\r\nlast_contact: "2026-01-01"\r\n---\r\nx', { last_contact: "2026-02-02" }), '---\r\nlast_contact: "2026-02-02"\r\n---\r\nx');
	assert.equal(setProperties("---\nlast_contactx: 1\n---\n", { last_contact: "2026-02-02" }), "---\nlast_contactx: 1\nlast_contact: 2026-02-02\n---\n");

	const before: Frontmatter = { last_contact: "2026-11-11", contact_snooze_until: "2026-12-20", other: 1 };
	const after: Frontmatter = { ...before };
	recordContact(after, "2026-12-12", S);
	assert.deepEqual(ownChanges(before, after, S), { last_contact: "2026-12-12", contact_snooze_until: null });
	const same: Frontmatter = { ...before };
	recordContact(same, "2026-01-01", S);
	assert.deepEqual(ownChanges(before, same, S), { contact_snooze_until: null }, "an earlier day keeps the last contact");
});

test("own property lines: edge cases", () => {
	assert.equal(setProperties("---\nlast_contact: 2026-01-01\n--- \nbody", { last_contact: "2026-02-02" }), "---\nlast_contact: 2026-02-02\n--- \nbody");
	assert.equal(setProperties("\uFEFF---\nlast_contact: 2026-01-01\n---\nbody", { last_contact: "2026-02-02" }), "\uFEFF---\nlast_contact: 2026-02-02\n---\nbody");
	assert.equal(setProperties('---\n"last_contact": 2026-01-01\n---\n', { last_contact: "2026-02-02" }), '---\n"last_contact": 2026-02-02\n---\n');
	assert.equal(setProperties("---\nlast_contact : 2026-01-01\n---\n", { last_contact: "2026-02-02" }), "---\nlast_contact : 2026-02-02\n---\n");
	assert.equal(setProperties("---\na: 1\nlast_contact: x\n\n# people\ntags: [a]\n---\n", { last_contact: null }), "---\na: 1\n\n# people\ntags: [a]\n---\n");
	assert.equal(setProperties("---\nlast_contact: x\n\n\ny: 1\n---\n", { last_contact: "2026-02-02" }), "---\nlast_contact: 2026-02-02\n\n\ny: 1\n---\n");
	assert.equal(setProperties("---\nlast_contact:\n  - a\n\n  - b\ny: 1\n---\n", { last_contact: null }), "---\ny: 1\n---\n");
	assert.equal(setProperties("---\nlast_contact: 2026-01-01 # met Jan\n---\n", { last_contact: "2026-02-02" }), "---\nlast_contact: 2026-02-02 # met Jan\n---\n");
	assert.equal(setProperties("---\n---\n", { note: "123" }), '---\nnote: "123"\n---\n');
	assert.equal(setProperties("---\n---\n", { note: ".nan" }), '---\nnote: ".nan"\n---\n');
});

test("the people wall", () => {
	const list = [
		contact({ path: "a.md", name: "Week late", frequency: 7, lastContact: "2026-03-01" }),
		contact({ path: "b.md", name: "Long late", frequency: 30, lastContact: "2026-01-01" }),
		contact({ path: "c.md", name: "Never", frequency: 90 }),
		contact({ path: "d.md", name: "Fine", frequency: 14, lastContact: "2026-03-13" }),
		contact({ path: "e.md", name: "Soon", frequency: 14, lastContact: "2026-03-05" }),
		contact({ path: "f.md", name: "Birthday", anniversaries: [{ year: 1990, month: 3, day: 14, label: "Birthday" }] }),
		contact({ path: "g.md", name: "Done today", lastContact: TODAY, anniversaries: [{ year: null, month: 3, day: 14, label: "Wedding" }] }),
		contact({ path: "h.md", name: "Late with birthday", frequency: 7, lastContact: "2026-01-01", anniversaries: [{ year: null, month: 3, day: 14, label: "Birthday" }] }),
	];
	assert.deepEqual(peopleWall(list).map((c) => c.name), ["Late with birthday", "Week late", "Fine", "Soon", "Long late", "Never"]);
	assert.equal(healthOf(dueOf(list[3], TODAY)), "ok");
	assert.equal(healthOf(dueOf(list[4], TODAY)), "ok");
	assert.equal(healthOf(dueOf(list[0], TODAY)), "neglected");
	assert.equal(healthOf(dueOf(list[2], TODAY)), "neglected");
	const inDays = (days: number) => contact({ frequency: 7, lastContact: addDays(TODAY, days - 7) });
	assert.equal(healthOf(dueOf(inDays(2), TODAY)), "ok");
	assert.equal(healthOf(dueOf(inDays(1), TODAY)), "soon");
	assert.equal(healthOf(dueOf(inDays(0), TODAY)), "soon");
	assert.equal(healthOf(dueOf(inDays(-1), TODAY)), "neglected");
});

test("today's anniversaries", () => {
	const list = [
		contact({ name: "Ann", anniversaries: [{ year: 1990, month: 3, day: 14, label: "Birthday" }] }),
		contact({ name: "Bo", lastContact: TODAY, anniversaries: [{ year: null, month: 3, day: 14, label: "Birthday" }] }),
		contact({ name: "Cy", anniversaries: [{ year: null, month: 3, day: 15, label: "Birthday" }] }),
	];
	assert.deepEqual(todaysOccasions(list, TODAY).map((o) => [o.contact.name, o.years]), [["Ann", 36]]);
	assert.equal(normalizeSettings({}).anniversaryReminder, true);
	assert.equal(normalizeSettings({ anniversaryReminder: false }).anniversaryReminder, false);
});

test("short labels and the name property", () => {
	assert.deepEqual([0, 1, 9, 27, 28, 45, 90, 364, 400].map(shortDays), ["today", "1d", "9d", "27d", "4w", "6w", "3mo", "12mo", "1y"]);
	assert.equal(shortDays(-9), "9d");
	assert.deepEqual([7, 14, 30, 90, 180, 365, 730, 45].map(shortFrequency), ["1w", "2w", "1mo", "3mo", "6mo", "1y", "2y", "45d"]);
	assert.equal(nameProperty({ name: "Ann", title: "x" }), "name");
	assert.equal(nameProperty({ title: "Ann" }), "title");
	assert.equal(nameProperty({ name: " " }), "name");
	assert.equal(nameProperty({ title: { nl: "Directeur" } }), "name");
	assert.equal(nameProperty({}), "name");
	assert.equal(nameProperty({ name: ["A", "B"] }), null);
	assert.deepEqual(ownChanges({ title: "A", last_contact: "2026-01-01" }, { title: "B", last_contact: "2026-01-01" }, DEFAULT_SETTINGS, ["title"]), { title: "B" });
	assert.deepEqual(ownChanges({ title: "A" }, { title: "B" }, DEFAULT_SETTINGS), {});
});

test("bubble placeholders: quote lines, formatted dates and the time", () => {
	assert.equal(quoteLines("one\n\ntwo"), "> one\n>\n> two");
	const values = {
		date: TODAY, time: "09:30", title: "Chat with Ann", name: "Ann", contact: "[[ann]]", contactPath: "p/ann",
		channel: "chat", channelLabel: "Chat", note: "Hi", noteQuote: "> Hi", folder: "f", folderUrl: "file:///f",
	};
	const format = (date: string, f: string, locale: string | null) => `${date}|${f}|${locale ?? "-"}`;
	assert.equal(
		fillTemplate("> [!activity-day|{{date}}] {{date:D MMMM YYYY|nl}}\n{{noteQuote}}\n> *{{time}}* {{date:HH:mm}} {{name:x}}", values, format),
		`> [!activity-day|${TODAY}] ${TODAY}|D MMMM YYYY|nl\n> Hi\n> *09:30* ${TODAY}|HH:mm|- {{name:x}}`,
	);
	// Without a formatter a formatted date stays as written.
	assert.equal(fillTemplate("{{date:YYYY}}", values), "{{date:YYYY}}");
	assert.ok(isClockTime("23:59") && !isClockTime("24:00") && !isClockTime("9:05"));
	assert.match(interactionNote({ date: TODAY, time: "09:30", channel: "call", link: "[[ann]]", name: "Ann", note: "", settings: S }), /\ntime: "09:30"\n/);
});

test("the summary of a bubble note is its first message line", () => {
	const note = "---\na: 1\n---\n# Chat\n\n## Context\n\nChat met [[ann]] om 09:30.\n\n## Activity\n\n> [!activity-day|2026-12-12] 12 december 2026\n\n> [!activity-message|human] Viggo\n>\n> ![[shot.png]]\n> Talked about the move\n>\n> *09:30 · Viggo · Keep in touch*\n";
	assert.equal(summaryOf(note), "Talked about the move");
	assert.equal(summaryOf("> [!activity-message|human] V\n> **Moved** house\n>\n> *09:30 · V · K*\n"), "**Moved** house");
	assert.equal(summaryOf("# T\n\n> [!activity-message|human] V\n> *09:30 · V · K*\n\nPlain"), "Plain");
});

test("anniversary actions", () => {
	const ann = contact({ skip: ["birthday:  card", "Wedding: gift"] });
	assert.deepEqual(actionsFor(ann, "Birthday"), ["gift", "congratulate"]);
	assert.deepEqual(actionsFor(ann, "Wedding"), ["card", "congratulate"]);
	assert.deepEqual(toggleSkip(ann.skip, "Birthday", "card", true), ["Wedding: gift"]);
	assert.deepEqual(toggleSkip([], "Birthday", "gift", false), ["Birthday: gift"]);
	assert.deepEqual(readDone({ gift: "2026-12-13", card: null, congratulated: "x" }), { gift: "2026-12-13" });
	assert.equal(anniversaryName("2026-12-15", "Birthday", "Mark", () => false), "20261215-birthday-mark");
	assert.equal(anniversaryName("2026-12-15", "Birthday", "mark", (n) => n === "20261215-birthday-mark"), "20261215-birthday-mark-2");
	assert.equal(occasionKey("p/a.md", " Birthday ", "2026-12-15"), "p/a.md|birthday|2026-12-15");
	const note = anniversaryNote({ label: "Birthday", date: "2026-12-15", link: "[[mark]]", name: "Mark", settings: S });
	assert.equal(note, '---\ndate: 2026-12-15\ncontact: "[[mark]]"\nanniversary: Birthday\n---\n\n# Birthday Mark 2026\n');
	const fm: Frontmatter = { contact: "[[mark]]" };
	completeAnniversary(fm, { label: "Birthday", date: "2026-12-15", link: "[[x]]", settings: S });
	assert.deepEqual({ ...fm }, { contact: "[[mark]]", date: "2026-12-15", anniversary: "Birthday" });
});

test("anniversary entries", () => {
	const day = "> [!activity-day|2026-12-13] 13 december 2026";
	const entry = (q: string) => markEmptyNoteLines(`> [!activity-message|human] V\n> **Gift sorted**\n${q}\n>\n> *09:30 · V · K*`, q === "");
	const one = appendEntry("# T\n\n## Activity\n", day, entry("> a book").replace("{{noteQuote}}", ""));
	assert.equal(one, `# T\n\n## Activity\n\n${day}\n\n> [!activity-message|human] V\n> **Gift sorted**\n> a book\n>\n> *09:30 · V · K*\n`);
	// The same day once; an empty note drops its line instead of breaking the callout.
	const marked = markEmptyNoteLines("> **Card sent**\n{{noteQuote}}\n> *x*", true);
	const two = appendEntry(one, day, marked);
	assert.equal(two.split(day).length, 2);
	assert.ok(two.endsWith("> *09:30 · V · K*\n\n> **Card sent**\n> *x*\n"));
	assert.equal(markEmptyNoteLines("{{note}}", false), "{{note}}");
});

test("coming up keeps the last days", () => {
	const mark = contact({ anniversaries: [{ label: "Birthday", month: 12, day: 15, year: 1991 }] });
	const rows = upcomingOccasions([mark], "2026-12-18", 30, 3);
	assert.equal(rows.length, 1);
	assert.equal(rows[0].inDays, -3);
	assert.equal(rows[0].years, 35);
	assert.equal(upcomingOccasions([mark], "2026-12-19", 30, 3).length, 0);
	assert.equal(upcomingOccasions([mark], "2026-12-13", 30, 3)[0].inDays, 2);
});

test("a list property is one flow line", () => {
	assert.equal(setProperties("---\na: 1\nanniversary_skip:\n  - Birthday: card\nb: 2\n---\n", { anniversary_skip: ["Birthday: card", "Wedding: gift"] }), '---\na: 1\nanniversary_skip: ["Birthday: card", "Wedding: gift"]\nb: 2\n---\n');
	assert.deepEqual(ownChanges({ anniversary_skip: ["x"] }, { anniversary_skip: [] }, S, ["anniversary_skip"]), { anniversary_skip: null });
});

test("a date in the properties is no day heading", () => {
	const out = appendEntry("---\ndate: 2026-12-15\n---\n# T\n", "2026-12-15", "- entry");
	assert.equal(out, "---\ndate: 2026-12-15\n---\n# T\n\n2026-12-15\n\n- entry\n");
});

test("action deadlines and the reminder", () => {
	const day = "2026-12-15";
	assert.equal(actionDeadline(day, "gift"), "2026-12-08");
	assert.equal(actionState(day, "gift", "2026-12-06"), "ok");
	assert.equal(actionState(day, "gift", "2026-12-07"), "soon");
	assert.equal(actionState(day, "gift", "2026-12-08"), "soon");
	assert.equal(actionState(day, "gift", "2026-12-09"), "late");
	assert.equal(actionState(day, "card", "2026-12-12"), "soon");
	assert.equal(actionState(day, "card", "2026-12-13"), "late");
	assert.equal(actionState(day, "congratulate", "2026-12-15"), "soon");
	assert.equal(actionState(day, "congratulate", "2026-12-16"), "late");
	const ann = contact({ skip: ["Birthday: reminder"] });
	assert.equal(reminderOn(ann, "Birthday"), false);
	assert.equal(reminderOn(ann, "Wedding"), true);
	assert.deepEqual(actionsFor(ann, "Birthday"), ["gift", "card", "congratulate"]);
	assert.deepEqual(toggleSkip(ann.skip, "Birthday", "reminder", true), []);
});
