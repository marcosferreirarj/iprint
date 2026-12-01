import { afterEach, expect, it } from "vitest";
import commonPtBr from "../src/i18n/locales/pt-BR/common.json";
import dialogsPtBr from "../src/i18n/locales/pt-BR/dialogs.json";
import { getMainLocale, mainT, setMainLocale } from "./i18n";

afterEach(() => {
	setMainLocale("en");
});

it("uses Brazilian Portuguese messages for native menus and dialogs", () => {
	setMainLocale("pt-BR");

	expect(getMainLocale()).toBe("pt-BR");
	expect(mainT("common", "actions.recordingStatus", { source: "Safari" })).toBe(
		commonPtBr.actions.recordingStatus.replace("{{source}}", "Safari"),
	);
	expect(mainT("dialogs", "unsavedChanges.title")).toBe(dialogsPtBr.unsavedChanges.title);
});

it("ignores a locale the app no longer ships", () => {
	setMainLocale("fa");

	expect(getMainLocale()).toBe("en");
});
