import { Request, Response, NextFunction } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import path from "path";
import fs from "fs";
import AppError from "../errors/app.error";
import { resolveProtectedFileForServing } from "../services/file-preview.service";

/**
 * Middleware to authenticate requests for sensitive documents (reports, registration attachments)
 * Accepts JWT in Authorization header or in 'token' query parameter (for direct browser tab downloads).
 */
export const authenticateFileAccess = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  let token: string | null = null;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer ")
  ) {
    token = req.headers.authorization.split(" ")[1];
  } else if (typeof req.query.token === "string" && req.query.token) {
    token = req.query.token;
  }

  if (!token) {
    return next(
      new AppError(
        "Unauthorized: Authentication token required to access confidential files",
        401
      )
    );
  }

  const jwtSecret = process.env.JWT_ACCESS_SECRET_KEY;
  if (!jwtSecret) {
    return next(
      new AppError("Internal server error: JWT secret key not configured", 500)
    );
  }

  try {
    const decoded = jwt.verify(token, jwtSecret) as JwtPayload;
    (req as any).user = decoded;
    return next();
  } catch (err: any) {
    if (err.name === "TokenExpiredError") {
      return next(new AppError("Authentication token has expired", 401));
    }
    return next(new AppError("Invalid authentication token", 401));
  }
};

/**
 * Controller to securely stream protected files with strict path traversal prevention,
 * optional fast compressed previews (?preview=1), and private browser caching.
 */
export const serveProtectedFile = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const { type, filename } = req.params;

  // Validate type
  if (type !== "file" && type !== "report") {
    return next(new AppError("Invalid file type specified", 400));
  }

  // Sanitize filename to eliminate any directory traversal attacks (../, null bytes)
  const safeFilename = path.basename(filename);
  if (!safeFilename || safeFilename !== filename) {
    return next(new AppError("Invalid filename provided", 400));
  }

  const baseDir = path.join(__dirname, "../../../../public/files", type);
  const targetPath = path.resolve(baseDir, safeFilename);

  // Ensure resolved path is strictly within baseDir
  if (!targetPath.startsWith(path.resolve(baseDir))) {
    return next(new AppError("Access denied: Invalid file path", 403));
  }

  if (!fs.existsSync(targetPath)) {
    return next(new AppError("The requested file was not found", 404));
  }

  const isDownload = req.query.download === "1" || req.query.download === "true";
  const wantPreview = !isDownload && (req.query.preview === "1" || req.query.preview === "true");

  try {
    const resolved = await resolveProtectedFileForServing(
      targetPath,
      type,
      safeFilename,
      wantPreview
    );

    // Prevent MIME-sniffing while allowing authenticated portals to embed PDFs in FileViewer
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.removeHeader("X-Frame-Options");
    const envOrigins = (process.env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((o) => o.trim().replace(/\/$/, ""))
      .filter(Boolean);
    const frameAncestors = [
      "'self'",
      "https://registration.ecgbc.org",
      "https://mychurch.ecgbc.org",
      "https://staging-registration.ecgbc.org",
      "https://staging-mychurch.ecgbc.org",
      ...(process.env.NODE_ENV === "development"
        ? ["http://localhost:3000", "http://localhost:3001", "http://localhost:3002"]
        : []),
      ...envOrigins,
    ].join(" ");
    res.setHeader("Content-Security-Policy", `frame-ancestors ${frameAncestors}`);

    // Enable private browser caching (eliminates redundant re-fetches during review)
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("Vary", "Authorization, Origin");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("X-Original-Size", String(resolved.originalSize));
    res.setHeader("X-Preview-Mode", resolved.previewApplied ? "preview" : "original");

    if (resolved.contentType) {
      res.type(resolved.contentType);
    }

    if (isDownload) {
      const asciiName = safeFilename.replace(/["\\\r\n]/g, "_");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeFilename)}`
      );
    }

    return res.sendFile(resolved.filePath);
  } catch (err) {
    return next(err);
  }
};
