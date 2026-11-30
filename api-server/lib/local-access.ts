import { RequestHandler } from "express";

const allowedOrigins = new Set([8082, 3000, 3001].flatMap(port => [
  `http://localhost:${port}`, `http://127.0.0.1:${port}`,
]));

export function isAllowedOrigin(origin?: string): boolean {
  return origin === undefined || allowedOrigins.has(origin);
}

export function isLocalHost(host?: string): boolean {
  return !!host && /^(localhost|127\.0\.0\.1):8082$/i.test(host);
}

/** Filesystem and playback endpoints are desktop-local capabilities. */
export const localAccessOnly: RequestHandler = (req, res, next) => {
  if (!isLocalHost(req.headers.host) || !isAllowedOrigin(req.headers.origin)) {
    res.status(403).json({ error: "Only the local scheduler application may access this server" });
    return;
  }
  next();
};
