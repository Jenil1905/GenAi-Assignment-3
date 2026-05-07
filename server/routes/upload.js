import express from "express";
import { createRequire } from "module";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

// multer 2.x ships as CJS — createRequire is the clean way to pull it in
const require = createRequire(import.meta.url);
const multer  = require("multer");
import { ingestDocument } from "../services/ingestion.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// make sure the uploads dir exists
const uploadDir = path.join(__dirname, "../../uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${file.originalname}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB cap
  fileFilter: (_req, file, cb) => {
    const allowed = [".pdf", ".txt"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF and plain-text files are supported."));
    }
  },
});

router.post("/", upload.single("document"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded." });
  }

  try {
    const result = await ingestDocument(req.file);

    // clean up the temp file after indexing
    fs.unlink(req.file.path, () => {});

    res.json({
      success: true,
      collectionId: result.collectionId,
      chunkCount: result.chunkCount,
      pageCount: result.pageCount,
      fileName: req.file.originalname,
    });
  } catch (err) {
    console.error("Upload/indexing error:", err);
    fs.unlink(req.file.path, () => {});
    res.status(500).json({ error: err.message || "Failed to process document." });
  }
});

export default router;
