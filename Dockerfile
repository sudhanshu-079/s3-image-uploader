FROM node:20-alpine

# Set working directory
WORKDIR /app

# Copy package files first (layer caching — only reinstalls if package.json changes)
COPY package*.json ./

# Install production dependencies only
RUN npm ci --only=production

# Copy source code
COPY server/ ./server/

# Expose the port (set via ENV at runtime)
EXPOSE 3001

# Run the server
CMD ["node", "server/index.js"]
