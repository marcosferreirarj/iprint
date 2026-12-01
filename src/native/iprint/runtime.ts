import type { IprintApi } from "./api";

/** `window.iprintAPI`, typed. A function rather than a constant so tests can stub the global. */
export function iprint(): IprintApi {
	return (window as unknown as { iprintAPI: IprintApi }).iprintAPI;
}
