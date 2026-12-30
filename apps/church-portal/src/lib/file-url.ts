const BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace("/api/v1", "") ||
  "https://api.registration.ecgbc.org";

export function getChurchAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("church_portal_token");
}

export function getApiOrigin(): string {
  return BASE_URL;
}

/** Strips the rotating `token` query parameter so URL cache keys remain stable across JWT refreshes. */
export function stripAuthTokenParam(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl, typeof window !== "undefined" ? window.location.origin : BASE_URL);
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
    const parsed = new URL(withoutHash, typeof window !== "undefined" ? window.location.origin : BASE_URL);
    parsed.searchParams.set(key, value);
    return hash ? `${parsed.toString()}#${hash}` : parsed.toString();
  } catch {
    const sep = withoutHash.includes("?") ? "&" : "?";
    const updated = `${withoutHash}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
    return hash ? `${updated}#${hash}` : updated;
  }
}

export function fileUrl(type: "file" | "report" | "profile", fileName: string) {
  if (!fileName) return "";

  let fullUrl = fileName;
  if (!/^https?:\/\//i.test(fileName)) {
    const dir =
      type === "file"
        ? "files"
        : type === "report"
          ? "reports"
          : type === "profile"
            ? "profiles"
            : "";
    fullUrl = dir
      ? `${BASE_URL}/uploads/${dir}/${fileName}`
      : `${BASE_URL}/uploads/${fileName}`;
  }

  const token = getChurchAuthToken();
  if (token && !/[?&]token=/.test(fullUrl) && fullUrl.startsWith(BASE_URL)) {
    const separator = fullUrl.includes("?") ? "&" : "?";
    fullUrl = `${fullUrl}${separator}token=${encodeURIComponent(token)}`;
  }

  return fullUrl;
}

export function getAttachmentFileName(
  prefix: string,
  url?: string | null,
  fallbackExt = "pdf"
) {
  if (!url) return `${prefix}.${fallbackExt}`;
  const clean = url.split(/[?#]/)[0];
  const ext = clean.includes(".") ? clean.split(".").pop()?.toLowerCase() : undefined;
  return `${prefix}.${ext || fallbackExt}`;
}
