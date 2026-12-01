import { Camera, RefreshCw, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useScopedT } from "@/contexts/I18nContext";
import type { I18nNamespace } from "@/i18n/config";
import { type AndroidDeviceList, PLATFORM_TOOLS_URL } from "@/native/iprint/android";
import { iprint } from "@/native/iprint/runtime";

const KNOWN_STATES = ["device", "unauthorized", "offline", "no-permissions"];

export function AndroidCaptureWindow() {
	// shortcut: cast until "android" is added to I18N_NAMESPACES (the JSON loads either way).
	const t = useScopedT("android" as I18nNamespace);
	const [list, setList] = useState<AndroidDeviceList | null>(null);
	const [selected, setSelected] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [preview, setPreview] = useState<{ url: string; path: string } | null>(null);

	const refresh = useCallback(async () => {
		setError(null);
		try {
			const result = await iprint().android.listDevices();
			setList(result);
			setSelected((current) => {
				const ready = result.devices.filter((d) => d.state === "device");
				if (ready.some((d) => d.serial === current)) return current;
				return ready[0]?.serial ?? null;
			});
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	useEffect(() => {
		document.title = t("title");
	}, [t]);

	// The preview owns an object URL; release it when it is replaced or the window closes.
	useEffect(
		() => () => {
			if (preview) URL.revokeObjectURL(preview.url);
		},
		[preview],
	);

	const capture = async () => {
		if (!selected) return;
		setBusy(true);
		setError(null);
		try {
			const result = await iprint().android.capture(selected);
			const url = URL.createObjectURL(
				new Blob([result.png as Uint8Array<ArrayBuffer>], { type: "image/png" }),
			);
			setPreview({ url, path: result.path });
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="flex h-screen flex-col gap-3 bg-[var(--bg)] p-4 text-[var(--fg)]">
			<div className="flex items-center justify-between">
				<h1 className="flex items-center gap-2 text-sm font-semibold">
					<Smartphone className="size-4" aria-hidden />
					{t("title")}
				</h1>
				<Button size="sm" variant="ghost" onClick={() => void refresh()}>
					<RefreshCw aria-hidden />
					{t("refresh")}
				</Button>
			</div>

			{list && !list.adbFound ? (
				<div className="flex flex-col gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3 text-sm">
					<p className="font-medium">{t("adbNotFound")}</p>
					<p className="text-[var(--fg-2)]">{t("adbNotFoundHint")}</p>
					<button
						type="button"
						className="self-start break-all text-left text-[var(--accent)] underline-offset-4 hover:underline"
						onClick={() => void iprint().android.openPlatformToolsPage()}
					>
						{PLATFORM_TOOLS_URL}
					</button>
				</div>
			) : list && list.devices.length === 0 ? (
				<p className="text-sm text-[var(--fg-2)]">{t("noDevices")}</p>
			) : (
				<ul className="flex flex-col gap-1" aria-label={t("devices")}>
					{list?.devices.map((device) => {
						const ready = device.state === "device";
						const state = KNOWN_STATES.includes(device.state) ? device.state : "other";
						return (
							<li key={device.serial}>
								<label
									className={`flex items-start gap-2 rounded-[10px] border border-[var(--border)] p-2 text-sm ${ready ? "cursor-pointer" : "opacity-80"}`}
								>
									<input
										type="radio"
										name="device"
										className="mt-1"
										disabled={!ready}
										checked={selected === device.serial}
										onChange={() => setSelected(device.serial)}
									/>
									<span className="flex flex-col">
										<span className="font-medium">{device.model ?? device.serial}</span>
										<span className="text-xs text-[var(--fg-2)]">
											{device.serial} · {t(`state.${state}`, { state: device.state })}
										</span>
										{!ready && (
											<span className="text-xs text-[var(--warn)]">{t(`hint.${state}`)}</span>
										)}
									</span>
								</label>
							</li>
						);
					})}
				</ul>
			)}

			<Button disabled={!selected || busy} onClick={() => void capture()} className="self-start">
				<Camera aria-hidden />
				{busy ? t("capturing") : t("capture")}
			</Button>

			{error && (
				<p role="alert" className="text-sm text-[var(--danger)]">
					{t("error", { message: error })}
				</p>
			)}

			{preview && (
				<figure className="flex min-h-0 flex-1 flex-col gap-1">
					<img
						src={preview.url}
						alt={t("previewAlt")}
						className="min-h-0 flex-1 rounded-[10px] border border-[var(--border)] object-contain"
					/>
					<figcaption className="break-all text-xs text-[var(--fg-2)]">
						{/* Empty path: the capture settings did not save it (e.g. clipboard only). */}
						{preview.path ? t("savedTo", { path: preview.path }) : t("notSaved")}
					</figcaption>
				</figure>
			)}
		</div>
	);
}
