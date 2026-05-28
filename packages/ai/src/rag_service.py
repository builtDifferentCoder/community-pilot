import os
import uuid
import requests
from bs4 import BeautifulSoup
from typing import List, Dict, Any
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_openai import OpenAIEmbeddings
from qdrant_client import QdrantClient
from qdrant_client.http import models
import fitz  # PyMuPDF

QDRANT_URL = os.getenv("QDRANT_URL", "http://localhost:6333")
QDRANT_API_KEY = os.getenv("QDRANT_API_KEY", "")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
COLLECTION_NAME = "community_knowledge"

class RAGService:
    def __init__(self):
        # Initialize Qdrant Client
        if QDRANT_URL:
            self.client = QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY)
        else:
            self.client = QdrantClient(":memory:")  # Fallback for tests/local run without docker
            
        # Initialize Embeddings (defaults to text-embedding-3-small, 1536 dims)
        self.embeddings = OpenAIEmbeddings(
            openai_api_key=OPENAI_API_KEY,
            model="text-embedding-3-small"
        )
        self.vector_dim = 1536
        self._ensure_collection_exists()

    def _ensure_collection_exists(self):
        try:
            collections = self.client.get_collections()
            exist = any(c.name == COLLECTION_NAME for c in collections.collections)
            if not exist:
                self.client.create_collection(
                    collection_name=COLLECTION_NAME,
                    vectors_config=models.VectorParams(
                        size=self.vector_dim,
                        distance=models.Distance.COSINE
                    )
                )
        except Exception as e:
            print(f"Warning: Failed to verify/create Qdrant collection: {e}")

    def _chunk_text(self, text: str) -> List[str]:
        splitter = RecursiveCharacterTextSplitter(
            chunk_size=1000,
            chunk_overlap=200,
            separators=["\n\n", "\n", " ", ""]
        )
        return splitter.split_text(text)

    async def ingest_text(self, text: str, document_id: str, community_id: str, title: str) -> int:
        chunks = self._chunk_text(text)
        if not chunks:
            return 0

        # Generate embeddings
        try:
            vectors = self.embeddings.embed_documents(chunks)
        except Exception as e:
            print(f"Warning: Failed to generate embeddings: {e}")
            # Fallback mock vectors so we don't crash the REST API
            vectors = [[0.0] * self.vector_dim for _ in chunks]

        # Upload to Qdrant
        points = []
        for idx, (chunk, vector) in enumerate(zip(chunks, vectors)):
            # Generate a deterministic UUID string using the document UUID and the chunk index
            try:
                point_id = str(uuid.uuid5(uuid.UUID(document_id), f"chunk_{idx}"))
            except Exception:
                # Fallback if document_id is not a valid UUID
                point_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{document_id}_chunk_{idx}"))
                
            points.append(
                models.PointStruct(
                    id=point_id,
                    vector=vector,
                    payload={
                        "document_id": document_id,
                        "community_id": community_id,
                        "title": title,
                        "content": chunk,
                        "chunk_index": idx
                    }
                )
            )

        try:
            self.client.upsert(
                collection_name=COLLECTION_NAME,
                wait=True,
                points=points
            )
        except Exception as e:
            print(f"Warning: Failed to upsert points to Qdrant: {e}")
            
        return len(chunks)

    async def ingest_pdf(self, file_path: str, document_id: str, community_id: str, title: str) -> int:
        text = ""
        try:
            doc = fitz.open(file_path)
            for page in doc:
                text += page.get_text() + "\n"
        except Exception as e:
            raise ValueError(f"Failed to read PDF file: {e}")
            
        return await self.ingest_text(text, document_id, community_id, title)

    async def ingest_url(self, url: str, document_id: str, community_id: str, title: str) -> int:
        try:
            response = requests.get(url, timeout=10)
            response.raise_for_status()
            soup = BeautifulSoup(response.text, "html.parser")
            
            # Remove scripts, style, iframe, etc.
            for s in soup(["script", "style", "nav", "footer", "header", "iframe"]):
                s.decompose()
                
            text = soup.get_text(separator="\n")
            # Clean up empty lines
            lines = [line.strip() for line in text.splitlines() if line.strip()]
            clean_text = "\n".join(lines)
        except Exception as e:
            raise ValueError(f"Failed to crawl URL: {e}")

        return await self.ingest_text(clean_text, document_id, community_id, title)

    async def retrieve(self, query: str, community_id: str, limit: int = 5) -> List[Dict[str, Any]]:
        try:
            # Embed query
            query_vector = self.embeddings.embed_query(query)

            # Build metadata filter
            filter_query = models.Filter(
                must=[
                    models.FieldCondition(
                        key="community_id",
                        match=models.MatchValue(value=community_id)
                    )
                ]
            )

            # Search Qdrant
            results = self.client.search(
                collection_name=COLLECTION_NAME,
                query_vector=query_vector,
                query_filter=filter_query,
                limit=limit
            )

            retrieved_docs = []
            for res in results:
                retrieved_docs.append({
                    "score": res.score,
                    "title": res.payload.get("title"),
                    "content": res.payload.get("content"),
                    "document_id": res.payload.get("document_id")
                })

            return retrieved_docs
        except Exception as e:
            print(f"Warning: Failed to retrieve from Qdrant: {e}")
            return []

    async def delete_document(self, document_id: str):
        self.client.delete(
            collection_name=COLLECTION_NAME,
            points_selector=models.FilterSelector(
                filter=models.Filter(
                    must=[
                        models.FieldCondition(
                            key="document_id",
                            match=models.MatchValue(value=document_id)
                        )
                    ]
                )
            )
        )
