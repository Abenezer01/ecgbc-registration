const BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace("/api/v1", "") ||
  "https://api.registration.ecgbc.org";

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

  if (typeof window !== "undefined") {
    const token = localStorage.getItem("church_portal_token");
    if (token && !/[?&]token=/.test(fullUrl) && fullUrl.startsWith(BASE_URL)) {
      const separator = fullUrl.includes("?") ? "&" : "?";
      fullUrl = `${fullUrl}${separator}token=${encodeURIComponent(token)}`;
    }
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
