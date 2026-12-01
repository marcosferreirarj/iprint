import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { TOOLS, type Tool } from "./tools";
import type { EditorT } from "./useImageEditorT";

export function IconButton({
	label,
	shortcut,
	onClick,
	active,
	disabled,
	side = "bottom",
	children,
}: {
	label: string;
	shortcut?: string;
	onClick(): void;
	active?: boolean;
	disabled?: boolean;
	side?: "bottom" | "right" | "top";
	children: ReactNode;
}) {
	return (
		<Tooltip content={label} shortcut={shortcut} side={side}>
			<button
				type="button"
				aria-label={label}
				aria-pressed={active}
				disabled={disabled}
				onClick={onClick}
				className={`flex h-8 min-w-8 items-center justify-center gap-1 rounded-md px-1.5 text-xs transition-colors disabled:opacity-35 ${
					active
						? "bg-[var(--brand-soft)] text-[var(--brand)] ring-1 ring-[var(--accent-border)]"
						: "text-[var(--fg-2)] hover:bg-[var(--surface-2)]"
				}`}
			>
				{children}
			</button>
		</Tooltip>
	);
}

export function Toolbar({ t, tool, onTool }: { t: EditorT; tool: Tool; onTool(tool: Tool): void }) {
	return (
		<nav
			aria-label={t("tools.label")}
			className="flex w-44 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)]"
		>
			<div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1.5">
				{TOOLS.map(({ tool: id, icon: Icon, key }) => (
					<Tooltip key={id} content={t(`toolHints.${id}`)} side="right">
						<button
							type="button"
							aria-label={t(`tools.${id}`)}
							aria-pressed={tool === id}
							onClick={() => onTool(id)}
							className={`flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-left text-xs transition-colors ${
								tool === id
									? "bg-[var(--brand-soft)] text-[var(--brand)] ring-1 ring-[var(--accent-border)]"
									: "text-[var(--fg-2)] hover:bg-[var(--surface-2)]"
							}`}
						>
							<Icon size={16} className="shrink-0" />
							<span className="min-w-0 flex-1 truncate">{t(`tools.${id}`)}</span>
							{key && (
								<kbd className="font-sans text-[10px] text-[var(--muted)]">{key.toUpperCase()}</kbd>
							)}
						</button>
					</Tooltip>
				))}
			</div>
			<p
				aria-live="polite"
				className="border-t border-[var(--border)] px-3 py-2 text-[11px] leading-snug text-[var(--fg-2)]"
			>
				{t(`toolHints.${tool}`)}
			</p>
		</nav>
	);
}
