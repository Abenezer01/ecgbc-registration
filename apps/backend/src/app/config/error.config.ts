import { Request, Response, NextFunction, RequestHandler } from "express";
import AppError from "../shared/errors/app.error";
import { logFormError } from "../shared/services/form-error-logger.service";
import { MAX_UPLOAD_FILE_SIZE_MB } from "./multer.config";

export const catchAsync =
  (controller: RequestHandler) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(controller(req, res, next)).catch(next);

export const errorController = (
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || "error";

  const isMulter = err.name === "MulterError";
  const multerCode = isMulter ? err.code : undefined;

  if (err.name === "TokenExpiredError") {
    err = new AppError("The token has expired", 401);
  } else if (err.name === "JsonWebTokenError") {
    err = new AppError("The token is invalid", 401);
  } else if (err.code === "P2025") {
    err = new AppError(`${err.meta?.modelName || "Record"} not found`, 404);
  } else if (err.code === "P2002") {
    err = new AppError(`${err.meta?.modelName || "Record"} already exists`, 409);
  } else if (isMulter) {
    if (err.code === "LIMIT_FILE_SIZE") {
      err = new AppError(`Uploaded file exceeds the ${MAX_UPLOAD_FILE_SIZE_MB}MB per-file size limit.`, 400);
    } else if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
      err = new AppError("Too many files or unexpected upload field. Maximum allowed is 20 files.", 400);
    } else {
      err = new AppError(err.message || "File upload failed.", 400);
    }
  }

  if (err.isOperational) {
    logFormError({
      req,
      source: isMulter ? "MULTER" : "APP_ERROR",
      statusCode: err.statusCode,
      message: err.message,
      metadata: multerCode ? { multerCode } : undefined,
    });
    return res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
    });
  }

  // Internal / Unhandled Server Error
  console.error("Unhandled Application Error:", err);
  logFormError({
    req,
    source: "UNHANDLED",
    statusCode: err.statusCode || 500,
    message: err?.message || "Unexpected server error",
    metadata: { errorName: err?.name },
  });
  const isDev = process.env.NODE_ENV === "development";

  return res.status(err.statusCode || 500).json({
    status: err.status || "error",
    message: "An unexpected error occurred. Please contact the administrator.",
    ...(isDev ? { stack: err.stack, details: err.message || err } : {}),
  });
};
