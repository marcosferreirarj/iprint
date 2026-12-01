import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
	applyOperation,
	documentSize,
	duplicateItems,
	fitCanvas,
	refitCanvas,
} from "@/lib/image-document/geometry";
import {
	type ImageDocument,
	type ImageItem,
	type ImageOperation,
	type ItemKind,
	type ItemStyle,
	parseItemStyle,
	parseItems,
} from "@/lib/image-document/schema";
import type { Stamp } from "./creation";
import { EditorCanvas } from "./EditorCanvas";
import { ImagePanel } from "./ImagePanel";
import {
	canvasToPng,
	cursorStampUrls,
	flattenDocument,
	loadImage,
	pngDataUrl,
	stampFromUrl,
} from "./images";
import { PropertiesPanel } from "./PropertiesPanel";
import { Toolbar } from "./Toolbar";
import { StatusBar, TopBar } from "./TopBar";
import { isItemTool, presetStyle, savePreset, TOOLS, type Tool } from "./tools";
import { useEditorHistory } from "./useEditorHistory";
import { imageEditorApi, useImageEditorT } from "./useImageEditorT";
import { useRenderedDocument } from "./useRenderedDocument";

const CLIPBOARD_KEY = "iprint.imageEditor.clipboard";
const TEXT_KINDS: ReadonlySet<ItemKind> = new Set(["text", "textbox", "balloon"]);
const baseName = (file: string) => file.split(/[\\/]/).pop() ?? file;
const clampZoom = (zoom: number) => Math.min(16, Math.max(0.05, zoom));

function isEditingText(target: EventTarget | null) {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
	);
}

