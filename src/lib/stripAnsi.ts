/** Strip CSI / OSC terminal escape sequences from log text. */
export function stripAnsi(input: string): string {
  const esc = String.fromCharCode(0x1b);
  const bel = String.fromCharCode(0x07);
  // ESC[ ... final, ESC] ... BEL/ST, and other short ESC sequences
  return input
    .replace(new RegExp(`${esc}\\[[0-9;?]*[ -/]*[@-~]`, "g"), "")
    .replace(new RegExp(`${esc}\\][^${bel}]*(?:${bel}|${esc}\\\\)`, "g"), "")
    .replace(new RegExp(`${esc}[@-Z\\\\-_]`, "g"), "");
}
