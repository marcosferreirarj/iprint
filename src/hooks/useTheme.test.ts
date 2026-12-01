// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { currentTheme, useTheme } from "./useTheme";

let systemDark = false;

beforeEach(() => {
	localStorage.clear();
	systemDark = false;
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: query.includes("dark") && systemDark,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	}));
});

describe("useTheme", () => {
	it("follows the system theme when nothing is stored", () => {
		expect(currentTheme()).toBe("light");
		systemDark = true;
		expect(currentTheme()).toBe("dark");
	});

	it("stores a choice that differs from the system and drops one that matches it", () => {
		systemDark = true;
		const { result } = renderHook(() => useTheme());
		expect(result.current.theme).toBe("dark");

		act(() => result.current.toggle());
		expect(result.current.theme).toBe("light");
		expect(localStorage.getItem("iprint-theme")).toBe("light");
		expect(document.documentElement.classList.contains("dark")).toBe(false);

		act(() => result.current.toggle());
		expect(result.current.theme).toBe("dark");
		expect(localStorage.getItem("iprint-theme")).toBeNull();
		expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
	});
});
