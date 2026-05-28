FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    nodejs \
    npm \
    && rm -rf /var/lib/apt/lists/*

# Install Prisma CLI globally so the python wrapper can use it directly
RUN npm install -g prisma@5.17.0

# Copy packages and app code
COPY packages/ai /packages/ai
COPY packages/db /packages/db
COPY apps/api /app

# Install dependencies and local editable packages
RUN pip install --no-cache-dir -r requirements.txt

# Run Prisma client generation inside the container image
RUN python -m prisma generate --schema=/packages/db/prisma/schema.prisma

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
