import { Request } from "express";
import jwt from "jsonwebtoken";
import { ActivityAction, ActivityEntity, logActivity } from "./activity.service";

export type FormErrorSource =
  | "VALIDATOR"
  | "MULTER"
  | "APP_ERROR"
  | "UNHANDLED"
  | "CLIENT_FORM";

export interface SanitizedFieldError {
  field: string;
  message: string;
}

export interface LogFormErrorParams {
  req?: Request;
  source: FormErrorSource;
  statusCode: number;
  message: string;
  entity?: string;
  fieldErrors?: SanitizedFieldError[];
  metadata?: Record<string, any>;
}

const MAX_STRING_LEN = 400;
const MAX_FIELD_ERRORS = 30;
const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function cleanSingleLine(value: unknown, maxLen = MAX_STRING_LEN): string {
  const str = typeof value === "string" ? value : value == null ? "" : String(value);
  return str.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLen);
}

/**
 * Maps express-validator errors to sanitized `{ field, message }` pairs,
 * intentionally omitting submitted values so credentials/secrets never leak.
 */
export function formatExpressValidationErrors(rawErrors: any[]): SanitizedFieldError[] {
  if (!Array.isArray(rawErrors)) return [];
  return rawErrors.slice(0, MAX_FIELD_ERRORS).map((err) => ({
    field: cleanSingleLine(err?.path || err?.param || err?.field || "unknown", 80),
    message: cleanSingleLine(err?.msg || err?.message || "Invalid value", 200),
  }));
}

/** Infers an `ActivityEntity` bucket from a request path for /logs filtering. */
export function inferEntityFromUrl(urlPath: string): string {
  const path = urlPath.toLowerCase();
  if (path.includes("/registration-requests") || path.includes("/name-reservations")) {
    return ActivityEntity.REGISTRATION;
  }
  if (path.includes("/church-auth") || path.includes("/auth")) {
    return ActivityEntity.AUTH;
  }
  if (path.includes("/church-users")) return ActivityEntity.CHURCH_USER;
  if (path.includes("/church-portal/reports") || path.includes("/reports") || path.includes("/report-requests")) {
    return ActivityEntity.REPORT;
  }
  if (path.includes("/files")) return ActivityEntity.FILE;
  if (path.includes("/members") || path.includes("/church-portal")) return ActivityEntity.MEMBER;
  if (path.includes("/staff")) return ActivityEntity.STAFF;
  if (path.includes("/council-fellowship")) return ActivityEntity.COUNCIL_FELLOWSHIP;
  if (path.includes("/finance")) return ActivityEntity.REPORTING_FEE;
  if (path.includes("/data-lookups")) return ActivityEntity.DATA_LOOKUP;
  if (path.includes("/roles")) return ActivityEntity.ROLE;
  return ActivityEntity.SYSTEM;
}

/**
 * Best-effort extraction of staff or church user identity from request context
 * or a Bearer JWT (used by public/semi-public routes such as client error logging).
 */
export function resolveOptionalActor(req?: Request): {
  performedBy?: string;
  performedByType?: "STAFF" | "CHURCH_USER";
  actorLabel: string;
} {
  if (!req) return { actorLabel: "anonymous" };
  const reqAny = req as any;
  if (reqAny.staff?.id) {
    return {
      performedBy: reqAny.staff.id,
      performedByType: "STAFF",
      actorLabel: reqAny.staff.email || reqAny.staff.id,
    };
  }
  if (reqAny.churchUser?.id) {
    return {
      performedBy: reqAny.churchUser.id,
      performedByType: "CHURCH_USER",
      actorLabel: reqAny.churchUser.email || reqAny.churchUser.id,
    };
  }

  const authHeader = req.headers?.authorization;
  const secret = process.env.JWT_ACCESS_SECRET_KEY;
  if (authHeader && authHeader.startsWith("Bearer ") && secret) {
    try {
      const payload = jwt.verify(authHeader.slice(7), secret) as any;
      if (payload?.staff?.id) {
        return {
          performedBy: payload.staff.id,
          performedByType: "STAFF",
          actorLabel: payload.staff.email || payload.staff.id,
        };
      }
      if (payload?.churchUserId) {
        return {
          performedBy: payload.churchUserId,
          performedByType: "CHURCH_USER",
          actorLabel: payload.email || payload.churchUserId,
        };
      }
    } catch {
      // Token may be expired or belong to a different context — keep anonymous.
    }
  }

  return { actorLabel: "anonymous" };
}

