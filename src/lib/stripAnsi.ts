/** Strip CSI / OSC terminal escape sequences from log text. */
export function stripAnsi(input: string): string {
  // ESC[ ... final, ESC] ... BEL/ST, and other short ESC sequences
  return input
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\u001b[@-Z\\-_]/g, "");
}
