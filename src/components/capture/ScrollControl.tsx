import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ScrollState } from "@/native/iprint/capture";
import { iprint } from "@/native/iprint/runtime";
import { useCaptureT } from "./useCaptureT";

/** The bar beside a scrolling capture (windowType `scroll-control`). */
export function ScrollControlWindow() {
	const t = useCaptureT();
	const [state, setState] = useState<ScrollState | null>(null);

	useEffect(() => {
		for (const el of [document.documentElement, document.body]) el.style.background = "transparent";
		const api = iprint().capture;
		void api.getScrollState().then((s) => s && setState(s));
		return api.onScrollState(setState);
	}, []);

	const command = iprint().capture.scrollCommand;
	const busy = state?.phase !== "manual";

	return (
		<div className="flex h-screen items-center gap-2 rounded-xl border border-[var(--border-hi)] bg-[var(--surface-hi)] px-3 text-[13px] text-[var(--fg)] shadow-lg">
			<span className="mr-auto tabular-nums">
				{state?.phase === "auto"
					? t("scroll.scrolling", { n: state.frames })
					: state?.phase === "stitching"
						? t("scroll.stitching")
						: t("scroll.frames", { n: state?.frames ?? 0 })}
			</span>
			<Button size="sm" variant="secondary" disabled={busy} onClick={() => command("addFrame")}>
				{t("scroll.addFrame")}
			</Button>
			{state?.autoAvailable && (
				<Button size="sm" variant="secondary" disabled={busy} onClick={() => command("auto")}>
					{t("scroll.auto")}
				</Button>
			)}
			<Button size="sm" disabled={state?.phase === "stitching"} onClick={() => command("finish")}>
				{t("scroll.finish")}
			</Button>
			<Button size="sm" variant="ghost" onClick={() => command("cancel")}>
				{t("scroll.cancel")}
			</Button>
		</div>
	);
}
