FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    nodejs \
    npm \
    && rm -rf /var/lib/apt/lists/*

# Copy packages and app code
COPY packages/ai /packages/ai
COPY packages/db /packages/db
COPY apps/api /app

# Install dependencies and local editable packages
RUN pip install --no-cache-dir -r requirements.txt

# Install Prisma CLI and generate database client inside the packages/db project context
WORKDIR /packages/db
RUN npm install prisma@5.17.0 -D && npx prisma generate

WORKDIR /app
EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
