import "server-only";
import { StoreError } from "./server";

// A voice answer from the browser: 16 kHz mono WAV, max 4 MB (about 2 minutes).
export async function readRecording(request: Request) {
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader)
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4 * 1024 * 1024) {
        await reader.cancel();
        throw new StoreError("The recording is too long (2 minutes at most).", 413);
      }
      chunks.push(value);
    }
  return Buffer.concat(chunks);
}
export function checkRecording(audio: Buffer) {
  if (audio.length < 1000 || audio.subarray(0, 4).toString("ascii") !== "RIFF" || audio.subarray(8, 12).toString("ascii") !== "WAVE")
    throw new StoreError("Send a WAV recording.");
}
