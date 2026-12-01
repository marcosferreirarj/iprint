// @vitest-environment jsdom
// Wiring smoke test: the window loads its file through the API and shows the frame and tools.
// jsdom has no canvas, so the drawing itself is checked in the running app.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/contexts/I18nContext";
import { createImageDocument } from "@/lib/image-document/schema";
import { TooltipProvider } from "../ui/tooltip";
import { ImageEditorWindow } from "./ImageEditorWindow";

describe("ImageEditorWindow", () => {
	it("loads the file of its URL and switches tools from the keyboard", async () => {
		const file = "C:\\shots\\shot.png";
		const load = vi.fn(async () => ({
			file,
			fileUrl: "file:///C:/shots/shot.png",
			width: 4,
			height: 3,
			document: createImageDocument({ data: "iVBORw0KGgo=", width: 4, height: 3 }),
			siblings: ["C:\\shots\\a.png", file],
		}));
		(window as unknown as { iprintAPI: unknown }).iprintAPI = { imageEditor: { load } };
		window.history.replaceState(
			{},
			"",
			`/?windowType=image-editor&file=${encodeURIComponent(file)}`,
		);

		render(
			<I18nProvider>
				<TooltipProvider>
					<ImageEditorWindow />
				</TooltipProvider>
			</I18nProvider>,
		);

		expect(await screen.findByText("shot.png")).toBeTruthy();
		expect(load).toHaveBeenCalledWith(file);
		expect(screen.getByText("2/2")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Copy and close" })).toBeTruthy();

		fireEvent.keyDown(window, { key: "r" });
		expect(screen.getByRole("button", { name: "Rectangle" }).getAttribute("aria-pressed")).toBe(
			"true",
		);
	});
});
