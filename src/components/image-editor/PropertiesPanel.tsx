import {
	AlignCenter,
	AlignLeft,
	AlignRight,
	Bold,
	ImagePlus,
	Italic,
	Underline,
} from "lucide-react";
import type { RefObject } from "react";
import { ARROW_HEADS, type ItemKind, type ItemStyle } from "@/lib/image-document/schema";
import { TEXT_FONT_FAMILIES } from "@/lib/textFonts";
import { ColorField, NumberField, PanelButton, Section, SelectField, Toggle } from "./controls";
import type { Stamp } from "./creation";
import { KIND_FIELDS } from "./tools";
import type { EditorT } from "./useImageEditorT";

export interface PropertiesPanelProps {
	t: EditorT;
	kind: ItemKind;
	style: ItemStyle;
	onChange(patch: Partial<ItemStyle>): void;
	/** Shown for the selected text kinds. */
	text?: string;
	onTextChange?(text: string): void;
	textRef: RefObject<HTMLTextAreaElement>;
	/** Shown with the stamp tool. */
	stamps?: {
		urls: string[];
		current: Stamp | null;
		onPickUrl(url: string): void;
		onPickFile(): void;
	};
}

export function PropertiesPanel({
	t,
	kind,
	style,
	onChange,
	text,
	onTextChange,
	textRef,
	stamps,
}: PropertiesPanelProps) {
	const fields = new Set(KIND_FIELDS[kind]);
	const heads = ARROW_HEADS.map((value) => ({ value, label: t(`heads.${value}`) }));
	return (
		<>
			<Section title={t(`tools.${kind}`)}>
				{onTextChange && (
					<textarea
						ref={textRef}
						className="min-h-20 w-full resize-y rounded border border-[var(--border)] bg-[var(--surface-1)] p-2 text-sm text-[var(--fg)]"
						placeholder={t("properties.textPlaceholder")}
						value={text ?? ""}
						onChange={(e) => onTextChange(e.target.value)}
					/>
				)}
				{fields.has("color") && (
					<ColorField
						label={t(
							kind === "textbox" || kind === "balloon" ? "properties.border" : "properties.color",
						)}
						value={style.color}
						onChange={(color) => onChange({ color })}
					/>
				)}
				{fields.has("fill") && (
					<ColorField
						label={t("properties.fill")}
						value={style.fill}
						noneLabel={t("properties.none")}
						onChange={(fill) => onChange({ fill })}
					/>
				)}
				{fields.has("textColor") && (
					<ColorField
						label={t("properties.textColor")}
						value={style.textColor}
						onChange={(textColor) => onChange({ textColor })}
					/>
				)}
				{fields.has("font") && (
					<>
						<SelectField
							label={t("properties.font")}
							value={style.fontFamily}
							options={TEXT_FONT_FAMILIES.map((family) => ({ value: family, label: family }))}
							onChange={(fontFamily) => onChange({ fontFamily })}
						/>
						<div className="flex gap-1">
							<PanelButton
								title={t("properties.bold")}
								active={style.bold}
								onClick={() => onChange({ bold: !style.bold })}
							>
								<Bold size={14} />
							</PanelButton>
							<PanelButton
								title={t("properties.italic")}
								active={style.italic}
								onClick={() => onChange({ italic: !style.italic })}
							>
								<Italic size={14} />
							</PanelButton>
							<PanelButton
								title={t("properties.underline")}
								active={style.underline}
								onClick={() => onChange({ underline: !style.underline })}
							>
								<Underline size={14} />
							</PanelButton>
							<span className="w-2" />
							{(
								[
									["left", AlignLeft],
									["center", AlignCenter],
									["right", AlignRight],
								] as const
							).map(([align, Icon]) => (
								<PanelButton
									key={align}
									title={t(`properties.align.${align}`)}
									active={style.align === align}
									onClick={() => onChange({ align })}
								>
									<Icon size={14} />
								</PanelButton>
							))}
						</div>
					</>
				)}
				{(fields.has("font") || fields.has("fontSize")) && (
					<NumberField
						label={t("properties.fontSize")}
						value={style.fontSize}
						min={6}
						max={200}
						onChange={(fontSize) => onChange({ fontSize })}
					/>
				)}
				{fields.has("thickness") && (
					<NumberField
						label={t("properties.thickness")}
						value={style.thickness}
						min={kind === "textbox" || kind === "balloon" || kind === "rectangle" ? 0 : 1}
						max={60}
						onChange={(thickness) => onChange({ thickness })}
					/>
				)}
				{fields.has("radius") && (
					<NumberField
						label={t("properties.radius")}
						value={style.radius}
						min={0}
						max={100}
						onChange={(radius) => onChange({ radius })}
					/>
				)}
				{fields.has("intensity") && (
					<NumberField
						label={t(kind === "mosaic" ? "properties.blockSize" : "properties.blurRadius")}
						value={style.intensity}
						min={2}
						max={60}
						onChange={(intensity) => onChange({ intensity })}
					/>
				)}
				{fields.has("heads") && (
					<>
						<SelectField
							label={t("properties.headStart")}
							value={style.headStart}
							options={heads}
							onChange={(headStart) => onChange({ headStart })}
						/>
						<SelectField
							label={t("properties.headEnd")}
							value={style.headEnd}
							options={heads}
							onChange={(headEnd) => onChange({ headEnd })}
						/>
					</>
				)}
				{fields.has("curved") && (
					<Toggle
						label={t("properties.curved")}
						checked={style.curved}
						onChange={(curved) => onChange({ curved })}
					/>
				)}
				{fields.has("bracket") && (
					<SelectField
						label={t("properties.bracket")}
						value={style.bracket}
						options={[
							{ value: "curly", label: "{ }" },
							{ value: "square", label: "[ ]" },
						]}
						onChange={(bracket) => onChange({ bracket })}
					/>
				)}
				{fields.has("connector") && (
					<Toggle
						label={t("properties.connector")}
						checked={style.connector}
						onChange={(connector) => onChange({ connector })}
					/>
				)}
				{fields.has("glow") && (
					<Toggle
						label={t("properties.glow")}
						checked={style.glow}
						onChange={(glow) => onChange({ glow })}
					/>
				)}
				{fields.has("opacity") && (
					<NumberField
						label={t("properties.opacity")}
						value={Math.round(style.opacity * 100)}
						min={5}
						max={100}
						onChange={(opacity) => onChange({ opacity: opacity / 100 })}
					/>
				)}
				{fields.has("shadow") && (
					<Toggle
						label={t("properties.shadow")}
						checked={style.shadow}
						onChange={(shadow) => onChange({ shadow })}
					/>
				)}
			</Section>
			{stamps && (
				<Section title={t("properties.stamps")}>
					<div className="grid grid-cols-4 gap-1">
						{stamps.urls.map((url) => (
							<button
								type="button"
								key={url}
								onClick={() => stamps.onPickUrl(url)}
								className="flex h-10 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)]"
							>
								<img src={url} alt="" className="max-h-8 max-w-8" />
							</button>
						))}
					</div>
					<PanelButton onClick={stamps.onPickFile}>
						<ImagePlus size={14} />
						{t("properties.stampFromFile")}
					</PanelButton>
					{stamps.current && (
						<div className="flex items-center gap-2 text-xs text-[var(--muted)]">
							{t("properties.currentStamp")}
							<img src={stamps.current.src} alt="" className="max-h-8 max-w-8" />
						</div>
					)}
				</Section>
			)}
		</>
	);
}
