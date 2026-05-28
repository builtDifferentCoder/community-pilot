import os
import sys
import shutil
import tempfile
import asyncio
from contextlib import asynccontextmanager
from typing import List, Optional

# Load environment variables from .env file
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

# Add monorepo root to sys.path to resolve 'packages.*' imports
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from fastapi import FastAPI, Depends, HTTPException, status, WebSocket, WebSocketDisconnect, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, HttpUrl

from db import db, connect_db, disconnect_db
from auth import verify_token
from discord_bot.bot import run_bot, stop_bot
from packages.ai.src.rag_service import RAGService
from packages.ai.src.agent_graph import run_agent

# Initialize services
rag_service = RAGService()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1. Connect to PostgreSQL via Prisma
    await connect_db()
    print("Database connected.")
    
    # 2. Start Discord bot as an async background task
    asyncio.create_task(run_bot())
    print("Discord Bot startup background task scheduled.")
    
    yield
    
    # 3. Shutdown steps
    await stop_bot()
    await disconnect_db()
    print("Database and Discord Bot shutdown complete.")

app = FastAPI(
    title="CommunityPilot API",
    description="Backend API supporting CommunityPilot AI Agents and RAG system.",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS for Next.js frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, restrict to frontend domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Pydantic Schemas
class ClerkUserWebhook(BaseModel):
    data: dict
    type: str

class OrgCreate(BaseModel):
    name: str

class CommunityCreate(BaseModel):
    name: str
    platform: str # e.g. "DISCORD", "TELEGRAM"
    platformId: str # e.g. Discord Guild ID

class AgentUpdate(BaseModel):
    name: Optional[str] = None
    systemPrompt: Optional[str] = None
    temperature: Optional[float] = None
    isActive: Optional[bool] = None

class CrawlRequest(BaseModel):
    url: HttpUrl
    title: str

# ----------------- REST ENDPOINTS -----------------

@app.get("/api/health")
async def health_check():
    return {"status": "ok", "database": db.is_connected()}

# Clerk Webhook for User Synchronization
@app.post("/api/webhooks/clerk")
async def clerk_webhook(payload: dict):
    # Retrieve event type
    evt_type = payload.get("type")
    data = payload.get("data", {})
    
    if evt_type == "user.created" or evt_type == "user.updated":
        user_id = data.get("id")
        email_addresses = data.get("email_addresses", [])
        email = email_addresses[0].get("email_address") if email_addresses else None
        first_name = data.get("first_name", "")
        last_name = data.get("last_name", "")
        image_url = data.get("image_url", "")
        
        if not user_id or not email:
            raise HTTPException(status_code=400, detail="Missing required user fields.")
            
        await connect_db()
        await db.user.upsert(
            where={"id": user_id},
            data={
                "create": {
                    "id": user_id,
                    "email": email,
                    "name": f"{first_name} {last_name}".strip() or "User",
                    "imageUrl": image_url
                },
                "update": {
                    "email": email,
                    "name": f"{first_name} {last_name}".strip() or "User",
                    "imageUrl": image_url
                }
            }
        )
        return {"status": "success", "event": evt_type}
        
    return {"status": "ignored"}

# Organizations Protected Endpoints
@app.get("/api/organizations")
async def get_organizations(user: dict = Depends(verify_token)):
    user_id = user["sub"]
    await connect_db()
    orgs = await db.organization.find_many(
        where={
            "OR": [
                {"ownerId": user_id},
                {"members": {"some": {"userId": user_id}}}
            ]
        },
        include={"communities": True}
    )
    return orgs

@app.post("/api/organizations")
async def create_organization(data: OrgCreate, user: dict = Depends(verify_token)):
    user_id = user["sub"]
    await connect_db()
    # Check if user exists in our DB, if not upsert using token info
    # (Just in case Clerk webhook hasn't run yet)
    await db.user.upsert(
        where={"id": user_id},
        data={
            "create": {
                "id": user_id,
                "email": user.get("email", f"{user_id}@clerk.local"),
                "name": user.get("name", "User")
            },
            "update": {}
        }
    )
    
    org = await db.organization.create(
        data={
            "name": data.name,
            "ownerId": user_id,
            "members": {
                "create": {
                    "userId": user_id,
                    "role": "OWNER"
                }
            }
        }
    )
    return org

# Communities Endpoints
@app.post("/api/organizations/{org_id}/communities")
async def create_community(org_id: str, data: CommunityCreate, user: dict = Depends(verify_token)):
    await connect_db()
    community = await db.community.create(
        data={
            "name": data.name,
            "platform": data.platform,
            "platformId": data.platformId,
            "organizationId": org_id,
            "agents": {
                "create": {
                    "name": f"{data.name} Bot",
                    "systemPrompt": "You are a helpful community assistant. Answer questions based on retrieved context.",
                    "temperature": 0.7
                }
            }
        }
    )
    return community

@app.get("/api/communities/{community_id}/agent")
async def get_agent_settings(community_id: str, user: dict = Depends(verify_token)):
    await connect_db()
    agent = await db.agent.find_first(
        where={"communityId": community_id}
    )
    if not agent:
        raise HTTPException(status_code=404, detail="Agent configuration not found.")
    return agent

@app.patch("/api/communities/{community_id}/agent")
async def update_agent_settings(community_id: str, data: AgentUpdate, user: dict = Depends(verify_token)):
    await connect_db()
    agent = await db.agent.find_first(where={"communityId": community_id})
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found.")
        
    update_data = {}
    if data.name is not None: update_data["name"] = data.name
    if data.systemPrompt is not None: update_data["systemPrompt"] = data.systemPrompt
    if data.temperature is not None: update_data["temperature"] = data.temperature
    if data.isActive is not None: update_data["isActive"] = data.isActive
    
    updated = await db.agent.update(
        where={"id": agent.id},
        data=update_data
    )
    return updated

# RAG Ingestion Endpoints
@app.post("/api/communities/{community_id}/documents/upload")
async def upload_document(
    community_id: str,
    file: UploadFile = File(...),
    user: dict = Depends(verify_token)
):
    if not file.filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
        
    await connect_db()
    # Create Document record in PostgreSQL
    doc_record = await db.document.create(
        data={
            "title": file.filename,
            "sourceType": "UPLOAD",
            "communityId": community_id
        }
    )
    
    # Save PDF locally temporarily
    temp_dir = tempfile.mkdtemp()
    temp_path = os.path.join(temp_dir, file.filename)
    try:
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        # Ingest to Qdrant vector store
        chunks_count = await rag_service.ingest_pdf(
            file_path=temp_path,
            document_id=doc_record.id,
            community_id=community_id,
            title=file.filename
        )
        
        # Update content field with metadata
        await db.document.update(
            where={"id": doc_record.id},
            data={"content": f"Ingested {chunks_count} chunks successfully."}
        )
    except Exception as e:
        await db.document.delete(where={"id": doc_record.id})
        raise HTTPException(status_code=500, detail=f"Ingestion failed: {str(e)}")
    finally:
        shutil.rmtree(temp_dir)
        
    return {"status": "success", "document_id": doc_record.id, "chunks_ingested": chunks_count}

@app.post("/api/communities/{community_id}/documents/crawl")
async def crawl_website(community_id: str, data: CrawlRequest, user: dict = Depends(verify_token)):
    await connect_db()
    # Create Document record
    doc_record = await db.document.create(
        data={
            "title": data.title,
            "fileUrl": str(data.url),
            "sourceType": "CRAWL",
            "communityId": community_id
        }
    )
    
    try:
        chunks_count = await rag_service.ingest_url(
            url=str(data.url),
            document_id=doc_record.id,
            community_id=community_id,
            title=data.title
        )
        await db.document.update(
            where={"id": doc_record.id},
            data={"content": f"Ingested {chunks_count} crawled chunks successfully."}
        )
    except Exception as e:
        await db.document.delete(where={"id": doc_record.id})
        raise HTTPException(status_code=500, detail=f"Web crawling failed: {str(e)}")
        
    return {"status": "success", "document_id": doc_record.id, "chunks_ingested": chunks_count}

@app.get("/api/communities/{community_id}/documents")
async def get_documents(community_id: str, user: dict = Depends(verify_token)):
    await connect_db()
    docs = await db.document.find_many(
        where={"communityId": community_id},
        order={"createdAt": "desc"}
    )
    return docs

# Conversations Log Endpoints
@app.get("/api/communities/{community_id}/conversations")
async def get_conversations(community_id: str, user: dict = Depends(verify_token)):
    await connect_db()
    convs = await db.conversation.find_many(
        where={"communityId": community_id},
        include={"messages": True},
        order={"updatedAt": "desc"}
    )
    return convs

@app.get("/api/communities/{community_id}/conversations/{conv_id}/messages")
async def get_messages(community_id: str, conv_id: str, user: dict = Depends(verify_token)):
    await connect_db()
    messages = await db.message.find_many(
        where={"conversationId": conv_id},
        order={"createdAt": "asc"}
    )
    return messages

# Analytics Endpoints
@app.get("/api/communities/{community_id}/analytics")
async def get_analytics(community_id: str, user: dict = Depends(verify_token)):
    await connect_db()
    # 1. Total questions answered (messages from system-agent)
    total_answers = await db.message.count(
        where={
            "isBot": True,
            "senderId": "system-agent",
            "conversation": {"communityId": community_id}
        }
    )
    
    # 2. Total active users (unique senderId)
    senders = await db.message.group_by(
        by=["senderId"],
        where={
            "isBot": False,
            "conversation": {"communityId": community_id}
        }
    )
    active_users = len(senders)
    
    # 3. Monthly message volume from metrics
    metrics = await db.usagemetric.find_many(
        where={"communityId": community_id},
        order={"date": "desc"},
        take=30
    )
    
    # Aggregated stats
    total_tokens = sum(m.tokensUsed for m in metrics)
    total_messages = sum(m.messagesCount for m in metrics)
    
    # Prepare chart metrics
    chart_data = [{"date": m.date.strftime("%Y-%m-%d"), "messages": m.messagesCount} for m in reversed(metrics)]
    
    return {
        "totalAnswers": total_answers,
        "activeUsers": active_users,
        "totalTokens": total_tokens,
        "monthlyMessages": total_messages,
        "chartData": chart_data
    }

# ----------------- REAL-TIME CHAT WEBSOCKETS -----------------

class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)

    async def send_personal_message(self, message: dict, websocket: WebSocket):
        await websocket.send_json(message)

