// Build (esbuild) + small dev server: SPA fallback and /api proxy to the backend.
import * as esbuild from "esbuild";
import { cp, mkdir, rm, readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";

const serve = process.argv.includes("--serve");
const PORT = Number(process.env.PORT || 5173);
const BACKEND = new URL(process.env.BACKEND_URL || "http://localhost:5000");

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await cp("public", "dist", { recursive: true });
await cp("index.html", "dist/index.html");

const options = {
  entryPoints: { app: "src/main.jsx" },
  bundle: true,
  outdir: "dist/assets",
  format: "esm",
  jsx: "automatic",
  minify: !serve,
  sourcemap: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify(serve ? "development" : "production"),
    __API_BASE__: JSON.stringify(process.env.API_BASE || "/api/v1"),
    __WS_URL__: JSON.stringify(process.env.WS_URL || "")
  }
};

if (!serve) {
  await esbuild.build(options);
  console.log("Built into dist/");
} else {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".map": "application/json" };
  http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      const proxy = http.request({ hostname: BACKEND.hostname, port: BACKEND.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      });
      proxy.on("error", () => { res.writeHead(502, { "Content-Type": "application/json" }); res.end('{"error":"Backend is not running"}'); });
      req.pipe(proxy);
      return;
    }
    const safe = path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, "");
    let file = path.join("dist", safe);
    let body;
    try { body = await readFile(file); } catch { file = "dist/index.html"; body = await readFile(file); }
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  }).listen(PORT, () => console.log(`http://localhost:${PORT}`));
}
