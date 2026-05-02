/**
 * Tests for POST /upload endpoint
 * Uses supertest to make HTTP requests without a real server
 * AWS S3 is mocked — no real AWS calls are made
 */

// ── Mock AWS SDK before importing the app ────────────────────────────────────
jest.mock("@aws-sdk/client-s3", () => {
  return {
    S3Client: jest.fn().mockImplementation(() => ({
      send: jest.fn().mockResolvedValue({ ETag: '"mock-etag"' }),
    })),
    PutObjectCommand: jest.fn().mockImplementation((params) => params),
  };
});

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn().mockResolvedValue("https://mock-signed-url.s3.amazonaws.com/test.jpg"),
}));

const request = require("supertest");
const path = require("path");
const fs = require("fs");

// Set env vars before requiring app
process.env.PORT = "3099";
process.env.INSTANCE_ID = "test-instance";
process.env.S3_BUCKET_NAME = "test-bucket";
process.env.AWS_REGION = "us-east-1";
process.env.AWS_ACCESS_KEY_ID = "test";
process.env.AWS_SECRET_ACCESS_KEY = "test";

const app = require("../server/index");

// ── Create a tiny 1x1 pixel PNG in memory for testing ────────────────────────
// This is a valid 1x1 transparent PNG (base64 decoded)
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

describe("POST /upload", () => {
  // ── Test 1: Health check ────────────────────────────────────────────────────
  test("GET /health returns 200 with instance info", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.instance).toBe("test-instance");
  });

  // ── Test 2: Successful upload ───────────────────────────────────────────────
  test("uploads a valid PNG and returns S3 URL", async () => {
    const res = await request(app)
      .post("/upload")
      .attach("image", TINY_PNG, { filename: "test.png", contentType: "image/png" });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("url");
    expect(res.body.url).toContain("test-bucket");
    expect(res.body).toHaveProperty("filename");
    expect(res.body.servedBy).toBe("test-instance");
  });

  // ── Test 3: No file provided ────────────────────────────────────────────────
  test("returns 400 when no file is attached", async () => {
    const res = await request(app).post("/upload");
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("error");
  });

  // ── Test 4: Wrong file type ─────────────────────────────────────────────────
  test("returns 400 for non-image file type", async () => {
    const txtBuffer = Buffer.from("hello world");
    const res = await request(app)
      .post("/upload")
      .attach("image", txtBuffer, { filename: "file.txt", contentType: "text/plain" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/JPG|PNG|image/i);
  });

  // ── Test 5: File too large ──────────────────────────────────────────────────
  test("returns 400 for file exceeding 2MB", async () => {
    // Create a 3MB buffer
    const bigBuffer = Buffer.alloc(3 * 1024 * 1024, "x");
    const res = await request(app)
      .post("/upload")
      .attach("image", bigBuffer, { filename: "big.png", contentType: "image/png" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/2MB|size/i);
  });
});
