import multer from "multer";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import AppError from "../shared/errors/app.error";

export const MAX_UPLOAD_FILE_SIZE_MB = 30;
export const MAX_UPLOAD_FILE_SIZE_BYTES = 1024 * 1024 * MAX_UPLOAD_FILE_SIZE_MB;

export const RESOURCES = {
  AVATAR: "AVATAR",
  REPORT: "REPORT",
  FILE: "FILE",
};

export const DESTINANTIONS = {
  IMAGE: {
    AVATAR: "../../../public/images/avatar",
  },
  FILE: {
    REPORT: "../../../public/files/report",
    FILE: "../../../public/files/file",
  },
};

export const FILENAME: {
  [key: string]: (originalname: string) => string;
} = {
  AVATAR: (originalname: string) =>
    `avatar-${uuidv4()}${path.extname(originalname).toLowerCase()}`,
  REPORT: (originalname: string) =>
    `report-${uuidv4()}${path.extname(originalname).toLowerCase()}`,
  RECEIPT: (originalname: string) =>
    `receipt-${uuidv4()}${path.extname(originalname).toLowerCase()}`,
  FILE: (originalname: string) =>
    `file-${uuidv4()}${path.extname(originalname).toLowerCase()}`,
  ORIGINAL: (originalname: string) => {
    const ext = path.extname(originalname).toLowerCase();
    // Sanitize base name to eliminate directory traversal or harmful characters
    const safeBaseName = path.basename(originalname, ext).replace(/[^a-zA-Z0-9_-]/g, "_");
    return `${safeBaseName.slice(0, 50)}-${uuidv4()}${ext}`;
  },
};

export const FILTERS = {
  IMAGE: {
    CONTENT: ["image/png", "image/jpg", "image/jpeg"],
    MESSAGE: "Only .png, .jpg and .jpeg format allowed!",
  },
  REPORT: {
    CONTENT: ["application/pdf"],
    MESSAGE: "Only .pdf format allowed!",
  },
  RECEIPT: {
    CONTENT: [
      "application/pdf",
      "image/png",
      "image/jpg",
      "image/jpeg",
      "image/webp",
    ],
    MESSAGE: "Only .pdf, .png, .jpg, .jpeg and .webp format allowed for receipts!",
  },
  FILE: {
    CONTENT: [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "image/jpeg",
      "image/png",
      "image/jpg",
    ],
    MESSAGE: "Only .pdf, .doc, .docx, .xls, .xlsx, .png, .jpg, .jpeg format allowed!",
  },
};

export const multerConfig = (
  resource: string,
  destination: string,
  filter: any,
  useOriginalname: boolean = false
) => {
  /**
   * Multer disk storage
   */
  const storage = multer.diskStorage({
    destination: function (req, file, cb) {
      cb(null, path.join(__dirname, destination));
    },
    filename: function (req, file, cb) {
      cb(
        null,
        useOriginalname
          ? FILENAME["ORIGINAL"](file.originalname)
          : FILENAME[resource](file.originalname)
      );
    },
  });

  /**
   * Multer file upload with filters and size limits
   */
  const upload = multer({
    storage,
    limits: {
      fileSize: MAX_UPLOAD_FILE_SIZE_BYTES,
      fieldSize: MAX_UPLOAD_FILE_SIZE_BYTES,
    },
    fileFilter: function (req, file, cb) {
      // Validate MIME type
      if (!filter.CONTENT.includes(file.mimetype)) {
        cb(null, false);
        return cb(new AppError(filter.MESSAGE, 400));
      }

      // Validate file extension against dangerous executables
      const ext = path.extname(file.originalname).toLowerCase();
      const dangerousExtensions = [
        ".exe", ".bat", ".cmd", ".sh", ".php", ".js", ".html", ".htm",
        ".vbs", ".ps1", ".svg", ".dll", ".bin", ".phtml", ".phar"
      ];
      if (dangerousExtensions.includes(ext)) {
        cb(null, false);
        return cb(new AppError("Upload rejected: File extension not permitted for security reasons.", 400));
      }

      cb(null, true);
    },
  });
  return upload;
};

const DANGEROUS_UPLOAD_EXTENSIONS = new Set([
  ".exe", ".bat", ".cmd", ".sh", ".php", ".js", ".html", ".htm",
  ".vbs", ".ps1", ".svg", ".dll", ".bin", ".phtml", ".phar",
]);

/**
 * Shared multi-field upload middleware for annual reports (`report` PDF and optional
 * `receipt` image/PDF stored under the protected report directory).
 */
export function createReportUploadMiddleware() {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, path.join(__dirname, DESTINANTIONS.FILE.REPORT));
    },
    filename: (_req, file, cb) => {
      const name =
        file.fieldname === "receipt"
          ? FILENAME.RECEIPT(file.originalname)
          : FILENAME.REPORT(file.originalname);
      cb(null, name);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: MAX_UPLOAD_FILE_SIZE_BYTES,
      fieldSize: MAX_UPLOAD_FILE_SIZE_BYTES,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (DANGEROUS_UPLOAD_EXTENSIONS.has(ext)) {
        cb(null, false);
        return cb(
          new AppError(
            "Upload rejected: File extension not permitted for security reasons.",
            400
          )
        );
      }

      const rule = file.fieldname === "receipt" ? FILTERS.RECEIPT : FILTERS.REPORT;
      if (!rule.CONTENT.includes(file.mimetype)) {
        cb(null, false);
        return cb(new AppError(rule.MESSAGE, 400));
      }

      cb(null, true);
    },
  });

  return {
    pre: upload.fields([
      { name: "report", maxCount: 1 },
      { name: "receipt", maxCount: 1 },
    ]),
    post: (req: any, _res: any, next: any) => {
      const files = req.files as Record<string, any[]> | undefined;
      if (files?.report?.[0]) {
        req.body.file = files.report[0].filename;
      }
      if (files?.receipt?.[0]) {
        req.body.bankReceipt = files.receipt[0].filename;
      }
      next();
    },
  };
}
