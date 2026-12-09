import http from "node:http";
import { getBoard, startHub } from "./hub.mjs";

const port = Number(process.env.PORT || 45324);

startHub();

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname === "/api/board") {
    res.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify(getBoard()));
    return;
  }
  if (url.pathname === "/api/health") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ error: "not-found" }));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`饭团后厨 http://127.0.0.1:${port}/api/board`);
});
