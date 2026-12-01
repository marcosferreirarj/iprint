import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { GalleryDocumentOptions, GalleryResize } from "@/native/iprint/gallery";
import { useGalleryT } from "./galleryApi";

const fieldClass =
	"h-9 w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--fg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]";

function Field({ label, children }: { label: string; children: ReactNode }) {
	return (
		<label className="flex flex-col gap-1 text-xs text-[var(--muted)]">
			{label}
			{children}
		</label>
	);
}

/** Dialog shell: title, optional hint, a form whose submit is the confirm button. */
function FormDialog({
	title,
	hint,
	submitLabel,
	onSubmit,
	onClose,
	children,
}: {
	title: string;
	hint?: string;
	submitLabel?: string;
	onSubmit?(): void;
	onClose(): void;
	children: ReactNode;
}) {
	const t = useGalleryT();
	const submit = (e: FormEvent) => {
		e.preventDefault();
		onSubmit?.();
	};
	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-w-md">
				<form onSubmit={submit} className="flex flex-col gap-4">
					<DialogHeader>
						<DialogTitle>{title}</DialogTitle>
						{hint ? <DialogDescription>{hint}</DialogDescription> : null}
					</DialogHeader>
					{children}
					<DialogFooter>
						<Button type="button" variant="ghost" onClick={onClose}>
							{t("dialog.cancel")}
						</Button>
						{onSubmit ? <Button type="submit">{submitLabel ?? t("dialog.ok")}</Button> : null}
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export function RenameDialog({
	name,
	onSubmit,
	onClose,
}: {
	name: string;
	onSubmit(name: string): void;
	onClose(): void;
}) {
	const t = useGalleryT();
	const [value, setValue] = useState(name);
	return (
		<FormDialog
			title={t("dialog.renameTitle")}
			hint={t("dialog.renameHint")}
			onSubmit={() => value.trim() && onSubmit(value.trim())}
			onClose={onClose}
		>
			<input
				className={fieldClass}
				value={value}
				autoFocus
				onFocus={(e) => {
					const dot = e.currentTarget.value.lastIndexOf(".");
					e.currentTarget.setSelectionRange(0, dot > 0 ? dot : e.currentTarget.value.length);
				}}
				onChange={(e) => setValue(e.target.value)}
			/>
		</FormDialog>
	);
}

export function RenumberDialog({
	onSubmit,
	onClose,
}: {
	onSubmit(prefix: string): void;
	onClose(): void;
}) {
	const t = useGalleryT();
	const [prefix, setPrefix] = useState("capture");
	return (
		<FormDialog
			title={t("dialog.renumberTitle")}
			hint={t("dialog.renumberHint", { example: `${prefix.trim() || "capture"} 1` })}
			onSubmit={() => onSubmit(prefix)}
			onClose={onClose}
		>
			<Field label={t("dialog.prefix")}>
				<input
					className={fieldClass}
					value={prefix}
					autoFocus
					onChange={(e) => setPrefix(e.target.value)}
				/>
			</Field>
		</FormDialog>
	);
}

export function ResizeDialog({
	onSubmit,
	onClose,
}: {
	onSubmit(resize: GalleryResize): void;
	onClose(): void;
}) {
	const t = useGalleryT();
	const [mode, setMode] = useState<GalleryResize["mode"]>("percent");
	const [percent, setPercent] = useState(50);
	const [maxWidth, setMaxWidth] = useState(1280);
	const [maxHeight, setMaxHeight] = useState(1280);
	const positive = (n: number) => Number.isFinite(n) && n > 0;
	return (
		<FormDialog
			title={t("dialog.resizeTitle")}
			hint={t("dialog.resizeHint")}
			onSubmit={() => {
				if (mode === "percent" && positive(percent)) onSubmit({ mode, percent });
				if (mode === "fit" && positive(maxWidth) && positive(maxHeight)) {
					onSubmit({ mode, maxWidth, maxHeight });
				}
			}}
			onClose={onClose}
		>
			<select
				className={fieldClass}
				value={mode}
				onChange={(e) => setMode(e.target.value as GalleryResize["mode"])}
			>
				<option value="percent">{t("dialog.percent")}</option>
				<option value="fit">{t("dialog.fit")}</option>
			</select>
			{mode === "percent" ? (
				<Field label={t("dialog.percent")}>
					<input
						className={fieldClass}
						type="number"
						min={1}
						max={1000}
						value={percent}
						onChange={(e) => setPercent(e.target.valueAsNumber)}
					/>
				</Field>
			) : (
				<div className="grid grid-cols-2 gap-3">
					<Field label={t("dialog.maxWidth")}>
						<input
							className={fieldClass}
							type="number"
							min={1}
							value={maxWidth}
							onChange={(e) => setMaxWidth(e.target.valueAsNumber)}
						/>
					</Field>
					<Field label={t("dialog.maxHeight")}>
						<input
							className={fieldClass}
							type="number"
							min={1}
							value={maxHeight}
							onChange={(e) => setMaxHeight(e.target.valueAsNumber)}
						/>
					</Field>
				</div>
			)}
		</FormDialog>
	);
}

export function MoveDialog({
	workspaces,
	onPick,
	onClose,
}: {
	workspaces: { path: string; label: string }[];
	onPick(path: string): void;
	onClose(): void;
}) {
	const t = useGalleryT();
	return (
		<FormDialog title={t("dialog.moveTitle")} onClose={onClose}>
			{workspaces.length === 0 ? (
				<p className="text-sm text-[var(--muted)]">{t("dialog.noOtherWorkspace")}</p>
			) : (
				<div className="flex flex-col gap-1">
					{workspaces.map((w) => (
						<Button
							key={w.path}
							type="button"
							variant="outline"
							className="justify-start"
							title={w.path}
							onClick={() => onPick(w.path)}
						>
							{w.label}
						</Button>
					))}
				</div>
			)}
		</FormDialog>
	);
}

export function DocumentDialog({
	onSubmit,
	onClose,
}: {
	onSubmit(options: GalleryDocumentOptions): void;
	onClose(): void;
}) {
	const t = useGalleryT();
	const [options, setOptions] = useState<GalleryDocumentOptions>({
		kind: "pdf",
		title: "",
		layout: "page",
		pageSize: "A4",
		marginMm: 12,
		frameMs: 1500,
	});
	const set = (change: Partial<GalleryDocumentOptions>) => setOptions((o) => ({ ...o, ...change }));
	return (
		<FormDialog
			title={t("dialog.documentTitle")}
			submitLabel={t("dialog.create")}
			onSubmit={() => onSubmit(options)}
			onClose={onClose}
		>
			<Field label={t("dialog.kind")}>
				<select
					className={fieldClass}
					value={options.kind}
					onChange={(e) => set({ kind: e.target.value as GalleryDocumentOptions["kind"] })}
				>
					<option value="pdf">{t("dialog.pdf")}</option>
					<option value="html">{t("dialog.html")}</option>
					<option value="gif">{t("dialog.gif")}</option>
				</select>
			</Field>
			{options.kind === "gif" ? (
				<Field label={t("dialog.frameMs")}>
					<input
						className={fieldClass}
						type="number"
						min={20}
						step={100}
						value={options.frameMs}
						onChange={(e) => set({ frameMs: e.target.valueAsNumber || 1500 })}
					/>
				</Field>
			) : (
				<>
					<Field label={t("dialog.docTitle")}>
						<input
							className={fieldClass}
							value={options.title}
							onChange={(e) => set({ title: e.target.value })}
						/>
					</Field>
					<Field label={t("dialog.layout")}>
						<select
							className={fieldClass}
							value={options.layout}
							onChange={(e) => set({ layout: e.target.value as GalleryDocumentOptions["layout"] })}
						>
							<option value="page">{t("dialog.onePerPage")}</option>
							<option value="flow">{t("dialog.flow")}</option>
						</select>
					</Field>
					<div className="grid grid-cols-2 gap-3">
						<Field label={t("dialog.pageSize")}>
							<select
								className={fieldClass}
								value={options.pageSize}
								onChange={(e) =>
									set({ pageSize: e.target.value as GalleryDocumentOptions["pageSize"] })
								}
							>
								<option value="A4">A4</option>
								<option value="Letter">Letter</option>
							</select>
						</Field>
						<Field label={t("dialog.margin")}>
							<input
								className={fieldClass}
								type="number"
								min={0}
								max={50}
								value={options.marginMm}
								onChange={(e) => set({ marginMm: e.target.valueAsNumber || 0 })}
							/>
						</Field>
					</div>
				</>
			)}
		</FormDialog>
	);
}
