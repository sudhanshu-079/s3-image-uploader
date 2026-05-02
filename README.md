# 🖼️ S3 Image Uploader with NGINX Load Balancer

A production-grade backend system that accepts image uploads via a REST API, stores them in AWS S3, and distributes traffic across multiple server instances using NGINX as a load balancer — all with a CI pipeline via GitHub Actions.

---

## 🏗️ System Architecture

```
                        ┌─────────────────────────────────────────┐
                        │           Client (Postman / curl)        │
                        └───────────────────┬─────────────────────┘
                                            │ POST /upload
                                            ▼
                        ┌─────────────────────────────────────────┐
                        │         NGINX  (port 80)                │
                        │      Round-Robin Load Balancer          │
                        └──────────┬──────────────┬──────────────┘
                                   │              │
                      Request 1    │              │   Request 2
                                   ▼              ▼
                     ┌─────────────────┐  ┌─────────────────┐
                     │  Node.js :3001  │  │  Node.js :3002  │
                     │  (Instance 1)   │  │  (Instance 2)   │
                     └────────┬────────┘  └────────┬────────┘
                              │                    │
                              └─────────┬──────────┘
                                        │ AWS SDK
                                        ▼
                              ┌──────────────────────┐
                              │     AWS S3 Bucket    │
                              │  (image storage)     │
                              └──────────────────────┘
```

### How It Works (Step by Step)

1. **Client** sends a `POST /upload` request with an image file to `http://localhost:80`
2. **NGINX** receives the request on port 80 and forwards it to one of the backend instances using round-robin (alternates between 3001 and 3002)
3. **Node.js server** validates the file (type + size), generates a unique filename, and uploads to S3
4. **AWS S3** stores the image and returns a confirmation
5. **Server** responds with the public S3 URL of the uploaded image

---

## 📁 Project Structure

```
s3-image-uploader/
├── server/
│   └── index.js              # Main Express API server
├── nginx/
│   ├── nginx.conf            # NGINX config for local setup
│   └── nginx.docker.conf     # NGINX config for Docker
├── tests/
│   └── upload.test.js        # Jest unit tests (AWS is mocked)
├── .github/
│   └── workflows/
│       └── ci.yml            # GitHub Actions CI pipeline
├── package.json
├── .env.example              # Environment variables template
├── Dockerfile                # Docker image definition
├── docker-compose.yml        # Runs 2 backends + NGINX together
├── eslint.config.js
├── jest.config.json
└── README.md
```

---

## ⚙️ Prerequisites

- Node.js v18+
- npm
- NGINX (for local setup) or Docker (for Docker setup)
- AWS account with S3 bucket

---

## 🔑 AWS Setup (One-Time)

### Step 1: Create an S3 Bucket
1. Go to [AWS S3 Console](https://s3.console.aws.amazon.com/)
2. Click **Create bucket**
3. Name it (e.g., `my-image-uploads-bucket`)
4. Choose a region (e.g., `us-east-1`)
5. Under **Block Public Access**, uncheck "Block all public access" → confirm
6. Click **Create bucket**

### Step 2: Set Bucket Policy (to allow public read)
1. Go to your bucket → **Permissions** → **Bucket Policy**
2. Paste this policy (replace `YOUR_BUCKET_NAME`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadGetObject",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::YOUR_BUCKET_NAME/*"
    }
  ]
}
```

### Step 3: Create IAM User & Get Credentials
1. Go to **IAM → Users → Create User**
2. Name: `s3-uploader`
3. Attach policy: **AmazonS3FullAccess**
4. Go to the user → **Security credentials → Create access key**
5. Copy `Access Key ID` and `Secret Access Key`

---

## 🚀 Local Setup (Without Docker)

### Step 1: Install dependencies

```bash
git clone https://github.com/YOUR_USERNAME/s3-image-uploader.git
cd s3-image-uploader
npm install
```

### Step 2: Configure environment variables

```bash
cp .env.example .env
```

Edit `.env`:
```env
AWS_ACCESS_KEY_ID=AKIA...your_key
AWS_SECRET_ACCESS_KEY=your_secret_key
AWS_REGION=us-east-1
S3_BUCKET_NAME=my-image-uploads-bucket
```

### Step 3: Run two backend instances (open two terminals)

**Terminal 1 — Instance 1:**
```bash
npm run start:3001
```

Expected output:
```
[instance-1] Server running on port 3001
[instance-1] S3 Bucket: my-image-uploads-bucket
```

**Terminal 2 — Instance 2:**
```bash
npm run start:3002
```

Expected output:
```
[instance-2] Server running on port 3002
[instance-2] S3 Bucket: my-image-uploads-bucket
```

### Step 4: Configure NGINX

**Install NGINX (Ubuntu/Debian):**
```bash
sudo apt update && sudo apt install nginx -y
```

**Install NGINX (macOS):**
```bash
brew install nginx
```

**Windows:** Download from [nginx.org](https://nginx.org/en/download.html)

**Copy the config:**
```bash
# Ubuntu/Debian
sudo cp nginx/nginx.conf /etc/nginx/sites-available/s3-uploader
sudo ln -s /etc/nginx/sites-available/s3-uploader /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default  # remove default site

