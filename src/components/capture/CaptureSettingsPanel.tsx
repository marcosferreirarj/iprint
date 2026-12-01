import { type ReactNode, useEffect, useState } from "react";
import { acceleratorFromEvent, duplicateShortcuts } from "@/lib/capture/accelerator";
import type { CaptureSettings, ShortcutStatus } from "@/native/iprint/capture";
import { iprint } from "@/native/iprint/runtime";
import { CAPTURE_ACTIONS, IMAGE_FORMATS } from "../../../electron/capture/captureConstants";
import { useCaptureT } from "./useCaptureT";

const inputClass =
	"h-7 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[13px] text-[var(--fg)]";

function Row({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex min-h-8 items-center justify-between gap-3">
			<span className="text-[var(--muted)]">{label}</span>
			<div className="flex items-center gap-2">{children}</div>
		</div>
	);
}

function Check({
	label,
	checked,
	onChange,
}: {
	label: string;
	checked: boolean;
	onChange: (value: boolean) => void;
}) {
	return (
		<label className="flex min-h-8 items-center gap-2">
			<input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
			<span>{label}</span>
		</label>
	);
}

function NumberInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
	return (
		<input
			type="number"
			className={`${inputClass} w-20`}
			value={value}
			min={1}
			onChange={(e) => {
				const next = Number.parseInt(e.target.value, 10);
				if (Number.isFinite(next) && next > 0) onChange(next);
			}}
		/>
	);
}

/** Screenshot settings (format, naming, after-capture actions, shortcuts, tray, gallery
 *  cleanup). Self-contained: reads and writes through `iprintAPI.capture`. */
