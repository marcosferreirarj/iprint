import { useCallback } from "react";
import { useI18n } from "@/contexts/I18nContext";
import type { I18nNamespace } from "@/i18n/config";
import { translate } from "@/i18n/loader";

/** The `capture` namespace. shortcut: cast until "capture" joins I18N_NAMESPACES in
 *  src/i18n/config.ts; then this is `useScopedT("capture")`. */
export function useCaptureT() {
	const { locale } = useI18n();
	return useCallback(
		(key: string, vars?: Record<string, string | number>) =>
			translate(locale, "capture" as I18nNamespace, key, vars),
		[locale],
	);
}
