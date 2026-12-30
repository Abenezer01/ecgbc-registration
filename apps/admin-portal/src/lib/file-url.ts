const NEXT_PUBLIC_API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace("/api/v1", "") ||
  "https://api.registration.ecgbc.org";

export function getAdminAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("token");
}

export function getApiOrigin(): string {
  return NEXT_PUBLIC_API_URL;
}

/** Strips the rotating `token` query parameter so URL cache keys remain stable across JWT refreshes. */
export function stripAuthTokenParam(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl, typeof window !== "undefined" ? window.location.origin : NEXT_PUBLIC_API_URL);
    parsed.searchParams.delete("token");
    return parsed.toString();
  } catch {
    return rawUrl.replace(/([?&])token=[^&]*&?/g, "$1").replace(/[?&]$/, "");
  }
}

/** Appends or replaces a query parameter while preserving existing hash fragments cleanly. */
export function withFileQueryParam(rawUrl: string, key: string, value: string): string {
  if (!rawUrl) return "";
  const [withoutHash, hash] = rawUrl.split("#");
  try {
    const parsed = new URL(withoutHash, typeof window !== "undefined" ? window.location.origin : NEXT_PUBLIC_API_URL);
    parsed.searchParams.set(key, value);
    return hash ? `${parsed.toString()}#${hash}` : parsed.toString();
  } catch {
    const sep = withoutHash.includes("?") ? "&" : "?";
    const updated = `${withoutHash}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
    return hash ? `${updated}#${hash}` : updated;
  }
}

/**
 * Builds an authenticated URL for a protected backend file or report attachment.
 */
export const fileUrl = (type: "report" | "file", url: string) => {
  if (!url) return "";
  let fullUrl = url;
  if (!/^https?:\/\//i.test(url)) {
    const path = !url.includes(`files/${type}/`)
      ? `/files/${type}/${url}`
      : url.startsWith("/") ? url : `/${url}`;
    fullUrl = `${NEXT_PUBLIC_API_URL}${path}`;
  }

  const token = getAdminAuthToken();
  if (token && !/[?&]token=/.test(fullUrl) && fullUrl.startsWith(NEXT_PUBLIC_API_URL)) {
    const separator = fullUrl.includes("?") ? "&" : "?";
    fullUrl = `${fullUrl}${separator}token=${encodeURIComponent(token)}`;
  }

  return fullUrl;
};

/**
 * Preserves the original extension when generating a friendly attachment filename.
 */
export const getAttachmentFileName = (prefix: string, url?: string | null, fallbackExt = "pdf") => {
  if (!url) return `${prefix}.${fallbackExt}`;
  const clean = url.split(/[?#]/)[0];
  const ext = clean.includes(".") ? clean.split(".").pop()?.toLowerCase() : undefined;
  return `${prefix}.${ext || fallbackExt}`;
};
