import {
	ClipboardPaste,
	Columns2,
	Copy,
	Eye,
	FileText,
	FolderInput,
	FolderMinus,
	FolderOpen,
	FolderPlus,
	ListOrdered,
	type LucideIcon,
	PencilLine,
	Rows2,
	Save,
	Scaling,
	Search,
	TextCursorInput,
	Trash2,
} from "lucide-react";
import { type DragEvent, type MouseEvent, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { GalleryEntry, GalleryResult, GalleryWorkspaces } from "@/native/iprint/gallery";
import {
	DocumentDialog,
	MoveDialog,
	RenameDialog,
	RenumberDialog,
	ResizeDialog,
} from "./GalleryDialogs";
import { galleryApi, useGalleryT } from "./galleryApi";
import { clickSelection, type GallerySort, type Selection, visibleEntries } from "./galleryView";
import { ThumbnailGrid } from "./ThumbnailGrid";

const baseName = (file: string) => file.split(/[\\/]/).pop() ?? file;

type DialogKind = "rename" | "renumber" | "resize" | "move" | "document";

interface Action {
	id: string;
	icon: LucideIcon;
	label: string;
	enabled: boolean;
	run(): void;
}

const fieldClass =
	"h-8 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2 text-[13px] text-[var(--fg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]";

export function GalleryWindow() {
	const t = useGalleryT();
	const api = galleryApi();
	const [ws, setWs] = useState<GalleryWorkspaces | null>(null);
	const [entries, setEntries] = useState<GalleryEntry[]>([]);
	const [filter, setFilter] = useState("");
	const [sort, setSort] = useState<GallerySort>("date");
	const [selection, setSelection] = useState<Selection>({ selected: new Set(), anchor: null });
	const [quickLook, setQuickLook] = useState<string | null>(null);
	const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
	const [dialog, setDialog] = useState<DialogKind | null>(null);
	const active = ws?.active ?? null;

	useEffect(() => {
		document.title = t("title");
	}, [t]);

	useEffect(() => {
		void api.workspaces().then(setWs);
	}, [api]);

	const refresh = useCallback(async () => {
		if (active) setEntries(await api.list(active));
	}, [api, active]);

	useEffect(() => {
		if (!active) return;
		void refresh();
		return api.watch(active, () => void refresh());
	}, [api, active, refresh]);

	const visible = useMemo(() => visibleEntries(entries, filter, sort), [entries, filter, sort]);
	const ordered = useMemo(() => visible.map((e) => e.path), [visible]);
	const selected = useMemo(
		() => ordered.filter((p) => selection.selected.has(p)),
		[ordered, selection],
	);
	const focus =
		selection.anchor && selection.selected.has(selection.anchor)
			? selection.anchor
			: (selected[0] ?? null);
	const videos = useMemo(
		() => new Set(entries.filter((e) => e.kind === "video").map((e) => e.path)),
		[entries],
	);
	// Only open, preview, delete and drag apply to a recording: its companion files would not
	// follow a rename, a move or a conversion.
	const imagesOnly = !selected.some((p) => videos.has(p));

	const report = useCallback(
		<T,>(work: Promise<GalleryResult<T>>, success?: (value: T) => string | undefined) =>
			work.then((res) => {
				if (!res.ok) {
					toast.error(
						res.needsFfmpeg
							? t("toast.needsFfmpeg")
							: t("toast.failed", { error: res.error ?? "" }),
					);
				} else {
					const message = success?.(res.value as T);
					if (message) toast.success(message);
				}
				void refresh();
				return res;
			}),
		[t, refresh],
	);

	const trash = () => {
		if (selected.length === 0) return;
		void report(api.trash(selected), () => t("toast.trashed", { count: selected.length }));
	};
	const paste = () => {
		if (!active) return;
		void report(api.paste(active), (name) =>
			name ? t("toast.pasted", { name: baseName(name) }) : t("toast.nothingToPaste"),
		);
	};
	const openFile = (file: string) =>
		void api.openInEditor(file).then((opened) => {
			if (!opened) toast.error(t("toast.videoBusy"));
		});
	const stitch = (direction: "vertical" | "horizontal") => {
		if (!active) return;
		void report(api.stitch(selected, direction, active), (file) =>
			t("toast.saved", { name: baseName(file) }),
		);
	};

	const one = focus !== null;
	const actions: Action[] = [
		{
			id: "open",
			icon: PencilLine,
			label: t("actions.open"),
			enabled: one,
			run: () => focus && openFile(focus),
		},
		{
			id: "preview",
			icon: Eye,
			label: t("actions.preview"),
			enabled: one,
			run: () => setQuickLook(focus),
		},
		{
			id: "copy",
			icon: Copy,
			label: t("actions.copy"),
			enabled: one && imagesOnly,
			run: () => focus && void report(api.copy(focus), () => t("toast.copied")),
		},
		{
			id: "saveAs",
			icon: Save,
			label: t("actions.saveAs"),
			enabled: one && imagesOnly,
			run: () =>
				focus &&
				void report(api.saveAs(focus), (file) =>
					file ? t("toast.saved", { name: baseName(file) }) : undefined,
				),
		},
		{
			id: "rename",
			icon: TextCursorInput,
			label: t("actions.rename"),
			enabled: one && imagesOnly,
			run: () => setDialog("rename"),
		},
		{
			id: "delete",
			icon: Trash2,
			label: t("actions.delete"),
			enabled: selected.length > 0,
			run: trash,
		},
		{
			id: "move",
			icon: FolderInput,
			label: t("actions.move"),
			enabled: selected.length > 0 && imagesOnly,
			run: () => setDialog("move"),
		},
		{
			id: "resize",
			icon: Scaling,
			label: t("actions.resize"),
			enabled: selected.length > 0 && imagesOnly,
			run: () => setDialog("resize"),
		},
		{
			id: "renumber",
			icon: ListOrdered,
			label: t("actions.renumber"),
			enabled: selected.length > 0 && imagesOnly,
			run: () => setDialog("renumber"),
		},
		{
			id: "stitchVertical",
			icon: Rows2,
			label: t("actions.stitchVertical"),
			enabled: selected.length > 1 && imagesOnly,
			run: () => stitch("vertical"),
		},
		{
			id: "stitchHorizontal",
			icon: Columns2,
			label: t("actions.stitchHorizontal"),
			enabled: selected.length > 1 && imagesOnly,
			run: () => stitch("horizontal"),
		},
		{
			id: "document",
			icon: FileText,
			label: t("actions.document"),
			enabled: selected.length > 0 && imagesOnly,
			run: () => setDialog("document"),
		},
	];
	const runAction = (id: string) => actions.find((a) => a.id === id && a.enabled)?.run();

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (dialog) return;
			const target = e.target as HTMLElement | null;
			if (target?.closest("input, textarea, select")) return;
			const ctrl = e.ctrlKey || e.metaKey;
			const key = ctrl ? `Ctrl+${e.key.toLowerCase()}` : e.key;
			const handlers: Record<string, () => void> = {
				"Ctrl+a": () => setSelection({ selected: new Set(ordered), anchor: ordered[0] ?? null }),
				"Ctrl+c": () => runAction("copy"),
				"Ctrl+v": () => paste(),
				Delete: () => runAction("delete"),
				F2: () => runAction("rename"),
				Enter: () => runAction("open"),
				" ": () => (quickLook ? setQuickLook(null) : runAction("preview")),
				Escape: () => {
					setQuickLook(null);
					setMenu(null);
				},
			};
			const handler = handlers[key];
			if (!handler) return;
			e.preventDefault();
			handler();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	const onTileClick = (path: string, e: MouseEvent) =>
		setSelection((s) => clickSelection(s, ordered, path, { ctrl: e.ctrlKey, shift: e.shiftKey }));
	const onTileContextMenu = (path: string, e: MouseEvent) => {
		e.preventDefault();
		if (!selection.selected.has(path)) setSelection({ selected: new Set([path]), anchor: path });
		setMenu({ x: e.clientX, y: e.clientY });
	};
	const onTileDragStart = (path: string, e: DragEvent) => {
		// The OS drag (startDrag) carries the real files; the HTML5 one would carry nothing.
		e.preventDefault();
		api.startDrag(selection.selected.has(path) ? selected : [path]);
	};
	const onDrop = (e: DragEvent) => {
		e.preventDefault();
		if (!active) return;
		const files = Array.from(e.dataTransfer.files)
			.map((file) => window.electronAPI?.getPathForFile(file) ?? "")
			.filter(Boolean);
		if (files.length === 0) return;
		void report(api.importFiles(files, active), (count) =>
			count > 0 ? t("toast.imported", { count }) : undefined,
		);
	};

	const workspaceLabel = (w: { path: string; isDefault: boolean }) =>
		w.isDefault ? t("workspace.default", { name: baseName(w.path) }) : baseName(w.path);
	const otherWorkspaces = (ws?.workspaces ?? [])
		.filter((w) => w.path !== active)
		.map((w) => ({ path: w.path, label: workspaceLabel(w) }));
	const activeIsDefault = ws?.workspaces.find((w) => w.path === active)?.isDefault ?? true;
	const quickLookEntry = quickLook ? entries.find((e) => e.path === quickLook) : undefined;
	const close = () => setDialog(null);

	return (
		<div
			className="flex h-screen flex-col bg-[var(--bg)] text-[var(--fg)]"
			onDragOver={(e) => {
				if (e.dataTransfer.types.includes("Files")) e.preventDefault();
			}}
			onDrop={onDrop}
		>
			<header className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2">
				<select
					aria-label={t("workspace.label")}
					className={`${fieldClass} max-w-[220px]`}
					value={active ?? ""}
					title={active ?? ""}
					onChange={(e) => void api.switchWorkspace(e.target.value).then(setWs)}
				>
					{ws?.workspaces.map((w) => (
						<option key={w.path} value={w.path}>
							{workspaceLabel(w)}
						</option>
					))}
				</select>
				<IconButton
					icon={FolderPlus}
					label={`${t("workspace.add")} (${t("workspace.syncHint")})`}
					onClick={() => void api.addWorkspace().then((next) => next && setWs(next))}
				/>
				<IconButton
					icon={FolderMinus}
					label={t("workspace.remove")}
					disabled={activeIsDefault}
					onClick={() => active && void api.removeWorkspace(active).then(setWs)}
				/>
				<IconButton
					icon={FolderOpen}
					label={t("workspace.openFolder")}
					onClick={() => active && void api.openFolder(active)}
				/>
				<div className="relative">
					<Search className="pointer-events-none absolute left-2 top-2 h-4 w-4 text-[var(--muted)]" />
					<input
						className={`${fieldClass} w-52 pl-7`}
						placeholder={t("filter")}
						aria-label={t("filter")}
						value={filter}
						onChange={(e) => setFilter(e.target.value)}
					/>
				</div>
				<select
					aria-label={t("sort.label")}
					className={fieldClass}
					value={sort}
					onChange={(e) => setSort(e.target.value as GallerySort)}
				>
					<option value="date">{t("sort.date")}</option>
					<option value="name">{t("sort.name")}</option>
					<option value="size">{t("sort.size")}</option>
				</select>
				<div className="ml-auto flex flex-wrap items-center gap-0.5">
					<IconButton icon={ClipboardPaste} label={t("actions.paste")} onClick={paste} />
					{actions.map((a) => (
						<IconButton
							key={a.id}
							icon={a.icon}
							label={a.label}
							disabled={!a.enabled}
							onClick={a.run}
						/>
					))}
				</div>
			</header>

			{visible.length === 0 ? (
				<div className="grid flex-1 place-items-center p-6 text-center text-sm text-[var(--muted)]">
					{entries.length === 0 ? t("empty") : t("noMatch")}
				</div>
			) : (
				<ThumbnailGrid
					entries={visible}
					selected={selection.selected}
					onTileClick={onTileClick}
					onTileOpen={openFile}
					onTileContextMenu={onTileContextMenu}
					onTileDragStart={onTileDragStart}
				/>
			)}

			<footer className="flex gap-4 border-t border-[var(--border)] px-3 py-1.5 text-xs text-[var(--muted)]">
				<span>{t("count", { count: visible.length })}</span>
				{selected.length > 0 ? <span>{t("selected", { count: selected.length })}</span> : null}
			</footer>

			{menu ? (
				<div
					className="fixed inset-0 z-40"
					onMouseDown={() => setMenu(null)}
					onContextMenu={(e) => {
						e.preventDefault();
						setMenu(null);
					}}
				>
					<div
						role="menu"
						className="fixed z-50 min-w-[200px] rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg"
						style={{
							left: Math.min(menu.x, window.innerWidth - 220),
							top: Math.min(menu.y, window.innerHeight - actions.length * 32 - 8),
						}}
						onMouseDown={(e) => e.stopPropagation()}
					>
						{actions.map((a) => (
							<button
								key={a.id}
								type="button"
								role="menuitem"
								disabled={!a.enabled}
								className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-[var(--surface-2)] disabled:opacity-40"
								onClick={() => {
									setMenu(null);
									a.run();
								}}
							>
								<a.icon className="h-4 w-4" />
								{a.label}
							</button>
						))}
					</div>
				</div>
			) : null}

			{quickLookEntry ? (
				<div className="fixed inset-0 z-50 grid place-items-center p-8">
					{/* The backdrop closes; a sibling, so the video's own controls stay clickable. */}
					<button
						type="button"
						aria-label={quickLookEntry.name}
						className="absolute inset-0 bg-black/85"
						onClick={() => setQuickLook(null)}
					/>
					{quickLookEntry.kind === "video" ? (
						<video
							src={quickLookEntry.fileUrl}
							controls
							autoPlay
							className="relative max-h-full max-w-full shadow-2xl"
						/>
					) : (
						<img
							src={quickLookEntry.fileUrl}
							alt={quickLookEntry.name}
							className="pointer-events-none relative max-h-full max-w-full object-contain shadow-2xl"
						/>
					)}
				</div>
			) : null}

			{dialog === "rename" && focus ? (
				<RenameDialog
					name={baseName(focus)}
					onClose={close}
					onSubmit={(name) => {
						close();
						void report(api.rename(focus, name));
					}}
				/>
			) : null}
			{dialog === "renumber" ? (
				<RenumberDialog
					onClose={close}
					onSubmit={(prefix) => {
						close();
						void report(api.renumber(selected, prefix));
					}}
				/>
			) : null}
			{dialog === "resize" ? (
				<ResizeDialog
					onClose={close}
					onSubmit={(spec) => {
						close();
						void report(api.resize(selected, spec));
					}}
				/>
			) : null}
			{dialog === "move" ? (
				<MoveDialog
					workspaces={otherWorkspaces}
					onClose={close}
					onPick={(target) => {
						close();
						void report(api.move(selected, target));
					}}
				/>
			) : null}
			{dialog === "document" ? (
				<DocumentDialog
					onClose={close}
					onSubmit={(options) => {
						close();
						void report(api.makeDocument(selected, options), (file) =>
							file ? t("toast.saved", { name: baseName(file) }) : undefined,
						);
					}}
				/>
			) : null}
		</div>
	);
}

function IconButton({
	icon: Icon,
	label,
	disabled,
	onClick,
}: {
	icon: LucideIcon;
	label: string;
	disabled?: boolean;
	onClick(): void;
}) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon"
			className="h-8 w-8"
			title={label}
			aria-label={label}
			disabled={disabled}
			onClick={onClick}
		>
			<Icon />
		</Button>
	);
}
