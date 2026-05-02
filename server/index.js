require("dotenv").config();
const express = require("express");
const multer = require("multer");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const sharp = require("sharp");
const { v4: uuidv4 } = require("uuid");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3001;
const INSTANCE_ID = process.env.INSTANCE_ID || `instance-${PORT}`;

// ─── AWS S3 Client ────────────────────────────────────────────────────────────
const s3 = new S3Client({
  region: process.env.AWS_REGION || "us-east-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const BUCKET_NAME = process.env.S3_BUCKET_NAME;
const USE_SIGNED_URLS = process.env.USE_SIGNED_URLS === "true"; // bonus feature

// ─── Multer (in-memory storage, no disk writes) ───────────────────────────────
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB max
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/jpg"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only JPG and PNG image files are allowed"), false);
    }
  },
});

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    instance: INSTANCE_ID,
    port: PORT,
    timestamp: new Date().toISOString(),
  });
});

// ─── POST /upload ─────────────────────────────────────────────────────────────
app.post("/upload", upload.single("image"), async (req, res) => {
  console.log(
    `[${INSTANCE_ID}] Received upload request from ${req.ip} at ${new Date().toISOString()}`
  );

  // Validate file presence
  if (!req.file) {
    return res.status(400).json({
      error: "No image file provided. Use field name 'image'.",
    });
  }

  try {
    let fileBuffer = req.file.buffer;
    let contentType = req.file.mimetype;

    // ── BONUS: Resize image to max 1024px wide before upload ──────────────────
    if (process.env.RESIZE_IMAGES === "true") {
      fileBuffer = await sharp(fileBuffer)
        .resize({ width: 1024, withoutEnlargement: true })
        .toBuffer();
      console.log(`[${INSTANCE_ID}] Image resized before upload`);
    }

    // Generate unique filename: timestamp + UUID + original extension
    const ext = path.extname(req.file.originalname).toLowerCase() || ".jpg";
    const uniqueName = `${Date.now()}-${uuidv4()}${ext}`;

    // Upload to S3
    const command = new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: uniqueName,
      Body: fileBuffer,
      ContentType: contentType,
    });

    await s3.send(command);
    console.log(`[${INSTANCE_ID}] Uploaded ${uniqueName} to S3 bucket: ${BUCKET_NAME}`);

    let responseUrl;

    // ── BONUS: Generate signed URL (expires in 1 hour) ────────────────────────
    if (USE_SIGNED_URLS) {
      const getCommand = new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: uniqueName,
      });
      responseUrl = await getSignedUrl(s3, getCommand, { expiresIn: 3600 });
      console.log(`[${INSTANCE_ID}] Generated signed URL for ${uniqueName}`);
    } else {
      responseUrl = `https://${BUCKET_NAME}.s3.amazonaws.com/${uniqueName}`;
    }

    return res.status(200).json({
      url: responseUrl,
      filename: uniqueName,
      size: req.file.size,
      servedBy: INSTANCE_ID, // shows which backend handled the request
    });
  } catch (err) {
    console.error(`[${INSTANCE_ID}] Upload error:`, err.message);
    return res.status(500).json({
      error: "Failed to upload image to S3",
      details: err.message,
    });
  }
});

// ─── Multer Error Handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "File size exceeds 2MB limit" });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message });
  }
  next();
});

// ─── Start Server ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`[${INSTANCE_ID}] Server running on port ${PORT}`);
  console.log(`[${INSTANCE_ID}] S3 Bucket: ${BUCKET_NAME}`);
  console.log(`[${INSTANCE_ID}] Signed URLs: ${USE_SIGNED_URLS}`);
  console.log(`[${INSTANCE_ID}] Image Resizing: ${process.env.RESIZE_IMAGES}`);
});

module.exports = app; // for testing