export function CaptureSettingsPanel() {
	const t = useCaptureT();
	const [settings, setSettings] = useState<CaptureSettings | null>(null);
	const [status, setStatus] = useState<Record<string, ShortcutStatus>>({});
	const [recording, setRecording] = useState<string | null>(null);

	useEffect(() => {
		const api = iprint().capture;
		void api.getSettings().then(async (loaded) => {
			setSettings(loaded);
			const checks = await Promise.all(
				Object.entries(loaded.shortcuts)
					.filter(([, accelerator]) => accelerator)
					.map(async ([action, accelerator]) => [action, await api.checkShortcut(accelerator)]),
			);
			setStatus(Object.fromEntries(checks));
		});
	}, []);

	if (!settings) return null;

	const patch = (change: Partial<CaptureSettings>) => {
		void iprint().capture.updateSettings(change).then(setSettings);
	};
	const after = settings.afterCapture;
	const patchAfter = (change: Partial<CaptureSettings["afterCapture"]>) =>
		patch({ afterCapture: { ...after, ...change } });
	const setShortcut = async (action: string, accelerator: string) => {
		patch({ shortcuts: { ...settings.shortcuts, [action]: accelerator } });
		const result = accelerator ? await iprint().capture.checkShortcut(accelerator) : undefined;
		setStatus((current) => {
			const next = { ...current };
			if (result) next[action] = result;
			else delete next[action];
			return next;
		});
	};
	const duplicates = duplicateShortcuts(settings.shortcuts);

	return (
		<div className="flex flex-col gap-4 text-[13px] text-[var(--fg)]">
			<section className="flex flex-col">
				<h3 className="mb-1 font-semibold">{t("settings.saving")}</h3>
				<Row label={t("settings.format")}>
					<select
						className={inputClass}
						value={settings.imageFormat}
						onChange={(e) =>
							patch({ imageFormat: e.target.value as CaptureSettings["imageFormat"] })
						}
					>
						{IMAGE_FORMATS.map((format) => (
							<option key={format} value={format}>
								{format.toUpperCase()}
							</option>
						))}
					</select>
					{(settings.imageFormat === "jpg" || settings.imageFormat === "webp") && (
						<NumberInput
							value={settings.jpegQuality}
							onChange={(jpegQuality) => patch({ jpegQuality: Math.min(100, jpegQuality) })}
						/>
					)}
				</Row>
				<Row label={t("settings.fileName")}>
					<input
						className={`${inputClass} w-64`}
						value={settings.fileNamePattern}
						title={t("settings.fileNameHelp")}
						onChange={(e) => patch({ fileNamePattern: e.target.value })}
					/>
				</Row>
			</section>

			<section className="flex flex-col">
				<h3 className="mb-1 font-semibold">{t("settings.afterCapture")}</h3>
				<Check
					label={t("settings.save")}
					checked={after.save}
					onChange={(save) => patchAfter({ save })}
				/>
				<Check
					label={t("settings.copy")}
					checked={after.copyToClipboard}
					onChange={(copyToClipboard) => patchAfter({ copyToClipboard })}
				/>
				<Check
					label={t("settings.clipboardOnly")}
					checked={after.clipboardOnly}
					onChange={(clipboardOnly) => patchAfter({ clipboardOnly })}
				/>
				<Row label={t("settings.open")}>
					<select
						className={inputClass}
						value={after.open}
						onChange={(e) => patchAfter({ open: e.target.value as typeof after.open })}
					>
						<option value="editor">{t("settings.openEditor")}</option>
						<option value="gallery">{t("settings.openGallery")}</option>
						<option value="none">{t("settings.openNone")}</option>
					</select>
				</Row>
				<Row label={t("settings.resize")}>
					<input
						type="checkbox"
						checked={after.resize.enabled}
						onChange={(e) => patchAfter({ resize: { ...after.resize, enabled: e.target.checked } })}
					/>
					<NumberInput
						value={after.resize.maxWidth}
						onChange={(maxWidth) => patchAfter({ resize: { ...after.resize, maxWidth } })}
					/>
					×
					<NumberInput
						value={after.resize.maxHeight}
						onChange={(maxHeight) => patchAfter({ resize: { ...after.resize, maxHeight } })}
					/>
				</Row>
				<Row label={t("settings.border")}>
					<input
						type="checkbox"
						checked={after.border.enabled}
						onChange={(e) => patchAfter({ border: { ...after.border, enabled: e.target.checked } })}
					/>
					<NumberInput
						value={after.border.width}
						onChange={(width) =>
							patchAfter({ border: { ...after.border, width: Math.min(50, width) } })
						}
					/>
					<input
						type="color"
						value={after.border.color}
						onChange={(e) => patchAfter({ border: { ...after.border, color: e.target.value } })}
					/>
				</Row>
				<Row label={t("settings.watermark")}>
					<input
						type="checkbox"
						checked={after.watermark.enabled}
						onChange={(e) =>
							patchAfter({ watermark: { ...after.watermark, enabled: e.target.checked } })
						}
					/>
					<input
						className={`${inputClass} w-48`}
						value={after.watermark.text}
						onChange={(e) =>
							patchAfter({ watermark: { ...after.watermark, text: e.target.value } })
						}
					/>
				</Row>
			</section>

			<section className="flex flex-col">
				<h3 className="mb-1 font-semibold">{t("settings.capture")}</h3>
				<Check
					label={t("settings.includeCursor")}
					checked={settings.includeCursor}
					onChange={(includeCursor) => patch({ includeCursor })}
				/>
				<Check
					label={t("settings.allDisplays")}
					checked={settings.fullscreenAllDisplays}
					onChange={(fullscreenAllDisplays) => patch({ fullscreenAllDisplays })}
				/>
				<Check
					label={t("settings.floatingButton")}
					checked={settings.floatingButton.visible}
					onChange={(visible) => patch({ floatingButton: { ...settings.floatingButton, visible } })}
				/>
				<Check
					label={t("settings.keepInTray")}
					checked={settings.keepInTrayOnClose}
					onChange={(keepInTrayOnClose) => patch({ keepInTrayOnClose })}
				/>
				<Row label={t("settings.galleryCleanup")}>
					<input
						type="checkbox"
						checked={settings.galleryCleanup.enabled}
						onChange={(e) =>
							patch({ galleryCleanup: { ...settings.galleryCleanup, enabled: e.target.checked } })
						}
					/>
					<NumberInput
						value={settings.galleryCleanup.maxAgeDays}
						onChange={(maxAgeDays) =>
							patch({ galleryCleanup: { ...settings.galleryCleanup, maxAgeDays } })
						}
					/>
					{t("settings.days")}
				</Row>
			</section>

			<section className="flex flex-col">
				<h3 className="mb-1 font-semibold">{t("settings.shortcuts")}</h3>
				{CAPTURE_ACTIONS.map((action) => {
					const accelerator = settings.shortcuts[action];
					const problem = duplicates.has(action)
						? t("settings.shortcutDuplicate")
						: status[action] === "taken"
							? t("settings.shortcutTaken")
							: status[action] === "invalid"
								? t("settings.shortcutInvalid")
								: null;
					return (
						<Row key={action} label={t(`actions.${action}`)}>
							{problem && <span className="text-[var(--danger)]">{problem}</span>}
							<input
								readOnly
								className={`${inputClass} w-44 text-center ${problem ? "border-[var(--danger)]" : ""}`}
								value={recording === action ? t("settings.pressKeys") : accelerator}
								placeholder={t("settings.none")}
								onFocus={() => setRecording(action)}
								onBlur={() => setRecording(null)}
								onKeyDown={(e) => {
									e.preventDefault();
									if (e.key === "Escape") return e.currentTarget.blur();
									const next = acceleratorFromEvent(e);
									if (!next) return;
									void setShortcut(action, next);
									e.currentTarget.blur();
								}}
							/>
							<button
								type="button"
								className="text-[var(--muted)] hover:text-[var(--fg)]"
								title={t("settings.clear")}
								onClick={() => void setShortcut(action, "")}
							>
								×
							</button>
						</Row>
					);
				})}
			</section>
		</div>
	);
}