/** Avoids flooding DB logs with routine unauthenticated GET 401s or missing asset 404s. */
export function shouldPersistFormErrorToDb(
  method: string,
  statusCode: number,
  source: FormErrorSource
): boolean {
  if (source === "VALIDATOR" || source === "MULTER" || source === "CLIENT_FORM" || source === "UNHANDLED") {
    return true;
  }
  if (statusCode >= 500) return true;
  const upperMethod = method.toUpperCase();
  if (MUTATION_METHODS.has(upperMethod) && statusCode >= 400 && statusCode !== 401) {
    return true;
  }
  return false;
}

/**
 * Emits a structured form/API error log to server stdout/stderr (captured by
 * `docker logs ecgbc-api`) and persists actionable form/submission errors into
 * the `Activity` table (`action: "FORM_ERROR"`).
 */
export function logFormError({
  req,
  source,
  statusCode,
  message,
  entity,
  fieldErrors = [],
  metadata = {},
}: LogFormErrorParams): void {
  const method = (req?.method || String(metadata.method || "UNKNOWN")).toUpperCase();
  const routePath = cleanSingleLine(
    metadata.endpoint || req?.originalUrl || req?.url || "/",
    220
  );
  const cleanMessage = cleanSingleLine(message || "Form error", 300);
  const actor = resolveOptionalActor(req);
  const resolvedEntity = entity || inferEntityFromUrl(routePath);
  const ip = cleanSingleLine(req?.ip || req?.socket?.remoteAddress || "unknown", 64);

  const compactFields =
    fieldErrors.length > 0
      ? fieldErrors
          .slice(0, 6)
          .map((f) => `${f.field}: ${f.message}`)
          .join("; ")
      : "";

  const logLine = `[${source}] ${statusCode} ${method} ${routePath} | user=${actor.actorLabel} | ip=${ip} | msg="${cleanMessage}"${
    compactFields ? ` | fields=[${compactFields}]` : ""
  }`;

  if (statusCode >= 500) {
    console.error(logLine);
  } else {
    console.warn(logLine);
  }

  if (!shouldPersistFormErrorToDb(method, statusCode, source)) {
    return;
  }

  const description = `[${statusCode}] ${method} ${routePath} — ${cleanMessage}${
    compactFields ? ` (${compactFields})` : ""
  }`.slice(0, 500);

  void logActivity(
    {
      action: ActivityAction.FORM_ERROR,
      entity: resolvedEntity,
      description,
      performedBy: actor.performedBy,
      performedByType: actor.performedByType,
      metadata: {
        source,
        statusCode,
        method,
        path: routePath,
        message: cleanMessage,
        ...(fieldErrors.length > 0 ? { fieldErrors } : {}),
        ...metadata,
      },
    },
    req
  );
}

/** Sanitizes untrusted client error report payloads before logging. */
export function sanitizeClientFormErrorPayload(body: any) {
  const formName = cleanSingleLine(body?.formName || "UnknownForm", 80);
  const endpoint = cleanSingleLine(body?.endpoint || "/", 220);
  const method = cleanSingleLine(body?.method || "POST", 10).toUpperCase();
  const parsedStatus = Number(body?.statusCode);
  const statusCode =
    Number.isFinite(parsedStatus) && parsedStatus >= 0 && parsedStatus <= 599
      ? Math.round(parsedStatus)
      : 0;
  const message = cleanSingleLine(body?.message || "Client form error", 350);
  const portal = cleanSingleLine(body?.portal || "unknown", 40);

  const totalBytes = Number(body?.totalBytes);
  const fileCount = Number(body?.fileCount);
  const rawFields = Array.isArray(body?.fieldErrors) ? body.fieldErrors : [];
  const fieldErrors: SanitizedFieldError[] = rawFields.slice(0, MAX_FIELD_ERRORS).map((f: any) => ({
    field: cleanSingleLine(f?.field || "form", 80),
    message: cleanSingleLine(f?.message || "Invalid value", 200),
  }));

  return {
    formName,
    endpoint,
    method,
    statusCode,
    message,
    portal,
    fieldErrors,
    ...(Number.isFinite(totalBytes) && totalBytes >= 0 ? { totalBytes: Math.round(totalBytes) } : {}),
    ...(Number.isFinite(fileCount) && fileCount >= 0 ? { fileCount: Math.round(fileCount) } : {}),
  };
}
