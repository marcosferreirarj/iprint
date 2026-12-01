import { ImageUp, RotateCcw, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import type { Size } from "@/lib/image-document/geometry";
import type { ImageEffects, ImageOperation } from "@/lib/image-document/schema";
import { ColorField, NumberField, PanelButton, Section, Toggle } from "./controls";
import type { EditorT } from "./useImageEditorT";

export interface ImagePanelProps {
	t: EditorT;
	size: Size;
	effects: ImageEffects;
	onOperation(op: ImageOperation): void;
	onEffects(effects: ImageEffects): void;
	onReplaceImage(): void;
}

function SizeInputs({
	t,
	value,
	onChange,
}: {
	t: EditorT;
	value: Size;
	onChange(size: Size): void;
}) {
	const input = (key: keyof Size) => (
		<input
			type="number"
			min={1}
			max={50000}
			aria-label={t(`image.${key}`)}
			className="w-20 rounded border border-[var(--border)] bg-[var(--surface-1)] px-1 text-right text-xs text-[var(--fg)]"
			value={value[key]}
			onChange={(e) =>
				onChange({ ...value, [key]: Math.max(1, Math.round(Number(e.target.value) || 1)) })
			}
		/>
	);
	return (
		<span className="flex items-center gap-1 text-xs text-[var(--muted)]">
			{input("width")}×{input("height")}
		</span>
	);
}

export function ImagePanel({
	t,
	size,
	effects,
	onOperation,
	onEffects,
	onReplaceImage,
}: ImagePanelProps) {
	const { width, height } = size;
	const [resize, setResize] = useState(size);
	const [keepRatio, setKeepRatio] = useState(true);
	const [canvas, setCanvas] = useState(size);
	const [background, setBackground] = useState("#ffffff");
	useEffect(() => {
		setResize({ width, height });
		setCanvas({ width, height });
	}, [width, height]);

	const setEffect = <K extends keyof ImageEffects>(
		key: K,
		patch: Partial<ImageEffects[K]> | boolean,
	) =>
		onEffects({
			...effects,
			[key]: typeof patch === "boolean" ? patch : { ...(effects[key] as object), ...patch },
		});

	const resizeTo = (next: Size) => {
		if (!keepRatio) return setResize(next);
		if (next.width !== resize.width) {
			setResize({
				width: next.width,
				height: Math.max(1, Math.round((next.width * size.height) / size.width)),
			});
		} else {
			setResize({
				width: Math.max(1, Math.round((next.height * size.width) / size.height)),
				height: next.height,
			});
		}
	};

	return (
		<>
			<Section title={t("image.rotate")}>
				<div className="flex gap-1">
					<PanelButton
						onClick={() => onOperation({ type: "rotate", angle: 270 })}
						title={t("image.rotateLeft")}
					>
						<RotateCcw size={14} />
					</PanelButton>
					<PanelButton
						onClick={() => onOperation({ type: "rotate", angle: 90 })}
						title={t("image.rotateRight")}
					>
						<RotateCw size={14} />
					</PanelButton>
					<PanelButton onClick={() => onOperation({ type: "rotate", angle: 180 })}>
						180°
					</PanelButton>
				</div>
			</Section>
			<Section title={t("image.resize")}>
				<SizeInputs t={t} value={resize} onChange={resizeTo} />
				<Toggle label={t("image.keepRatio")} checked={keepRatio} onChange={setKeepRatio} />
				<PanelButton onClick={() => onOperation({ type: "resize", ...resize })}>
					{t("image.apply")}
				</PanelButton>
			</Section>
			<Section title={t("image.canvasSize")}>
				<SizeInputs t={t} value={canvas} onChange={setCanvas} />
				<ColorField label={t("image.background")} value={background} onChange={setBackground} />
				<PanelButton
					onClick={() =>
						onOperation({
							type: "canvas",
							...canvas,
							offsetX: Math.round((canvas.width - size.width) / 2),
							offsetY: Math.round((canvas.height - size.height) / 2),
							background,
						})
					}
				>
					{t("image.apply")}
				</PanelButton>
			</Section>
			<Section title={t("effects.title")}>
				<Toggle
					label={t("effects.border")}
					checked={effects.border.enabled}
					onChange={(enabled) => setEffect("border", { enabled })}
				/>
				{effects.border.enabled && (
					<>
						<NumberField
							label={t("effects.width")}
							value={effects.border.width}
							min={1}
							max={50}
							onChange={(width) => setEffect("border", { width })}
						/>
						<ColorField
							label={t("properties.color")}
							value={effects.border.color}
							onChange={(color) => setEffect("border", { color })}
						/>
					</>
				)}
				<Toggle
					label={t("effects.roundedCorners")}
					checked={effects.roundedCorners.enabled}
					onChange={(enabled) => setEffect("roundedCorners", { enabled })}
				/>
				{effects.roundedCorners.enabled && (
					<NumberField
						label={t("properties.radius")}
						value={effects.roundedCorners.radius}
						min={1}
						max={200}
						onChange={(radius) => setEffect("roundedCorners", { radius })}
					/>
				)}
				<Toggle
					label={t("effects.tornEdge")}
					checked={effects.tornEdge.enabled}
					onChange={(enabled) => setEffect("tornEdge", { enabled })}
				/>
				{effects.tornEdge.enabled && (
					<>
						<NumberField
							label={t("effects.size")}
							value={effects.tornEdge.size}
							min={2}
							max={60}
							onChange={(s) => setEffect("tornEdge", { size: s })}
						/>
						<div className="flex flex-wrap gap-1">
							{(["top", "right", "bottom", "left"] as const).map((side) => (
								<PanelButton
									key={side}
									active={effects.tornEdge[side]}
									onClick={() => setEffect("tornEdge", { [side]: !effects.tornEdge[side] })}
								>
									{t(`effects.sides.${side}`)}
								</PanelButton>
							))}
						</div>
					</>
				)}
				<Toggle
					label={t("effects.shadow")}
					checked={effects.shadow.enabled}
					onChange={(enabled) => setEffect("shadow", { enabled })}
				/>
				{effects.shadow.enabled && (
					<NumberField
						label={t("effects.blur")}
						value={effects.shadow.blur}
						min={0}
						max={80}
						onChange={(blur) => setEffect("shadow", { blur })}
					/>
				)}
				<Toggle
					label={t("effects.reflection")}
					checked={effects.reflection.enabled}
					onChange={(enabled) => setEffect("reflection", { enabled })}
				/>
				{effects.reflection.enabled && (
					<NumberField
						label={t("effects.size")}
						value={Math.round(effects.reflection.size * 100)}
						min={5}
						max={100}
						onChange={(s) => setEffect("reflection", { size: s / 100 })}
					/>
				)}
				<Toggle
					label={t("effects.grayscale")}
					checked={effects.grayscale}
					onChange={(on) => setEffect("grayscale", on)}
				/>
			</Section>
			<Section title={t("image.base")}>
				<PanelButton onClick={onReplaceImage}>
					<ImageUp size={14} />
					{t("image.replace")}
				</PanelButton>
			</Section>
		</>
	);
}
