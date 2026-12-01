import { useEffect, useMemo, useState } from "react";
import { documentSize } from "@/lib/image-document/geometry";
import { effectsLayout, renderBase, renderDocument } from "@/lib/image-document/render";
import type { ImageDocument } from "@/lib/image-document/schema";
import { loadImage, pngDataUrl } from "./images";

/**
 * The document rendered exactly as it will be saved, plus where the image sits inside the output
 * (effects such as a shadow add room around it). The base image with its operations is cached
 * and only redrawn when those change; items are redrawn on every change.
 */
export function useRenderedDocument(document: ImageDocument | null) {
	const [base, setBase] = useState<{ data: string; image: HTMLImageElement } | null>(null);
	const [stamps, setStamps] = useState<ReadonlyMap<string, HTMLImageElement>>(new Map());
	const data = document?.image.data;

	useEffect(() => {
		if (!data) return;
		let live = true;
		loadImage(pngDataUrl(data)).then(
			(image) => live && setBase({ data, image }),
			(error) => console.error("[image-editor] base image:", error),
		);
		return () => {
			live = false;
		};
	}, [data]);

	const stampSources = useMemo(
		() =>
			document?.items
				.filter((item) => item.kind === "stamp" && item.src && !stamps.has(item.src))
				.map((item) => item.src) ?? [],
		[document?.items, stamps],
	);
	useEffect(() => {
		for (const src of new Set(stampSources)) {
			loadImage(src).then(
				(image) => setStamps((current) => new Map(current).set(src, image)),
				() => undefined,
			);
		}
	}, [stampSources]);

	const image = document?.image;
	const operations = document?.operations;
	const baseCanvas = useMemo(
		() =>
			base && image && operations && base.data === image.data
				? renderBase(base.image, { image, operations })
				: null,
		[base, image, operations],
	);

	return useMemo(() => {
		if (!document || !baseCanvas) return null;
		return {
			canvas: renderDocument(document, baseCanvas, stamps),
			layout: effectsLayout(document.effects, documentSize(document)),
			size: documentSize(document),
		};
	}, [document, baseCanvas, stamps]);
}

export type RenderedDocument = NonNullable<ReturnType<typeof useRenderedDocument>>;
