import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";

/** An explicit choice overrides the system theme; with nothing stored the app follows the system. */
// New key: the old "openscreen-theme" was written on every editor mount, pinning "light" for
// everyone who never chose a theme, so it cannot tell a choice from that default.
const STORAGE_KEY = "iprint-theme";

const darkQuery = () => window.matchMedia?.("(prefers-color-scheme: dark)");

/** The OS theme: Electron's nativeTheme follows it ("system" by default) and feeds this query. */
function systemTheme(): Theme {
	return darkQuery()?.matches ? "dark" : "light";
}

function storedTheme(): Theme | null {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		return raw === "dark" || raw === "light" ? raw : null;
	} catch {
		return null;
	}
}

export function currentTheme(): Theme {
	return storedTheme() ?? systemTheme();
}

// Picking the theme the system already uses drops the override, so the app follows the system again.
function storeTheme(theme: Theme) {
	try {
		if (theme === systemTheme()) localStorage.removeItem(STORAGE_KEY);
		else localStorage.setItem(STORAGE_KEY, theme);
	} catch {
		// storage may be unavailable in private browsing
	}
}

export function applyTheme(theme: Theme) {
	if (theme === "dark") {
		document.documentElement.setAttribute("data-theme", "dark");
	} else {
		document.documentElement.removeAttribute("data-theme");
	}
	// Keep the legacy shadcn/Tailwind `.dark` class (index.css's `--accent`/
	// `--border`/`--muted` HSL-triplet tokens) in sync with the ai-edition
	// `data-theme` attribute — these are two separate token systems that
	// happen to share property names, so leaving `.dark` stuck on regardless
	// of the real theme silently overrides design-tokens.css's light values.
	document.documentElement.classList.toggle("dark", theme === "dark");

	// Repaint the native Windows/Linux window controls in the new theme, so the
	// titlebar reads as one continuous surface with the app. Reading the tokens
	// back keeps the palette in design-tokens.css only. No-op elsewhere.
	const css = getComputedStyle(document.documentElement);
	window.electronAPI?.setTitleBarOverlay?.(
		css.getPropertyValue("--bg").trim(),
		css.getPropertyValue("--muted").trim(),
	);
}

/** Calls `onChange` when the system theme changes or another window stores a choice. */
export function watchTheme(onChange: (theme: Theme) => void): () => void {
	const update = () => onChange(currentTheme());
	const query = darkQuery();
	query?.addEventListener("change", update);
	window.addEventListener("storage", update);
	return () => {
		query?.removeEventListener("change", update);
		window.removeEventListener("storage", update);
	};
}

export function useTheme(): { theme: Theme; toggle: () => void; setTheme: (t: Theme) => void } {
	const [theme, setThemeState] = useState<Theme>(currentTheme);

	// main.tsx applies the changes to the page; this only keeps the toggle's icon in step.
	useEffect(() => watchTheme(setThemeState), []);

	const setTheme = useCallback((t: Theme) => {
		storeTheme(t);
		applyTheme(t);
		setThemeState(t);
	}, []);

	const toggle = useCallback(() => {
		setTheme(currentTheme() === "dark" ? "light" : "dark");
	}, [setTheme]);

	return { theme, toggle, setTheme };
}
