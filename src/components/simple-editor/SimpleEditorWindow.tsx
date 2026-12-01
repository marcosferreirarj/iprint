import { FolderOpen, Pause, Play, Scissors, X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toFileUrl } from "@/components/video-editor/projectPersistence";
import { iprint } from "@/native/iprint/runtime";
import type {
	SimpleEditorRecording,
	SimpleExportFormat,
	TimeRange,
} from "@/native/iprint/simpleEditor";
import { TimelineBar } from "./TimelineBar";
import { addCut, formatTime, keptSegments, MIN_RANGE_SEC, playableTime } from "./timeline";
import { useSimpleEditorT } from "./useT";

type ExportState =
	| { phase: "idle" }
	| { phase: "running"; fraction: number }
	| { phase: "saved"; path: string }
	| { phase: "cancelled" }
	| { phase: "error"; message: string };

const GIF_FPS = [10, 15, 20, 30];
const GIF_WIDTHS = [480, 640, 800, 1024, 1280];

const api = () => iprint().simpleEditor;

/** Ignore shortcuts while the user types in a form control. */
function isTyping(target: EventTarget | null): boolean {
	return target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName);
}

export function SimpleEditorWindow() {
	const t = useSimpleEditorT();
	const videoRef = useRef<HTMLVideoElement>(null);
	const [recording, setRecording] = useState<SimpleEditorRecording | null | undefined>(undefined);
	const [loadFailed, setLoadFailed] = useState(false);
	const [duration, setDuration] = useState(0);
	const [currentTime, setCurrentTime] = useState(0);
	const [playing, setPlaying] = useState(false);
	const [inPoint, setInPoint] = useState(0);
	const [outPoint, setOutPoint] = useState(0);
	const [cuts, setCuts] = useState<TimeRange[]>([]);
	const [selection, setSelection] = useState<TimeRange | null>(null);
	const [format, setFormat] = useState<SimpleExportFormat>("mp4");
	const [gifFps, setGifFps] = useState(15);
	const [gifWidth, setGifWidth] = useState(800);
	const [includeWebcam, setIncludeWebcam] = useState(true);
	const [exportState, setExportState] = useState<ExportState>({ phase: "idle" });

	const segments = useMemo(() => keptSegments(inPoint, outPoint, cuts), [inPoint, outPoint, cuts]);
	const keptDuration = segments.reduce((sum, s) => sum + s.end - s.start, 0);
	const exporting = exportState.phase === "running";

	useEffect(() => {
		document.title = t("title");
	}, [t]);

	useEffect(() => {
		api()
			.load()
			.then(setRecording)
			.catch(() => {
				setRecording(null);
				setLoadFailed(true);
			});
	}, []);

	useEffect(
		() =>
			api().onExportProgress(({ fraction }) => {
				setExportState((s) => (s.phase === "running" ? { phase: "running", fraction } : s));
			}),
		[],
	);

	// An area recording previews cropped, as it will be saved.
	useEffect(() => {
		const video = videoRef.current;
		const area = recording?.area;
		if (!video) return;
		if (!area) {
			video.style.removeProperty("object-view-box");
			return;
		}
		const pctOf = (v: number, total: number) => `${(Math.max(0, v) / total) * 100}%`;
		const right = area.displayWidth - area.x - area.width;
		const bottom = area.displayHeight - area.y - area.height;
		video.style.setProperty(
			"object-view-box",
			`inset(${pctOf(area.y, area.displayHeight)} ${pctOf(right, area.displayWidth)} ${pctOf(bottom, area.displayHeight)} ${pctOf(area.x, area.displayWidth)})`,
		);
	}, [recording]);

	const seek = useCallback((time: number) => {
		const video = videoRef.current;
		if (!video) return;
		video.currentTime = time;
		setCurrentTime(time);
	}, []);

	// While playing, skip the cut parts and stop after the last kept one.
	useEffect(() => {
		if (!playing) return;
		let frame = 0;
		const tick = () => {
			const video = videoRef.current;
			if (!video) return;
			const next = playableTime(video.currentTime, segments);
			if (next === null) {
				video.pause();
				return;
			}
			if (next - video.currentTime > 0.01) video.currentTime = next;
			setCurrentTime(video.currentTime);
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [playing, segments]);

	const togglePlay = useCallback(() => {
		const video = videoRef.current;
		if (!video || segments.length === 0) return;
		if (!video.paused) {
			video.pause();
			return;
		}
		const start = playableTime(video.currentTime, segments) ?? segments[0].start;
		video.currentTime = start;
		void video.play();
	}, [segments]);

	const updateIn = useCallback(
		(time: number) => setInPoint(Math.max(0, Math.min(time, outPoint - MIN_RANGE_SEC))),
		[outPoint],
	);
	const updateOut = useCallback(
		(time: number) => setOutPoint(Math.min(duration, Math.max(time, inPoint + MIN_RANGE_SEC))),
		[duration, inPoint],
	);

	const cutSelection = useCallback(() => {
		if (!selection) return;
		setCuts((current) => addCut(current, selection));
		setSelection(null);
	}, [selection]);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (isTyping(event.target) || exporting) return;
			const key = event.key.toLowerCase();
			const now = videoRef.current?.currentTime ?? 0;
			if (event.key === " ") togglePlay();
			else if (key === "i") updateIn(now);
			else if (key === "o") updateOut(now);
			else if (event.key === "Delete" || event.key === "Backspace") cutSelection();
			else if (event.key === "Escape") setSelection(null);
			else return;
			event.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [togglePlay, updateIn, updateOut, cutSelection, exporting]);

	const onMetadata = () => {
		const video = videoRef.current;
		if (!video) return;
		// A MediaRecorder WebM can report no duration until the end has been seen once.
		if (!Number.isFinite(video.duration)) {
			video.currentTime = Number.MAX_SAFE_INTEGER;
			return;
		}
		setDuration(video.duration);
		setInPoint(0);
		setOutPoint(video.duration);
		setCuts([]);
		setSelection(null);
		video.currentTime = 0;
	};

	const onDurationChange = () => {
		const video = videoRef.current;
		if (video && Number.isFinite(video.duration) && duration === 0) onMetadata();
	};

	const openFile = async () => {
		const picked = await api().openFile();
		if (picked) {
			setLoadFailed(false);
			setExportState({ phase: "idle" });
			setRecording(picked);
		}
	};

	const save = async () => {
		setExportState({ phase: "running", fraction: 0 });
		const result = await api().export({
			format,
			segments,
			includeWebcam,
			...(format === "gif" ? { gif: { fps: gifFps, width: gifWidth } } : {}),
		});
		if (result.status === "saved") setExportState({ phase: "saved", path: result.path });
		else if (result.status === "cancelled") setExportState({ phase: "cancelled" });
		else setExportState({ phase: "error", message: result.message });
	};

	if (recording === undefined) {
		return <Centered>{t("loading")}</Centered>;
	}
	if (recording === null) {
		return (
			<Centered>
				<p>{t(loadFailed ? "loadFailed" : "noRecording")}</p>
				<Button onClick={openFile}>
					<FolderOpen />
					{t("openVideo")}
				</Button>
			</Centered>
		);
	}

	const range = (r: TimeRange) => `${formatTime(r.start)}–${formatTime(r.end)}`;

	return (
		<div className="flex h-screen flex-col gap-3 bg-[var(--bg,#0b0b0f)] p-4 text-[var(--fg,#f4f4f5)]">
			<header className="flex items-center justify-between gap-3">
				<h1 className="truncate text-sm font-medium" title={recording.screenVideoPath}>
					{recording.screenVideoPath.split(/[\\/]/).pop()}
				</h1>
				<Button variant="ghost" size="sm" onClick={openFile} disabled={exporting}>
					<FolderOpen />
					{t("openVideo")}
				</Button>
			</header>

			<div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-black">
				<video
					ref={videoRef}
					src={toFileUrl(recording.screenVideoPath)}
					className="h-full w-full object-contain"
					onLoadedMetadata={onMetadata}
					onDurationChange={onDurationChange}
					onPlay={() => setPlaying(true)}
					onPause={() => setPlaying(false)}
					onSeeked={() => setCurrentTime(videoRef.current?.currentTime ?? 0)}
					onError={() => setLoadFailed(true)}
				>
					<track kind="captions" />
				</video>
			</div>
			{loadFailed && <p className="text-sm text-red-400">{t("loadFailed")}</p>}

			<div className="flex flex-wrap items-center gap-2">
				<Button
					size="icon"
					onClick={togglePlay}
					aria-label={t(playing ? "pause" : "play")}
					disabled={exporting}
				>
					{playing ? <Pause /> : <Play />}
				</Button>
				<span className="font-mono text-xs tabular-nums">
					{formatTime(currentTime)} / {formatTime(duration)}
				</span>
				<Button
					variant="outline"
					size="sm"
					onClick={() => updateIn(currentTime)}
					disabled={exporting}
				>
					{t("setIn")} (I)
				</Button>
				<Button
					variant="outline"
					size="sm"
					onClick={() => updateOut(currentTime)}
					disabled={exporting}
				>
					{t("setOut")} (O)
				</Button>
				<Button
					variant="outline"
					size="sm"
					onClick={cutSelection}
					disabled={!selection || exporting}
				>
					<Scissors />
					{t("deleteSelection")} (Del)
				</Button>
				<span className="ml-auto text-xs opacity-80">
					{segments.length > 0
						? t("kept", { duration: formatTime(keptDuration) })
						: t("nothingKept")}
				</span>
			</div>

			<TimelineBar
				duration={duration}
				currentTime={currentTime}
				inPoint={inPoint}
				outPoint={outPoint}
				cuts={cuts}
				selection={selection}
				onSeek={seek}
				onSelect={setSelection}
				onInPoint={updateIn}
				onOutPoint={updateOut}
			/>
			<p className="text-xs opacity-70">{t("selectHint")}</p>

			{cuts.length > 0 && (
				<div className="flex flex-wrap items-center gap-2 text-xs">
					<span className="opacity-80">{t("removedRanges")}:</span>
					{cuts.map((cut, index) => (
						<button
							type="button"
							key={`${cut.start}-${cut.end}`}
							className="inline-flex items-center gap-1 rounded bg-[var(--surface-2)] px-2 py-1 hover:bg-[var(--surface-3)]"
							aria-label={t("restore", { range: range(cut) })}
							disabled={exporting}
							onClick={() => setCuts((c) => c.filter((_, i) => i !== index))}
						>
							{range(cut)}
							<X className="size-3" />
						</button>
					))}
				</div>
			)}

			{recording.area && <p className="text-xs opacity-70">{t("areaNote")}</p>}

			<footer className="flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-3 text-sm">
				<label className="flex items-center gap-2">
					{t("format")}
					<select
						className="rounded bg-[var(--surface-2)] px-2 py-1"
						value={format}
						disabled={exporting}
						onChange={(e) => setFormat(e.target.value as SimpleExportFormat)}
					>
						<option value="mp4">MP4</option>
						<option value="gif">GIF</option>
					</select>
				</label>
				{format === "gif" && (
					<>
						<label className="flex items-center gap-2">
							{t("fps")}
							<select
								className="rounded bg-[var(--surface-2)] px-2 py-1"
								value={gifFps}
								disabled={exporting}
								onChange={(e) => setGifFps(Number(e.target.value))}
							>
								{GIF_FPS.map((fps) => (
									<option key={fps} value={fps}>
										{fps}
									</option>
								))}
							</select>
						</label>
						<label className="flex items-center gap-2">
							{t("width")}
							<select
								className="rounded bg-[var(--surface-2)] px-2 py-1"
								value={gifWidth}
								disabled={exporting}
								onChange={(e) => setGifWidth(Number(e.target.value))}
							>
								{GIF_WIDTHS.map((width) => (
									<option key={width} value={width}>
										{width}
									</option>
								))}
							</select>
						</label>
					</>
				)}
				{recording.webcamVideoPath && (
					<label className="flex items-center gap-2">
						<input
							type="checkbox"
							checked={includeWebcam}
							disabled={exporting}
							onChange={(e) => setIncludeWebcam(e.target.checked)}
						/>
						{t("includeWebcam")}
					</label>
				)}

				<div className="ml-auto flex items-center gap-3">
					<ExportStatus state={exportState} />
					{exporting ? (
						<Button variant="outline" onClick={() => void api().cancelExport()}>
							{t("cancel")}
						</Button>
					) : (
						<Button onClick={save} disabled={segments.length === 0 || duration === 0}>
							{t("save")}
						</Button>
					)}
				</div>
			</footer>
		</div>
	);
}

function ExportStatus({ state }: { state: ExportState }) {
	const t = useSimpleEditorT();
	switch (state.phase) {
		case "running": {
			const percent = Math.round(state.fraction * 100);
			return (
				<div className="flex items-center gap-2" role="status">
					<progress className="h-2 w-40" max={100} value={percent} />
					<span className="tabular-nums">{t("saving", { percent })}</span>
				</div>
			);
		}
		case "saved":
			return (
				<span role="status" className="flex items-center gap-2">
					{t("saved")}
					<Button variant="link" size="sm" onClick={() => void api().showInFolder(state.path)}>
						{t("showInFolder")}
					</Button>
				</span>
			);
		case "cancelled":
			return <span role="status">{t("cancelled")}</span>;
		case "error":
			return (
				<span role="alert" className="max-w-md truncate text-red-400" title={state.message}>
					{t("exportFailed", { message: state.message })}
				</span>
			);
		default:
			return null;
	}
}

function Centered({ children }: { children: ReactNode }) {
	return (
		<div className="flex h-screen flex-col items-center justify-center gap-4 bg-[var(--bg,#0b0b0f)] text-sm text-[var(--fg,#f4f4f5)]">
			{children}
		</div>
	);
}
