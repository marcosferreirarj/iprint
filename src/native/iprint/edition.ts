// Which edition is installed: simple (default) or with the full video editor
// (docs/screenpresso-parity.md, section 3). Decided by what is on disk, never by who the user is.

export interface EditionApi {
	/** True when the full video editor is installed (always true in a dev checkout). */
	isFull(): Promise<boolean>;
}

export const EDITION_CHANNELS = {
	isFull: "edition:is-full",
} as const;

declare module "./api" {
	interface IprintApi {
		edition: EditionApi;
	}
}
