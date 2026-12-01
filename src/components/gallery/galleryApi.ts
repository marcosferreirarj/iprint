import { useScopedT } from "@/contexts/I18nContext";
import type { I18nNamespace } from "@/i18n/config";
import type { GalleryApi } from "@/native/iprint/gallery";
import { iprint } from "@/native/iprint/runtime";

export function galleryApi(): GalleryApi {
	return iprint().gallery;
}

// shortcut: cast until "gallery" joins I18N_NAMESPACES; then call useScopedT("gallery") in the
// components instead, so `npm run i18n:check` validates the keys they use.
export const useGalleryT = () => useScopedT("gallery" as I18nNamespace);