export function ImageEditorWindow() {
	const t = useImageEditorT();
	const api = imageEditorApi();
	const editor = useEditorHistory();
	const document = editor.history?.present ?? null;
	const rendered = useRenderedDocument(document);

	const [file, setFile] = useState(
		() => new URLSearchParams(window.location.search).get("file") ?? "",
	);
	const [siblings, setSiblings] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState<ImageDocument | null>(null);
	const [tool, setToolState] = useState<Tool>("select");
	const [toolStyle, setToolStyle] = useState<ItemStyle>(() => presetStyle("arrow"));
	const [selection, setSelection] = useState<Set<string>>(new Set());
	const [stamp, setStamp] = useState<Stamp | null>(null);
	const [zoom, setZoom] = useState(1);
	const [printUrl, setPrintUrl] = useState<string | null>(null);
	const scrollRef = useRef<HTMLDivElement>(null);
	const textRef = useRef<HTMLTextAreaElement>(null);
	const fitPending = useRef(true);
	const dirty = document !== null && document !== saved;
	const dirtyRef = useRef(dirty);
	dirtyRef.current = dirty;

	const load = useCallback(
		async (target: string) => {
			try {
				const loaded = await api.load(target);
				editor.reset(loaded.document);
				setSaved(loaded.document);
				setSiblings(loaded.siblings);
				setFile(target);
				setSelection(new Set());
				setError(null);
				fitPending.current = true;
			} catch (cause) {
				setError(String(cause));
			}
		},
		[api, editor.reset],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: loads the file of the URL once
	useEffect(() => {
		if (file) void load(file);
	}, []);

	useEffect(() => {
		window.document.title = file ? baseName(file) : "iprint";
	}, [file]);

	// Unsaved edits: the main process asks before the window closes (will-prevent-unload).
	useEffect(() => {
		const onBeforeUnload = (event: BeforeUnloadEvent) => {
			if (!dirtyRef.current) return;
			event.preventDefault();
			event.returnValue = "";
		};
		window.addEventListener("beforeunload", onBeforeUnload);
		return () => window.removeEventListener("beforeunload", onBeforeUnload);
	}, []);

	const fit = useCallback(() => {
		const box = scrollRef.current;
		if (!box || !rendered) return;
		setZoom(
			clampZoom(
				Math.min(
					1,
					(box.clientWidth - 32) / rendered.canvas.width,
					(box.clientHeight - 32) / rendered.canvas.height,
				),
			),
		);
	}, [rendered]);

	useEffect(() => {
		if (rendered && fitPending.current) {
			fitPending.current = false;
			fit();
		}
	}, [rendered, fit]);

	useEffect(() => {
		const box = scrollRef.current;
		if (!box) return;
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			setZoom((z) => clampZoom(z * (event.deltaY < 0 ? 1.1 : 1 / 1.1)));
		};
		box.addEventListener("wheel", onWheel, { passive: false });
		return () => box.removeEventListener("wheel", onWheel);
	}, []);

	const setTool = (next: Tool) => {
		setToolState(next);
		if (isItemTool(next)) {
			setToolStyle(presetStyle(next));
			setSelection(new Set());
		}
		if (next === "stamp" && !stamp) {
			stampFromUrl(cursorStampUrls()[0]).then(setStamp, () => undefined);
		}
	};

	const selectedItems = useMemo(
		() => document?.items.filter((item) => selection.has(item.id)) ?? [],
		[document, selection],
	);
	const single = selectedItems.length === 1 ? selectedItems[0] : null;
	const panelKind: ItemKind | null =
		selectedItems.length > 0 && selectedItems.every((i) => i.kind === selectedItems[0].kind)
			? selectedItems[0].kind
			: isItemTool(tool)
				? tool
				: null;
	const panelStyle = selectedItems.length > 0 ? selectedItems[0].style : toolStyle;

	const changeStyle = (patch: Partial<ItemStyle>) => {
		if (!panelKind) return;
		const next = { ...panelStyle, ...patch };
		savePreset(panelKind, next);
		if (selectedItems.length === 0) {
			setToolStyle(next);
			return;
		}
		editor.apply(
			(doc) => ({
				...doc,
				items: doc.items.map((item) =>
					selection.has(item.id) ? { ...item, style: { ...item.style, ...patch } } : item,
				),
			}),
			`style:${[...selection].join()}:${Object.keys(patch).join()}`,
		);
	};

	const changeText = (text: string) => {
		if (!single) return;
		editor.apply(
			(doc) => ({ ...doc, items: doc.items.map((i) => (i.id === single.id ? { ...i, text } : i)) }),
			`text:${single.id}`,
		);
	};

	const focusText = () => setTimeout(() => textRef.current?.focus(), 0);

	const onCreated = (item: ImageItem) => {
		if (item.kind === "freehand" || item.kind === "highlighter") return;
		setSelection(new Set([item.id]));
		if (TEXT_KINDS.has(item.kind)) focusText();
	};

	const onPickColor = (color: string) => {
		if (!panelKind) return;
		changeStyle(panelKind === "text" ? { textColor: color } : { color });
		toast(t("messages.colorPicked", { color }));
	};

	const applyOp = (op: ImageOperation) => {
		editor.apply((doc) => applyOperation(doc, op));
		setSelection(new Set());
	};

	const flatten = async () => {
		if (!document) throw new Error("Nothing to save");
		return flattenDocument(document);
	};

	const run = async (action: () => Promise<unknown>) => {
		try {
			await action();
		} catch (cause) {
			toast.error(String(cause instanceof Error ? cause.message : cause));
		}
	};

	const save = () =>
		run(async () => {
			if (!document) return;
			await api.save(file, await canvasToPng(await flatten()), document);
			setSaved(document);
			toast.success(t("messages.saved"));
		});

	const saveAs = () =>
		run(async () => {
			if (!document) return;
			const target = await api.saveAs(file, await canvasToPng(await flatten()), document);
			if (!target) return;
			setSaved(document);
			setFile(target);
			toast.success(t("messages.saved"));
		});

	const copyImage = () =>
		run(async () => {
			await api.copyImage(await canvasToPng(await flatten()));
			toast.success(t("messages.copied"));
		});

	const copyAndClose = () =>
		run(async () => {
			if (!document) return;
			const png = await canvasToPng(await flatten());
			if (dirty) await api.save(file, png, document);
			setSaved(document);
			dirtyRef.current = false;
			await api.copyImage(png);
			await api.close();
		});

	const print = () =>
		run(async () => {
			setPrintUrl((await flatten()).toDataURL("image/png"));
			// Two frames: the print-only image must be committed and laid out first.
			for (let i = 0; i < 2; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
			await api.print();
			setPrintUrl(null);
		});

	const openExternal = () =>
		run(async () => {
			const picked = await api.pickFile();
			if (picked) await api.openWindow(picked);
		});

	const replaceImage = () =>
		run(async () => {
			const picked = await api.pickFile();
			if (!picked) return;
			const image = await api.readImage(picked);
			// The operations belonged to the old image; the items stay where they are.
			editor.apply((doc) => ({ ...doc, image, operations: [] }));
		});

	const pickStampFile = () =>
		run(async () => {
			const picked = await api.pickFile();
			if (!picked) return;
			const image = await api.readImage(picked);
			setStamp({
				src: pngDataUrl(image.data),
				width: image.width,
				height: image.height,
			});
		});

	const navigate = (delta: number) => {
		const next = siblings[siblings.indexOf(file) + delta];
		if (!next || (dirty && !window.confirm(t("messages.discardChanges")))) return;
		void load(next);
	};

	const copyItems = () => {
		const json = JSON.stringify(selectedItems);
		localStorage.setItem(CLIPBOARD_KEY, json);
		// Replaces an image left on the system clipboard, which a Ctrl+V would paste instead.
		navigator.clipboard.writeText(json).catch(() => undefined);
	};

	/** A copied screenshot pasted as an image beside the one being edited (below a wide one, to
	 *  the right of a tall one); the canvas grows to fit and follows it when it is dragged. */
	const pasteImage = (file: File) =>
		run(async () => {
			const src = await new Promise<string>((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(String(reader.result));
				reader.onerror = () => reject(reader.error);
				reader.readAsDataURL(file);
			});
			const image = await loadImage(src);
			const id = crypto.randomUUID();
			editor.apply((doc) => {
				const size = documentSize(doc);
				const at = size.width >= size.height ? { x: 0, y: size.height } : { x: size.width, y: 0 };
				const item: ImageItem = {
					id,
					kind: "stamp",
					points: [at, { x: at.x + image.naturalWidth, y: at.y + image.naturalHeight }],
					text: "",
					src,
					style: parseItemStyle({ shadow: false }),
				};
				return fitCanvas({ ...doc, items: [...doc.items, item] });
			});
			setTool("select");
			setSelection(new Set([id]));
		});

	const pasteItems = () => {
		let raw: unknown = [];
		try {
			raw = JSON.parse(localStorage.getItem(CLIPBOARD_KEY) ?? "[]");
		} catch {
			return;
		}
		const items = parseItems(raw);
		if (items.length === 0) return;
		const copies = duplicateItems(items, new Set(items.map((i) => i.id)), { x: 12, y: 12 }, () =>
			crypto.randomUUID(),
		);
		editor.apply((doc) => ({ ...doc, items: [...doc.items, ...copies] }));
		localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(copies));
		setSelection(new Set(copies.map((c) => c.id)));
	};

	const deleteSelection = () => {
		if (selection.size === 0) return;
		editor.apply((doc) =>
			refitCanvas({ ...doc, items: doc.items.filter((i) => !selection.has(i.id)) }),
		);
		setSelection(new Set());
	};

	const keyHandler = useRef<(event: KeyboardEvent) => void>(() => undefined);
	keyHandler.current = (event: KeyboardEvent) => {
		if (isEditingText(event.target)) return;
		const ctrl = event.ctrlKey || event.metaKey;
		const key = event.key.toLowerCase();
		const handled = (() => {
			if (ctrl && key === "z" && !event.shiftKey) return editor.undo();
			if (ctrl && (key === "y" || (key === "z" && event.shiftKey))) return editor.redo();
			if (ctrl && key === "s") return event.shiftKey ? saveAs() : save();
			if (ctrl && key === "c") return selection.size > 0 ? copyItems() : copyImage();
			if (ctrl && key === "p") return print();
			if (ctrl && key === "o") return openExternal();
			if (ctrl && key === "a") return setSelection(new Set(document?.items.map((i) => i.id)));
			if (key === "delete" || key === "backspace") return deleteSelection();
			if (key === "escape") {
				setSelection(new Set());
				return setTool("select");
			}
			const shortcut = !ctrl && !event.altKey && TOOLS.find((entry) => entry.key === key);
			if (shortcut) return setTool(shortcut.tool);
			return false;
		})();
		if (handled !== false) event.preventDefault();
	};
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => keyHandler.current(event);
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	// Ctrl+V is the paste event, not a keydown: only the event carries the clipboard's image.
	const pasteHandler = useRef<(event: ClipboardEvent) => void>(() => undefined);
	pasteHandler.current = (event: ClipboardEvent) => {
		if (isEditingText(event.target)) return;
		event.preventDefault();
		const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
		if (file) void pasteImage(file);
		else pasteItems();
	};
	useEffect(() => {
		const onPaste = (event: ClipboardEvent) => pasteHandler.current(event);
		window.addEventListener("paste", onPaste);
		return () => window.removeEventListener("paste", onPaste);
	}, []);

	if (error) {
		return (
			<div className="flex h-screen items-center justify-center bg-[var(--bg)] p-8 text-sm text-[var(--danger)]">
				{t("messages.loadFailed")}: {error}
			</div>
		);
	}

	const index = siblings.indexOf(file);
	return (
		<>
			<div className="flex h-screen flex-col bg-[var(--bg)] text-[var(--fg)] print:hidden">
				<TopBar
					t={t}
					fileName={baseName(file)}
					dirty={dirty}
					position={{ index, count: siblings.length }}
					canUndo={(editor.history?.past.length ?? 0) > 0}
					canRedo={(editor.history?.future.length ?? 0) > 0}
					onPrevious={() => navigate(-1)}
					onNext={() => navigate(1)}
					onUndo={editor.undo}
					onRedo={editor.redo}
					onOpen={openExternal}
					onCopy={copyImage}
					onPrint={print}
					onSaveAs={saveAs}
					onSave={save}
					onCopyAndClose={copyAndClose}
				/>
				<div className="flex min-h-0 flex-1">
					<Toolbar t={t} tool={tool} onTool={setTool} />
					<div
						ref={scrollRef}
						className="flex min-w-0 flex-1 overflow-auto bg-[var(--surface-2)] p-4"
					>
						{document && rendered && (
							<EditorCanvas
								document={document}
								rendered={rendered}
								zoom={zoom}
								tool={tool}
								selection={selection}
								toolStyle={toolStyle}
								stamp={stamp}
								onSelect={setSelection}
								onPreview={editor.preview}
								onCommit={editor.commit}
								onApplyOperation={applyOp}
								onPickColor={onPickColor}
								onCreated={onCreated}
								onEditText={(id) => {
									setSelection(new Set([id]));
									focusText();
								}}
							/>
						)}
					</div>
					<aside className="w-64 shrink-0 overflow-y-auto border-l border-[var(--border)] bg-[var(--surface)]">
						{panelKind && (
							<PropertiesPanel
								t={t}
								kind={panelKind}
								style={panelStyle}
								onChange={changeStyle}
								text={single?.text}
								onTextChange={single && TEXT_KINDS.has(single.kind) ? changeText : undefined}
								textRef={textRef}
								stamps={
									tool === "stamp" && selectedItems.length === 0
										? {
												urls: cursorStampUrls(),
												current: stamp,
												onPickUrl: (url) => void run(() => stampFromUrl(url).then(setStamp)),
												onPickFile: pickStampFile,
											}
										: undefined
								}
							/>
						)}
						{!panelKind && document && rendered && (
							<ImagePanel
								t={t}
								size={rendered.size}
								effects={document.effects}
								onOperation={applyOp}
								onEffects={(effects) => editor.apply((doc) => ({ ...doc, effects }), "effects")}
								onReplaceImage={replaceImage}
							/>
						)}
					</aside>
				</div>
				<StatusBar
					t={t}
					width={rendered?.canvas.width ?? 0}
					height={rendered?.canvas.height ?? 0}
					zoom={zoom}
					onZoom={(z) => setZoom(clampZoom(z))}
					onFit={fit}
				/>
			</div>
			{printUrl && <img src={printUrl} alt="" className="hidden max-w-full print:block" />}
		</>
	);
}
