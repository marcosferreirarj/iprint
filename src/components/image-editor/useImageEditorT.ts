import i18next from "i18next";
import { useCallback } from "react";
import { useI18n } from "@/contexts/I18nContext";
import { iprint } from "@/native/iprint/runtime";

// shortcut: reads the `imageEditor` namespace straight from i18next because `useScopedT` only
// accepts namespaces listed in I18N_NAMESPACES; switch to useScopedT("imageEditor") once it is.
export function useImageEditorT() {
	const { locale } = useI18n();
	return useCallback(
		(key: string, vars?: Record<string, string | number>): string => {
			const value = i18next.t(key, { lng: locale, ns: "imageEditor", ...vars });
			return typeof value === "string" ? value : key;
		},
		[locale],
	);
}

export type EditorT = ReturnType<typeof useImageEditorT>;

export const imageEditorApi = () => iprint().imageEditor;
