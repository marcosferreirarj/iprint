import { describe, expect, it } from "vitest";
import { commitFrom, createHistory, push, redo, replacePresent, undo } from "./history";

describe("history", () => {
	it("undoes and redoes, and a new change clears the redo list", () => {
		let h = push(push(createHistory(1), 2), 3);
		h = undo(undo(h));
		expect(h.present).toBe(1);
		h = redo(h);
		expect(h.present).toBe(2);
		h = push(h, 9);
		expect(h.future).toEqual([]);
		expect(redo(h)).toBe(h);
	});

	it("is bounded", () => {
		let h = createHistory(0);
		for (let i = 1; i <= 10; i++) h = push(h, i, 3);
		expect(h.past).toEqual([7, 8, 9]);
	});

	it("turns a previewed drag into one undo step", () => {
		const before = createHistory("a");
		let h = replacePresent(before, "b");
		h = replacePresent(h, "c");
		h = commitFrom(h, "a");
		expect(h.present).toBe("c");
		expect(undo(h).present).toBe("a");
		expect(commitFrom(before, "a")).toBe(before);
	});
});
