FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    git \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Install Semgrep inside an isolated virtualenv to comply with Debian PEP 668
RUN python3 -m venv /opt/semgrep-venv \
  && /opt/semgrep-venv/bin/pip install --no-cache-dir --upgrade pip semgrep \
  && ln -s /opt/semgrep-venv/bin/semgrep /usr/local/bin/semgrep

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

ENV NODE_ENV=production
ENV PORT=4000
ENV SEMGREP_BIN=semgrep

EXPOSE 4000

CMD ["node", "src/server.js"]
