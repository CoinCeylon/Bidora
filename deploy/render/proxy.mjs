import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

export function proxy(request, response, origin, authorization) {
  const upstream = origin.protocol === "https:" ? httpsRequest : httpRequest;
  const headers = {};
  for (const key of ["content-type", "content-length", "accept"]) {
    if (request.headers[key]) headers[key] = request.headers[key];
  }
  if (authorization) headers.authorization = authorization;

  const target = upstream(new URL(request.url, origin), {
    method: request.method,
    headers,
    timeout: 360_000,
  }, (result) => {
    response.writeHead(result.statusCode ?? 502, {
      "content-type": result.headers["content-type"] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    result.on("error", () => response.destroy());
    result.pipe(response);
  });
  target.on("timeout", () => target.destroy());
  target.on("error", () => {
    if (response.headersSent) response.destroy();
    else response.writeHead(502).end("Proof server unavailable");
  });
  response.on("close", () => target.destroy());
  request.on("error", () => target.destroy());
  request.pipe(target);
}

export function isProofRequest({ method, url }) {
  return (method === "GET" && ["/", "/ready", "/version", "/proof-versions"].includes(url))
    || (method === "POST" && ["/check", "/prove", "/k"].includes(url));
}
