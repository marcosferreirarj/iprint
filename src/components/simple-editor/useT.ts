import { useScopedT } from "@/contexts/I18nContext";
import type { I18nNamespace } from "@/i18n/config";

/** The `simpleEditor` namespace's translator. The cast goes once "simpleEditor" is listed in
 *  I18N_NAMESPACES (src/i18n/config.ts); the JSON files already load either way. */
export function useSimpleEditorT() {
	return useScopedT("simpleEditor" as I18nNamespace);
}
