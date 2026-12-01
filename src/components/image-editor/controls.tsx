// Small form controls of the editor's side panels.
import type { ReactNode } from "react";

export function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-2 border-b border-[var(--border)] px-3 py-3">
			<h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
				{title}
			</h3>
			{children}
		</section>
	);
}

function Row({ label, children }: { label: string; children: ReactNode }) {
	return (
		<label className="flex items-center justify-between gap-2 text-xs text-[var(--fg-2)]">
			<span className="shrink-0">{label}</span>
			{children}
		</label>
	);
}

const HEX = /^#[0-9a-f]{6}$/i;

export function ColorField({
	label,
	value,
	onChange,
	noneLabel,
}: {
	label: string;
	value: string;
	onChange(value: string): void;
	/** Offers "none" (transparent), for fills. */
	noneLabel?: string;
}) {
	const none = value === "transparent";
	return (
		<Row label={label}>
			<span className="flex items-center gap-2">
				{noneLabel && (
					<span className="flex items-center gap-1">
						<input
							type="checkbox"
							checked={none}
							onChange={(e) => onChange(e.target.checked ? "transparent" : "#ffffff")}
						/>
						{noneLabel}
					</span>
				)}
				<input
					type="color"
					className="h-6 w-10 cursor-pointer rounded border border-[var(--border)] bg-transparent disabled:opacity-40"
					value={HEX.test(value) ? value : "#000000"}
					disabled={none}
					onChange={(e) => onChange(e.target.value)}
				/>
			</span>
		</Row>
	);
}

export function NumberField({
	label,
	value,
	min,
	max,
	step = 1,
	onChange,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	step?: number;
	onChange(value: number): void;
}) {
	return (
		<Row label={label}>
			<span className="flex items-center gap-2">
				<input
					type="range"
					className="w-24 accent-[var(--brand)]"
					min={min}
					max={max}
					step={step}
					value={value}
					onChange={(e) => onChange(Number(e.target.value))}
				/>
				<input
					type="number"
					className="w-14 rounded border border-[var(--border)] bg-[var(--surface-1)] px-1 text-right text-[var(--fg)]"
					min={min}
					max={max}
					step={step}
					value={Math.round(value * 100) / 100}
					onChange={(e) => {
						const next = Number(e.target.value);
						if (Number.isFinite(next)) onChange(Math.max(min, Math.min(max, next)));
					}}
				/>
			</span>
		</Row>
	);
}

export function Toggle({
	label,
	checked,
	onChange,
}: {
	label: string;
	checked: boolean;
	onChange(checked: boolean): void;
}) {
	return (
		<Row label={label}>
			<input
				type="checkbox"
				className="accent-[var(--brand)]"
				checked={checked}
				onChange={(e) => onChange(e.target.checked)}
			/>
		</Row>
	);
}

export function SelectField<T extends string>({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: T;
	options: readonly { value: T; label: string }[];
	onChange(value: T): void;
}) {
	return (
		<Row label={label}>
			<select
				className="min-w-0 max-w-[60%] rounded border border-[var(--border)] bg-[var(--surface-1)] px-1 py-0.5 text-[var(--fg)]"
				value={value}
				onChange={(e) => onChange(e.target.value as T)}
			>
				{options.map((option) => (
					<option key={option.value} value={option.value}>
						{option.label}
					</option>
				))}
			</select>
		</Row>
	);
}

export function PanelButton({
	children,
	onClick,
	active,
	title,
}: {
	children: ReactNode;
	onClick(): void;
	active?: boolean;
	title?: string;
}) {
	return (
		<button
			type="button"
			title={title}
			onClick={onClick}
			className={`flex items-center justify-center gap-1 rounded border px-2 py-1 text-xs transition-colors ${
				active
					? "border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--fg)]"
					: "border-[var(--border)] bg-[var(--surface-1)] text-[var(--fg-2)] hover:bg-[var(--surface-2)]"
			}`}
		>
			{children}
		</button>
	);
}
