import os
import json
from typing import List, Dict, Any, TypedDict, Literal
from pydantic import BaseModel, Field
from langchain_openai import ChatOpenAI
from langchain_core.messages import BaseMessage, HumanMessage, AIMessage, SystemMessage
from langgraph.graph import StateGraph, END

from .rag_service import RAGService

# Define state structure
class AgentState(TypedDict):
    messages: List[BaseMessage]
    community_id: str
    sender_name: str
    intent: str
    confidence: float
    retrieved_context: str
    escalate: bool
    response: str

# Define intent classification schema for LLM structured output
class IntentClassifier(BaseModel):
    intent: Literal["support", "moderation", "onboarding", "general"] = Field(
        description="The classified intent of the user message. 'support' for RAG queries, 'moderation' for offensive content, 'onboarding' for new users asking how to start, 'general' for small talk or greetings."
    )
    confidence: float = Field(
        description="Confidence score for this classification from 0.0 to 1.0."
    )

class ConfidenceEvaluator(BaseModel):
    confidence: float = Field(
        description="Confidence score from 0.0 to 1.0 indicating if the context is sufficient to fully answer the query without hallucinating."
    )
    explanation: str = Field(
        description="Brief explanation for the confidence score."
    )

# Initialize LLM and RAG
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
llm = ChatOpenAI(
    openai_api_key=OPENAI_API_KEY,
    model="gpt-4o-mini",
    temperature=0.2
)
rag_service = RAGService()

# ----------------- NODES -----------------

async def router_node(state: AgentState) -> Dict[str, Any]:
    """Classifies user intent to route to the correct agent node."""
    last_message = state["messages"][-1].content
    
    system_prompt = (
        "You are the intent routing orchestrator for CommunityPilot, an AI community agent.\n"
        "Analyze the user's message and determine the correct intent routing."
    )
    
    # Use structured output
    structured_llm = llm.with_structured_output(IntentClassifier)
    classification = await structured_llm.ainvoke([
        SystemMessage(content=system_prompt),
        HumanMessage(content=f"Message: {last_message}")
    ])
    
    return {
        "intent": classification.intent,
        "confidence": classification.confidence
    }

async def moderator_node(state: AgentState) -> Dict[str, Any]:
    """Filters or responds to policy violations/toxic input."""
    last_message = state["messages"][-1].content
    sender = state.get("sender_name", "User")
    
    system_prompt = (
        "You are the Safety & Moderation Agent for CommunityPilot.\n"
        "Your task is to identify spam, toxicity, self-promotion, or abusive language.\n"
        "If a violation is found, warn the user politely but firmly and cite general community rules.\n"
        "If no violation is found, respond indicating the message is clean."
    )
    
    response = await llm.ainvoke([
        SystemMessage(content=system_prompt),
        HumanMessage(content=f"Sender: {sender}\nMessage: {last_message}")
    ])
    
    return {
        "response": response.content
    }

async def onboarding_node(state: AgentState) -> Dict[str, Any]:
    """Welcomes new members and provides guidelines."""
    sender = state.get("sender_name", "User")
    
    system_prompt = (
        f"You are the Onboarding Agent for CommunityPilot.\n"
        f"A user named {sender} has joined or asked how to get started in the community.\n"
        f"Provide a warm, enthusiastic welcome, brief instructions on how they can explore channels, "
        f"and let them know they can ask you any questions using `/ask` or mentioning you."
    )
    
    response = await llm.ainvoke([
        SystemMessage(content=system_prompt),
        state["messages"][-1]
    ])
    
    return {
        "response": response.content
    }

