// Writes a made-up address book (synthetic people, never real contacts) for
// screenshots and manual testing:
//   node scripts/make-fixtures.mjs <vault>/People [today YYYY-MM-DD]
// Most people get a folder note (People/ann/ann.md), a few a flat note
// (People/Ann.md). Deterministic, and it never overwrites a note.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [folder, today = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
if (!folder) {
	console.error("usage: node scripts/make-fixtures.mjs <folder> [today YYYY-MM-DD]");
	process.exit(1);
}

const day = (offset) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const monthDay = (offset) => day(offset).slice(5);

// name, frequency (days), last contact (days ago, null = unknown), birthday, flat note
const PEOPLE = [
	["Mila Verbeek", 14, 26, `1991-${monthDay(3)}`],
	["Jonas Albers", 30, 44, monthDay(12)],
	["Sanne de Groot", 7, 8, null],
	["Ravi Kapoor", 30, 27, `1987-${monthDay(0)}`],
	["Lotte Hendriks", 90, 85, null],
	["Tomas Lindqvist", 30, null, monthDay(25)],
	["Eva Brandsma", 14, 3, `1994-${monthDay(40)}`],
	["Noor el Amrani", 60, 12, null],
	["Pieter Bosman", 365, 120, `1958-${monthDay(18)}`, true],
	["Yara Okafor", 30, 61, null],
	["Daan Vermeulen", 90, 30, monthDay(-20)],
	["Ines Moreau", 180, 175, null, true],
	["Bram Kuipers", null, 200, monthDay(7)],
	["Lieke Janssen", 14, 15, null],
	["Kenji Watanabe", 90, 10, null],
	["Fleur van Dam", null, null, null, true],
];

// Other yearly dates, relative to today so the calendar always has something to show.
const ANNIVERSARIES = {
	"Mila Verbeek": [`2019-${monthDay(9)} Wedding`],
	"Jonas Albers": [`2021-${monthDay(-4)} Met`],
	"Eva Brandsma": [`2016-${monthDay(5)} Wedding`],
	"Noor el Amrani": [`2023-${monthDay(21)} Moved to Utrecht`],
	"Kenji Watanabe": [`${monthDay(14)} Adopted Miso the cat`],
};

// Abstract pictures (no real faces) to show the photo property.
const PHOTOS = ["Eva Brandsma", "Kenji Watanabe", "Ravi Kapoor"];
const avatar = (i) => {
	const hues = [[200, 260], [20, 340], [140, 190]][i % 3];
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hues[0]},70%,60%)"/><stop offset="1" stop-color="hsl(${hues[1]},60%,40%)"/></linearGradient></defs><rect width="120" height="120" fill="url(#g)"/><circle cx="60" cy="48" r="22" fill="rgba(255,255,255,.85)"/><ellipse cx="60" cy="112" rx="38" ry="30" fill="rgba(255,255,255,.85)"/></svg>\n`;
};

const NOTES = [
	"Coffee near the station; talked about the new job.",
	"Quick call about the weekend.",
	"Sent photos from the trip.",
	"Dinner together, promised to send the book.",
	"Birthday card and a short chat.",
];
const CHANNELS = ["chat", "call", "in-person", "chat", "other"];

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const write = (path, text) => {
	if (existsSync(path)) return false;
	writeFileSync(path, text, { flag: "wx" });
	return true;
};

let written = 0;
mkdirSync(folder, { recursive: true });
PEOPLE.forEach(([name, frequency, ago, birthday, flat], i) => {
	const s = slug(name);
	const dir = flat ? folder : join(folder, s);
	mkdirSync(dir, { recursive: true });
	const props = [`name: ${name}`];
	if (frequency) props.push(`contact_frequency: ${frequency}`);
	if (ago !== null && i % 3 === 0) props.push(`last_contact: ${day(-ago)}`);
	if (birthday) props.push(`birthday: "${birthday}"`);
	const yearly = ANNIVERSARIES[name];
	if (yearly) props.push("anniversaries:", ...yearly.map((a) => `  - "${a}"`));
	if (PHOTOS.includes(name) && !flat) {
		const file = `${s}.svg`;
		if (write(join(dir, file), avatar(i))) written++;
		props.push(`photo: "[[${file}]]"`);
	}
	const notePath = join(dir, `${flat ? name : s}.md`);
	if (write(notePath, `---\n${props.join("\n")}\n---\n\n# ${name}\n\nMade-up person for testing Keep in Touch.\n`)) written++;
	if (ago === null) return;
	// Interactions: the latest at `ago` days, and one or two before.
	const events = flat ? 1 : 1 + (i % 3);
	const eventsDir = flat ? join(folder, s) : dir;
	for (let n = 0; n < events; n++) {
		const date = day(-ago - n * (frequency ?? 60));
		const pkg = `${date.replace(/-/g, "")}-contact-${s}`;
		mkdirSync(join(eventsDir, pkg), { recursive: true });
		const channel = CHANNELS[(i + n) % CHANNELS.length];
		const label = { chat: "Chat", call: "Call", "in-person": "In person", other: "Other" }[channel];
		const text = `---\ndate: ${date}\ncontact: "[[${flat ? name : s}]]"\nchannel: ${channel}\n---\n\n# ${label} with ${name}\n\n${NOTES[(i + n) % NOTES.length]}\n`;
		if (write(join(eventsDir, pkg, `${pkg}.md`), text)) written++;
	}
});
console.log(`Wrote ${written} notes in ${folder}`);
