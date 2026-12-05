// Minimal static file server for the browser tests (no dependencies). It
// behaves like the `python3 -m http.server` the suites were written against:
// Last-Modified + 304 on If-Modified-Since, no Cache-Control header, 404 for
// missing files, directory -> index.html.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8",
};

export function serve(root, port) {
  const server = http.createServer((req, res) => {
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    let file = path.join(root, path.normalize(rel));
    if (!file.startsWith(path.resolve(root))) { res.writeHead(403).end(); return; }
    let st;
    try {
      st = fs.statSync(file);
      if (st.isDirectory()) {
        if (!rel.endsWith("/")) { res.writeHead(301, { Location: rel + "/" }).end(); return; }
        file = path.join(file, "index.html");
        st = fs.statSync(file);
      }
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
      return;
    }
    const mtime = new Date(Math.floor(st.mtimeMs / 1000) * 1000);
    const ims = req.headers["if-modified-since"];
    if (ims && new Date(ims) >= mtime) { res.writeHead(304).end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Content-Length": st.size, "Last-Modified": mtime.toUTCString() });
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}