async def support_node(state: AgentState) -> Dict[str, Any]:
    """Performs document retrieval (RAG) and answers community questions."""
    last_message = state["messages"][-1].content
    community_id = state.get("community_id", "")
    
    # 1. Retrieve documents from Qdrant
    retrieved_docs = await rag_service.retrieve(last_message, community_id, limit=4)
    
    if not retrieved_docs:
        context = "No documentation found in the vector database."
    else:
        context = "\n---\n".join([f"Source: {doc['title']}\nContent: {doc['content']}" for doc in retrieved_docs])
    
    # 2. Evaluate context sufficiency (Confidence Scoring)
    system_eval_prompt = (
        "Evaluate if the retrieved context contains enough factual information to fully and accurately "
        "answer the user query. Rate your confidence from 0.0 (no info/unrelated) to 1.0 (perfectly sufficient)."
    )
    structured_eval = llm.with_structured_output(ConfidenceEvaluator)
    eval_res = await structured_eval.ainvoke([
        SystemMessage(content=system_eval_prompt),
        HumanMessage(content=f"Query: {last_message}\n\nContext:\n{context}")
    ])
    
    # If confidence is too low, escalate and generate placeholder response
    if eval_res.confidence < 0.4:
        return {
            "retrieved_context": context,
            "confidence": eval_res.confidence,
            "escalate": True,
            "response": "I apologize, but I couldn't find a definitive answer to your question in our community resources. I've flagged this thread for a human team member to assist you directly!"
        }
        
    # 3. Generate answer based on context
    system_answer_prompt = (
        "You are the Support Agent for CommunityPilot. Answer the user's question based strictly on the "
        "provided context. Do not hallucinate or guess details. If the information is not present, be "
        "transparent about it. Cite sources if applicable."
    )
    
    response = await llm.ainvoke([
        SystemMessage(content=system_answer_prompt),
        HumanMessage(content=f"Context:\n{context}\n\nQuestion: {last_message}")
    ])
    
    return {
        "retrieved_context": context,
        "confidence": eval_res.confidence,
        "escalate": False,
        "response": response.content
    }

async def general_node(state: AgentState) -> Dict[str, Any]:
    """Handles general conversational chats/greetings."""
    system_prompt = (
        "You are CommunityPilot, an AI Assistant for online communities. Help users, keep your answers concise, "
        "energetic, and helpful."
    )
    
    response = await llm.ainvoke([
        SystemMessage(content=system_prompt),
        state["messages"][-1]
    ])
    
    return {
        "response": response.content
    }

# ----------------- ROUTER LOGIC -----------------

def route_intent(state: AgentState) -> str:
    intent = state.get("intent", "general")
    if intent == "moderation":
        return "moderator_agent"
    elif intent == "onboarding":
        return "onboarding_agent"
    elif intent == "support":
        return "support_agent"
    else:
        return "general_agent"

# ----------------- GRAPH COMPILATION -----------------

workflow = StateGraph(AgentState)

# Add nodes
workflow.add_node("router", router_node)
workflow.add_node("moderator_agent", moderator_node)
workflow.add_node("onboarding_agent", onboarding_node)
workflow.add_node("support_agent", support_node)
workflow.add_node("general_agent", general_node)

# Set entry point
workflow.set_entry_point("router")

# Add routing edges
workflow.add_conditional_edges(
    "router",
    route_intent,
    {
        "moderator_agent": "moderator_agent",
        "onboarding_agent": "onboarding_agent",
        "support_agent": "support_agent",
        "general_agent": "general_agent"
    }
)

# Connect agent nodes to END
workflow.add_edge("moderator_agent", END)
workflow.add_edge("onboarding_agent", END)
workflow.add_edge("support_agent", END)
workflow.add_edge("general_agent", END)

# Compile graph
agent_graph = workflow.compile()

# Helper execution entry point
async def run_agent(message: str, community_id: str, sender_name: str = "User", history: List[BaseMessage] = None) -> AgentState:
    history = history or []
    state_input = {
        "messages": history + [HumanMessage(content=message)],
        "community_id": community_id,
        "sender_name": sender_name,
        "intent": "",
        "confidence": 1.0,
        "retrieved_context": "",
        "escalate": False,
        "response": ""
    }
    
    # Async stream or execute graph
    output = await agent_graph.ainvoke(state_input)
    return output
