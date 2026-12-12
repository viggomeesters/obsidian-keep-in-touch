// Save failures, shared by the plugin and its windows.

/** The contact note was written, but the person's last contact could not be updated. */
export class PartialSave extends Error {
	constructor(
		readonly path: string,
		readonly cause: unknown,
	) {
		super(`Saved ${path}, but could not update the contact note.`);
	}
}

/** The notice for a failed save. */
export function saveFailure(name: string, error: unknown): string {
	return error instanceof PartialSave
		? `Keep in touch: the contact note was saved, but the last contact of ${name} was not updated. Check ${name}'s note.`
		: `Keep in touch: could not save the contact with ${name}. Nothing was changed.`;
}
