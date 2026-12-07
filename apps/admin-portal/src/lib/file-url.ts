const NEXT_PUBLIC_API_URL = process.env.NEXT_PUBLIC_API_URL?.replace('/api/v1', '') || 'https://api.registration.ecgbc.org';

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

  if (typeof window !== "undefined") {
    const token = localStorage.getItem("token");
    if (token && !/[?&]token=/.test(fullUrl) && fullUrl.startsWith(NEXT_PUBLIC_API_URL)) {
      const separator = fullUrl.includes("?") ? "&" : "?";
      fullUrl = `${fullUrl}${separator}token=${encodeURIComponent(token)}`;
    }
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
