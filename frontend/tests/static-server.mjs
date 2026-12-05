// Serves dist/ with SPA fallback for the end-to-end tests (the API is mocked in the browser).
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
http.createServer(async (req, res) => {
  let file = path.join("dist", path.normalize(new URL(req.url, "http://x").pathname));
  let body;
  try { body = await readFile(file); } catch { file = "dist/index.html"; body = await readFile(file); }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
  res.end(body);
}).listen(4173);
