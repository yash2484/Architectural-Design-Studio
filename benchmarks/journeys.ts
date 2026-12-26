// Serves the built studio on a free local port and runs every browser journey against it, or the part or group that is named.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
if (!existsSync(path("../studio/dist/workspace.html"))) throw new Error("Run npm run build first.");
const server = await preview({
  root: path("../studio"),
  logLevel: "warn",
  preview: { host: "127.0.0.1", port: 5400 },
});
try {
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error("The preview server has no local address.");
  const run = spawn(process.execPath, [path("./workspace.cjs"), url, ...process.argv.slice(2)], { stdio: "inherit" });
  process.exitCode = await new Promise<number>((resolve, reject) => {
    run.on("error", reject);
    run.on("exit", (code) => resolve(code ?? 1));
  });
} finally {
  await server.close();
}