# macOS
sudo cp nginx/nginx.conf /usr/local/etc/nginx/nginx.conf
```

**Test and start NGINX:**
```bash
sudo nginx -t           # Test config for syntax errors
sudo nginx              # Start (or: sudo systemctl start nginx)
sudo nginx -s reload    # Reload after config changes
```

### Step 5: Test it!

```bash
curl -X POST http://localhost/upload \
  -F "image=@/path/to/your/photo.jpg"
```

You should see:
```json
{
  "url": "https://my-image-uploads-bucket.s3.amazonaws.com/1720000000000-uuid.jpg",
  "filename": "1720000000000-abc123.jpg",
  "size": 204800,
  "servedBy": "instance-1"
}
```

Send another request — notice `servedBy` alternates between `instance-1` and `instance-2`. That's the round-robin load balancer working!

---

## 🐳 Docker Setup (Easier — Bonus)

Runs everything (2 backends + NGINX) with a single command.

### Step 1: Create `.env` file (same as above)

### Step 2: Build and start all services

```bash
docker-compose up --build
```

This starts:
- `backend-instance-1` on port 3001
- `backend-instance-2` on port 3002
- `nginx-load-balancer` on port 80

### Step 3: Test

```bash
curl -X POST http://localhost/upload -F "image=@photo.jpg"
```

### Stop everything:

```bash
docker-compose down
```

---

## 🔁 NGINX Configuration Explained

```nginx
upstream backend_servers {
    server localhost:3001;   # Instance 1
    server localhost:3002;   # Instance 2
    keepalive 32;            # Reuse connections for performance
}

server {
    listen 80;
    client_max_body_size 2M;   # Match API's 2MB file limit

    location / {
        proxy_pass http://backend_servers;   # Forward to the upstream group
        proxy_set_header X-Real-IP $remote_addr;  # Pass real client IP
    }
}
```

**Round-robin** is NGINX's default algorithm. It cycles through each server in order:
- Request 1 → port 3001
- Request 2 → port 3002
- Request 3 → port 3001
- Request 4 → port 3002
- ...and so on

---

## ⚡ GitHub Actions CI Pipeline Explained

File: `.github/workflows/ci.yml`

| Step | What It Does | Fails Pipeline If... |
|------|-------------|----------------------|
| Checkout | Downloads repo code | Repo inaccessible |
| Setup Node.js | Installs Node 20 | N/A |
| Install deps | Runs `npm ci` | `package-lock.json` mismatch or missing package |
| Lint | Runs ESLint | Syntax/style errors |
| Run tests | Runs Jest | Any test fails |
| Smoke test | Starts server, hits `/health` | Server crashes or `/health` returns non-200 |

The pipeline runs on **every push** and **every pull request** to any branch.

If any step fails, the pipeline stops with a ❌ — you can see which step failed in the GitHub Actions tab.

---

## 📮 API Reference

### `POST /upload`

Upload an image file to S3.

**Request:**
- Method: `POST`
- Content-Type: `multipart/form-data`
- Field name: `image`
- Allowed types: `image/jpeg`, `image/png`
- Max size: `2MB`

**Postman Setup:**
1. Method: POST
2. URL: `http://localhost/upload`
3. Body → form-data
4. Key: `image` (type: File)
5. Value: select your image file

