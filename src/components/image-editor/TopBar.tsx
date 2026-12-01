import {
	ChevronLeft,
	ChevronRight,
	ClipboardCheck,
	Copy,
	FolderOpen,
	Maximize,
	Printer,
	Redo2,
	Save,
	SaveAll,
	Undo2,
	ZoomIn,
	ZoomOut,
} from "lucide-react";
import { IconButton } from "./Toolbar";
import type { EditorT } from "./useImageEditorT";

export interface TopBarProps {
	t: EditorT;
	fileName: string;
	dirty: boolean;
	position: { index: number; count: number };
	canUndo: boolean;
	canRedo: boolean;
	onPrevious(): void;
	onNext(): void;
	onUndo(): void;
	onRedo(): void;
	onOpen(): void;
	onCopy(): void;
	onPrint(): void;
	onSaveAs(): void;
	onSave(): void;
	onCopyAndClose(): void;
}

export function TopBar(p: TopBarProps) {
	const { t } = p;
	return (
		<header className="flex h-11 shrink-0 items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-2">
			<IconButton label={t("actions.open")} shortcut="Ctrl+O" onClick={p.onOpen}>
				<FolderOpen size={16} />
			</IconButton>
			<span className="mx-1 h-5 w-px bg-[var(--border)]" />
			<IconButton
				label={t("actions.undo")}
				shortcut="Ctrl+Z"
				onClick={p.onUndo}
				disabled={!p.canUndo}
			>
				<Undo2 size={16} />
			</IconButton>
			<IconButton
				label={t("actions.redo")}
				shortcut="Ctrl+Y"
				onClick={p.onRedo}
				disabled={!p.canRedo}
			>
				<Redo2 size={16} />
			</IconButton>
			<div className="flex min-w-0 flex-1 items-center justify-center gap-1">
				<IconButton
					label={t("actions.previous")}
					onClick={p.onPrevious}
					disabled={p.position.index <= 0}
				>
					<ChevronLeft size={16} />
				</IconButton>
				<span className="truncate text-sm font-medium" title={p.fileName}>
					{p.fileName}
					{p.dirty ? " •" : ""}
				</span>
				{p.position.count > 1 && (
					<span className="shrink-0 text-xs text-[var(--muted)]">
						{p.position.index + 1}/{p.position.count}
					</span>
				)}
				<IconButton
					label={t("actions.next")}
					onClick={p.onNext}
					disabled={p.position.index < 0 || p.position.index >= p.position.count - 1}
				>
					<ChevronRight size={16} />
				</IconButton>
			</div>
			<IconButton label={t("actions.copy")} shortcut="Ctrl+C" onClick={p.onCopy}>
				<Copy size={16} />
			</IconButton>
			<IconButton label={t("actions.print")} shortcut="Ctrl+P" onClick={p.onPrint}>
				<Printer size={16} />
			</IconButton>
			<IconButton label={t("actions.saveAs")} shortcut="Ctrl+Shift+S" onClick={p.onSaveAs}>
				<SaveAll size={16} />
			</IconButton>
			<IconButton label={t("actions.save")} shortcut="Ctrl+S" onClick={p.onSave}>
				<Save size={16} />
			</IconButton>
			<button
				type="button"
				onClick={p.onCopyAndClose}
				className="ml-1 flex h-8 items-center gap-1.5 rounded-md bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--brand-lo)]"
			>
				<ClipboardCheck size={15} />
				{t("actions.copyAndClose")}
			</button>
		</header>
	);
}

export function StatusBar({
	t,
	width,
	height,
	zoom,
	onZoom,
	onFit,
}: {
	t: EditorT;
	width: number;
	height: number;
	zoom: number;
	onZoom(zoom: number): void;
	onFit(): void;
}) {
	return (
		<footer className="flex h-8 shrink-0 items-center gap-1 border-t border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--muted)]">
			<span>
				{width} × {height} px
			</span>
			<span className="flex-1" />
			<IconButton label={t("zoom.out")} side="top" onClick={() => onZoom(zoom / 1.25)}>
				<ZoomOut size={14} />
			</IconButton>
			<span className="w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
			<IconButton label={t("zoom.in")} side="top" onClick={() => onZoom(zoom * 1.25)}>
				<ZoomIn size={14} />
			</IconButton>
			<IconButton label={t("zoom.fit")} side="top" onClick={onFit}>
				<Maximize size={14} />
			</IconButton>
			<IconButton label={t("zoom.actual")} side="top" onClick={() => onZoom(1)}>
				100%
			</IconButton>
		</footer>
	);
}
