// Sends one picture to the AI and prints the answer — for trying prompts/models without the camera loop.
// Run on the VM (watcher folder; Vertex logs in as the VM's service account):
//   set -a; . /etc/kavach/watcher.env; set +a; node scripts/try-ai.ts <picture.jpg> [camera instructions] [rule] …
// With OpenAI: TRY_PATH=<camera path> OPENAI_CAMERAS=<same path> in front of node.
import { readFileSync } from "node:fs";
import { GeminiProvider } from "../src/ai/gemini.ts";
import { aiFor } from "../src/ai/openai-camera.ts";

const [file, instructions = "A CCTV camera in a business.", ...rules] = process.argv.slice(2);
if (!file) throw new Error("usage: scripts/try-ai.ts <picture.jpg> [instructions] [rule …]");

const r = await aiFor(process.env.TRY_PATH ?? "", new GeminiProvider()).describe({ jpeg: readFileSync(file), instructions, rules });
console.log(JSON.stringify(r.scene, null, 2));
console.log(`\n${r.model} · ${r.ms} ms · ${r.inputTokens} in / ${r.outputTokens} out · $${r.costUsd.toFixed(6)}`);
