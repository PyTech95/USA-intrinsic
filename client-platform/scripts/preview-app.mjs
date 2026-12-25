// Browser preview of the phone app, for developers: serves the web export of the app and
// forwards /api (including live updates) to the API. Not for clients; the real app is the
// iPhone and Android build.
//
//   cd mobile && npx expo export --platform web --output-dir dist-web
//   node ../scripts/preview-app.mjs mobile/dist-web 8090 http://127.0.0.1:8100
import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";

const [dir = "mobile/dist-web", port = "8090", api = "http://127.0.0.1:8100"] = process.argv.slice(2);
const root = path.resolve(dir);
const target = new URL(api);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".map": "application/json" };

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    const upstream = http.request({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: { ...req.headers, host: target.host } }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    upstream.on("error", () => { res.writeHead(502, { "Content-Type": "application/json" }); res.end('{"detail":"The API is not running."}'); });
    req.pipe(upstream);
    return;
  }
  const clean = path.normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  let file = path.join(root, clean);
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, "index.html");   // every screen is served by the one page
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" });
  createReadStream(file).pipe(res);
});

// Live updates: hand the WebSocket through to the API untouched.
server.on("upgrade", (req, socket, head) => {
  if (!req.url.startsWith("/api/")) { socket.destroy(); return; }
  const upstream = net.connect(Number(target.port), target.hostname, () => {
    upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries({ ...req.headers, host: target.host }).map(([k, v]) => `${k}: ${v}`).join("\r\n") + "\r\n\r\n");
    if (head.length) upstream.write(head);
    upstream.pipe(socket); socket.pipe(upstream);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});

server.listen(Number(port), "127.0.0.1", () => console.log(`App preview on http://127.0.0.1:${port} (API: ${api})`));
