import axios from "axios";
import { formatTransferBytes } from "./upload-progress";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "https://api.registration.ecgbc.org/api/v1";

export interface ReportClientErrorParams {
  formName: string;
  endpoint: string;
  method?: string;
  err?: any;
  message?: string;
  fieldErrors?: Record<string, string>;
  totalBytes?: number;
  fileCount?: number;
}

/**
 * Formats Axios/upload errors into an actionable user message, explicitly
 * surfacing 413 payload-limit and proxy/CORS failures.
 */
export function formatApiError(
  err: any,
  fallback = "Failed to submit form.",
  options?: { totalBytes?: number; fileCount?: number }
): string {
  const status = err?.response?.status;
  const backendMsg = err?.response?.data?.message;
  const backendErrors = err?.response?.data?.errors;
  const totalBytes = options?.totalBytes ?? 0;

  if (status === 413 || (!err?.response && totalBytes > 30 * 1024 * 1024)) {
    const sizeText = totalBytes > 0 ? ` (${formatTransferBytes(totalBytes)})` : "";
    return `Upload rejected (413 Request Entity Too Large): total payload${sizeText} exceeds the server proxy limit. Reduce file sizes or upload fewer files at once.`;
  }

  if (typeof backendMsg === "string" && backendMsg.trim()) {
    return backendMsg;
  }

  if (Array.isArray(backendErrors) && backendErrors.length > 0) {
    const first = backendErrors[0];
    const msg = first?.msg || first?.message;
    if (typeof msg === "string" && msg.trim()) return msg;
  }

  if (!err?.response) {
    return err?.message
      ? `Network or server proxy error (${err.message}). If uploading large files, reduce file size and try again.`
      : fallback;
  }

  return fallback;
}

/** Fire-and-forget telemetry reporting client/proxy/validation form errors to `/logs/client-error`. */
export function reportClientFormError({
  formName,
  endpoint,
  method = "POST",
  err,
  message,
  fieldErrors,
  totalBytes,
  fileCount,
}: ReportClientErrorParams): void {
  const statusCode = typeof err?.response?.status === "number" ? err.response.status : 0;
  if (statusCode === 401 && formName !== "ChurchLogin") return;

  const formattedMessage =
    message || formatApiError(err, "Client form error", { totalBytes, fileCount });

  const normalizedFields = fieldErrors
    ? Object.entries(fieldErrors)
        .filter(([, v]) => Boolean(v))
        .map(([field, msg]) => ({ field, message: msg }))
    : undefined;

  const token =
    typeof window !== "undefined" ? localStorage.getItem("church_portal_token") : null;

  void axios
    .post(
      `${API_URL}/logs/client-error`,
      {
        formName,
        portal: "church-portal",
        endpoint,
        method,
        statusCode,
        message: formattedMessage,
        ...(normalizedFields && normalizedFields.length > 0 ? { fieldErrors: normalizedFields } : {}),
        ...(typeof totalBytes === "number" ? { totalBytes } : {}),
        ...(typeof fileCount === "number" ? { fileCount } : {}),
      },
      token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
    )
    .catch(() => {
      // Telemetry must never surface secondary UI errors
    });
}