**curl Examples:**

```bash
# Upload a JPG
curl -X POST http://localhost/upload \
  -F "image=@/Users/you/photo.jpg"

# Upload a PNG
curl -X POST http://localhost/upload \
  -F "image=@/Users/you/photo.png"

# Send 4 requests to see load balancing
for i in 1 2 3 4; do
  curl -X POST http://localhost/upload -F "image=@photo.jpg"
  echo ""
done
```

**Success Response (200):**
```json
{
  "url": "https://my-bucket.s3.amazonaws.com/1720000000000-a1b2c3d4.jpg",
  "filename": "1720000000000-a1b2c3d4.jpg",
  "size": 204800,
  "servedBy": "instance-1"
}
```

**Error Responses:**

| Status | Reason | Example |
|--------|--------|---------|
| 400 | No file attached | `{ "error": "No image file provided..." }` |
| 400 | Wrong file type | `{ "error": "Only JPG and PNG image files are allowed" }` |
| 400 | File too large | `{ "error": "File size exceeds 2MB limit" }` |
| 500 | S3 upload failed | `{ "error": "Failed to upload image to S3", "details": "..." }` |

### `GET /health`

Check if a backend instance is running.

```bash
curl http://localhost:3001/health
curl http://localhost:3002/health
```

Response:
```json
{
  "status": "ok",
  "instance": "instance-1",
  "port": 3001,
  "timestamp": "2024-07-04T12:00:00.000Z"
}
```

---

## ✅ Verifying Load Balancing

Send 4 requests and check the `servedBy` field in responses:

```bash
for i in 1 2 3 4; do
  curl -s -X POST http://localhost/upload \
    -F "image=@photo.jpg" | python3 -m json.tool
  echo "---"
done
```

Expected output pattern:
```
{ "servedBy": "instance-1", ... }
---
{ "servedBy": "instance-2", ... }
---
{ "servedBy": "instance-1", ... }
---
{ "servedBy": "instance-2", ... }
```

Or check backend terminal logs directly — each instance prints every request it handles.

---

## 🧪 Running Tests

```bash
npm test
```

Tests use Jest + Supertest. AWS S3 is **mocked** — no real AWS calls during testing.

Test coverage:
- ✅ Health check returns 200
- ✅ Valid image upload returns S3 URL
- ✅ Missing file returns 400
- ✅ Wrong file type (e.g., `.txt`) returns 400
- ✅ File over 2MB returns 400

---

## ⭐ Bonus Features

### Enable Image Resizing
Resizes images to max 1024px wide before uploading (uses `sharp`):

```env
RESIZE_IMAGES=true
```

### Enable Signed URLs
Returns a pre-signed URL (expires in 1 hour) instead of a public URL:

```env
USE_SIGNED_URLS=true
```

---

## 🔧 Troubleshooting

| Problem | Fix |
|---------|-----|
| `NGINX 502 Bad Gateway` | Make sure both backend instances are running (`npm run start:3001` and `start:3002`) |
| `AccessDenied` from S3 | Check your IAM policy has `s3:PutObject` permission |
| `NoSuchBucket` | Verify `S3_BUCKET_NAME` in `.env` matches your actual bucket name |
| File not publicly accessible | Check bucket policy allows `s3:GetObject` for `Principal: *` |
| Port 80 permission denied | Run NGINX with `sudo` on Linux/Mac |

---

## 📜 License

MIT
