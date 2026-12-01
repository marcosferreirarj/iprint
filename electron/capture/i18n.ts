// Main-process strings of the capture core (floating-button menu, notifications), read from the
// renderer's `capture` namespace so both sides share one set of JSON files. electron/i18n.ts only
// loads `common` and `dialogs`; this follows the same lookup with the locale it tracks.
import en from "../../src/i18n/locales/en/capture.json";
import es from "../../src/i18n/locales/es/capture.json";
import ptBR from "../../src/i18n/locales/pt-BR/capture.json";
import { getMainLocale } from "../i18n";

const messages: Record<string, unknown> = { en, es, "pt-BR": ptBR };

function lookup(tree: unknown, key: string): string | undefined {
	let node = tree;
	for (const part of key.split(".")) {
		if (node == null || typeof node !== "object") return undefined;
		node = (node as Record<string, unknown>)[part];
	}
	return typeof node === "string" ? node : undefined;
}

export function captureT(key: string, vars?: Record<string, string | number>): string {
	const value = lookup(messages[getMainLocale()], key) ?? lookup(messages.en, key);
	if (value == null) return `capture.${key}`;
	return value.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars?.[name] ?? ""));
}
