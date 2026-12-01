import { Check, Copy, ExternalLink, ScanLine } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useScopedT } from "@/contexts/I18nContext";
import type { I18nNamespace } from "@/i18n/config";
import type { DecodedCode } from "@/native/iprint/codes";
import { iprint } from "@/native/iprint/runtime";

/** Same rule as the main process enforces in `codes:open-url`; here it only decides whether to offer Open. */
function isWebUrl(text: string): boolean {
	try {
		return ["http:", "https:"].includes(new URL(text.trim()).protocol);
	} catch {
		return false;
	}
}

export function CodesResultWindow() {
	// shortcut: cast until "codes" is added to I18N_NAMESPACES (the JSON loads either way).
	const t = useScopedT("codes" as I18nNamespace);
	const [codes, setCodes] = useState<DecodedCode[] | null>(null);
	const [copied, setCopied] = useState<number | null>(null);

	useEffect(() => {
		iprint()
			.codes.getResult()
			.then((result) => setCodes(result ?? []))
			.catch(() => setCodes([]));
	}, []);

	useEffect(() => {
		document.title = t("title");
	}, [t]);

	const copy = async (index: number, text: string) => {
		await iprint().codes.copyText(text);
		setCopied(index);
	};

	return (
		<div className="flex h-screen flex-col gap-3 bg-[var(--bg)] p-4 text-[var(--fg)]">
			<h1 className="flex items-center gap-2 text-sm font-semibold">
				<ScanLine className="size-4" aria-hidden />
				{t("title")}
			</h1>
			{codes === null ? (
				<p className="text-sm text-[var(--fg-2)]">{t("reading")}</p>
			) : codes.length === 0 ? (
				<div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
					<p className="text-sm font-medium">{t("nothingFound")}</p>
					<p className="text-xs text-[var(--fg-2)]">{t("nothingFoundHint")}</p>
				</div>
			) : (
				<ul className="flex flex-1 flex-col gap-2 overflow-y-auto">
					{codes.map((code, index) => (
						<li
							key={index}
							className="flex flex-col gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3"
						>
							<span className="text-[11px] uppercase tracking-wide text-[var(--fg-2)]">
								{code.format}
							</span>
							<p className="select-text whitespace-pre-wrap break-all font-mono text-[13px]">
								{code.text}
							</p>
							<div className="flex gap-2">
								<Button size="sm" variant="secondary" onClick={() => void copy(index, code.text)}>
									{copied === index ? <Check aria-hidden /> : <Copy aria-hidden />}
									{copied === index ? t("copied") : t("copy")}
								</Button>
								{isWebUrl(code.text) && (
									<Button
										size="sm"
										variant="outline"
										title={code.text.trim()}
										onClick={() => void iprint().codes.openUrl(code.text)}
									>
										<ExternalLink aria-hidden />
										{t("openLink")}
									</Button>
								)}
							</div>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