ws_manager = ConnectionManager()

@app.websocket("/api/ws/chat/{community_id}")
async def websocket_chat(websocket: WebSocket, community_id: str):
    await ws_manager.connect(websocket)
    
    # Optional authorization can be completed by receiving token in connection subprotocol/query
    try:
        while True:
            # Receive incoming message
            data = await websocket.receive_json()
            user_message = data.get("message", "").strip()
            sender_name = data.get("senderName", "Admin").strip() or "Admin"
            
            if not user_message:
                continue
                
            # Create a mock conversation for websocket session
            await connect_db()
            conv = await db.conversation.find_first(
                where={
                    "externalId": f"ws-{community_id}",
                    "communityId": community_id
                }
            )
            if not conv:
                conv = await db.conversation.create(
                    data={
                        "externalId": f"ws-{community_id}",
                        "communityId": community_id,
                        "title": "WebSocket Live Preview"
                    }
                )
                
            # Save user message
            await db.message.create(
                data={
                    "conversationId": conv.id,
                    "content": user_message,
                    "senderId": "ws-user",
                    "senderName": sender_name,
                    "isBot": False
                }
            )
            
            # Send immediate ACK
            await ws_manager.send_personal_message({
                "type": "status",
                "content": "thinking"
            }, websocket)
            
            # Run LangGraph orchestrator
            agent_output = await run_agent(
                message=user_message,
                community_id=community_id,
                sender_name=sender_name
            )
            
            response_text = agent_output.get("response", "Could not formulate response.")
            intent = agent_output.get("intent", "general")
            confidence = agent_output.get("confidence", 1.0)
            
            # Save bot message
            await db.message.create(
                data={
                    "conversationId": conv.id,
                    "content": response_text,
                    "senderId": "system-agent",
                    "senderName": "Agent",
                    "isBot": True
                }
            )
            
            # Send response packet back to websocket client
            await ws_manager.send_personal_message({
                "type": "message",
                "sender": "Agent",
                "content": response_text,
                "intent": intent,
                "confidence": confidence,
                "escalated": agent_output.get("escalate", False)
            }, websocket)
            
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception as e:
        print(f"Error in websocket chat: {e}")
        import traceback
        traceback.print_exc()
        try:
            await ws_manager.send_personal_message({
                "type": "message",
                "sender": "Agent",
                "content": f"An error occurred in the agent orchestrator: {str(e)}",
                "intent": "general",
                "confidence": 0.0,
                "escalated": True
            }, websocket)
        except Exception:
            pass
        ws_manager.disconnect(websocket)
