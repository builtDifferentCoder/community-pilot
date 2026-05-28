import os
import sys
import asyncio
import discord
from discord.ext import commands
from discord import app_commands
from typing import Optional

# Add monorepo root to sys.path to resolve 'packages.*' imports
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../..")))

from db import db, connect_db
from packages.ai.src.agent_graph import run_agent

DISCORD_BOT_TOKEN = os.getenv("DISCORD_BOT_TOKEN", "")

intents = discord.Intents.default()
intents.message_content = True

bot = commands.Bot(command_prefix="!", intents=intents)

# Run status flag
bot_running = False

@bot.event
async def on_ready():
    print(f"Logged in as {bot.user.name} (ID: {bot.user.id})")
    try:
        # Sync slash commands globally
        synced = await bot.tree.sync()
        print(f"Synced {len(synced)} slash commands globally.")
    except Exception as e:
        print(f"Failed to sync slash commands: {e}")

async def get_or_create_conversation(community_id: str, channel_id: int, title: str = "Discord Chat"):
    # Connect to DB if not connected
    await connect_db()
    conv = await db.conversation.find_first(
        where={
            "externalId": str(channel_id),
            "communityId": community_id
        }
    )
    if not conv:
        conv = await db.conversation.create(
            data={
                "externalId": str(channel_id),
                "communityId": community_id,
                "title": title
            }
        )
    return conv

async def save_message(conversation_id: str, content: str, sender_id: str, sender_name: str, is_bot: bool):
    await connect_db()
    await db.message.create(
        data={
            "conversationId": conversation_id,
            "content": content,
            "senderId": sender_id,
            "senderName": sender_name,
            "isBot": is_bot
        }
    )
    # Increment usage metric
    # Find or create usage metric for today
    from datetime import datetime
    today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    # Since we can have multiple metrics, let's look for one matching today and community
    # Retrieve community
    conv = await db.conversation.find_unique(where={"id": conversation_id})
    if conv:
        community_id = conv.communityId
        metric = await db.usagemetric.find_first(
            where={
                "communityId": community_id,
                "date": today
            }
        )
        if metric:
            await db.usagemetric.update(
                where={"id": metric.id},
                data={
                    "messagesCount": {"increment": 1}
                }
            )
        else:
            await db.usagemetric.create(
                data={
                    "communityId": community_id,
                    "date": today,
                    "messagesCount": 1,
                    "tokensUsed": 0
                }
            )

# 1. /ask slash command
@bot.tree.command(name="ask", description="Ask CommunityPilot agent a question.")
@app_commands.describe(question="The question to ask the AI agent")
async def ask_command(interaction: discord.Interaction, question: str):
    await interaction.response.defer()
    
    guild_id = interaction.guild_id
    if not guild_id:
        await interaction.followup.send("This command can only be used in a server.")
        return

    # Find community associated with guild
    await connect_db()
    community = await db.community.find_unique(where={"platformId": str(guild_id)})
    if not community:
        await interaction.followup.send("This server is not registered in the CommunityPilot dashboard. Please register it first.")
        return

    # Sync user message to DB
    conv = await get_or_create_conversation(community.id, interaction.channel_id, f"Discord Thread - {interaction.channel.name}")
    await save_message(conv.id, question, str(interaction.user.id), interaction.user.display_name, False)

    # Run LangGraph Agent workflow
    # Fetch recent history
    history_msgs = await db.message.find_many(
        where={"conversationId": conv.id},
        take=5,
        order={"createdAt": "asc"}
    )
    
    # Run
    agent_output = await run_agent(question, community.id, interaction.user.display_name)
    response_content = agent_output.get("response", "No response generated.")

    # Save agent message to DB
    await save_message(conv.id, response_content, "system-agent", "CommunityPilot Agent", True)

    # Reply to user
    await interaction.followup.send(response_content)

# 2. /summary slash command
@bot.tree.command(name="summary", description="Get an AI summary of recent messages in this channel.")
async def summary_command(interaction: discord.Interaction):
    await interaction.response.defer()
    
    guild_id = interaction.guild_id
    if not guild_id:
        await interaction.followup.send("This command can only be used in a server.")
        return

    await connect_db()
    community = await db.community.find_unique(where={"platformId": str(guild_id)})
    if not community:
        await interaction.followup.send("This server is not registered in CommunityPilot.")
        return

    # Pull recent messages from channel
    messages = []
    async for msg in interaction.channel.history(limit=50):
        if not msg.author.bot:
            messages.append(f"{msg.author.display_name}: {msg.content}")

    if not messages:
        await interaction.followup.send("No recent messages found to summarize.")
        return

    # Reverse to keep chronological order
    messages.reverse()
    chat_logs = "\n".join(messages)

    # Call LLM directly or use custom summarization tool
    from langchain_openai import ChatOpenAI
    from langchain_core.messages import SystemMessage, HumanMessage
    
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3)
    system_prompt = (
        "You are the On-demand Community Summarization Agent.\n"
        "Analyze the provided list of recent messages from a channel and generate a structured, bulleted summary "
        "of key discussions, questions, and decisions. Keep it readable and concise."
    )
    
    summary_res = await llm.ainvoke([
        SystemMessage(content=system_prompt),
        HumanMessage(content=f"Recent Messages:\n{chat_logs}")
    ])

    await interaction.followup.send(f"**Channel Summary (Recent 50 Messages):**\n\n{summary_res.content}")

# 3. /help slash command
@bot.tree.command(name="help", description="Learn how to use CommunityPilot.")
async def help_command(interaction: discord.Interaction):
    help_text = (
        "🤖 **CommunityPilot AI Assistant help**\n\n"
        "Here are my available slash commands:\n"
        "• `/ask <question>` - Ask the AI support agent questions using our uploaded resources.\n"
        "• `/summary` - Get a quick summary of the last 50 messages in this channel.\n"
        "• `/onboard` - Receive onboarding support guide and community starting rules.\n"
        "• `/help` - View this help menu.\n\n"
        "I also listen to direct mentions (@CommunityPilot) and support queries in dedicated channels!"
    )
    await interaction.response.send_message(help_text)

# 4. /onboard slash command
@bot.tree.command(name="onboard", description="Triggers onboarding welcome guide.")
async def onboard_command(interaction: discord.Interaction):
    await interaction.response.defer()
    
    guild_id = interaction.guild_id
    if not guild_id:
        await interaction.followup.send("This command can only be used in a server.")
        return

    await connect_db()
    community = await db.community.find_unique(where={"platformId": str(guild_id)})
    if not community:
        await interaction.followup.send("This server is not registered.")
        return
        
    # Run the onboarding agent flow
    agent_output = await run_agent("Hello! I just joined, how do I get started?", community.id, interaction.user.display_name)
    response_content = agent_output.get("response", "Welcome to the community!")
    
    await interaction.followup.send(response_content)

# On-message mentions listener
@bot.event
async def on_message(message: discord.Message):
    # Ignore own messages
    if message.author == bot.user:
        return

    # Check if the bot is mentioned or if it is a DM
    if bot.user.mentioned_in(message) and not message.mention_everyone:
        guild_id = message.guild.id if message.guild else None
        if not guild_id:
            await message.reply("Please message me inside a server where I am configured.")
            return

        await connect_db()
        community = await db.community.find_unique(where={"platformId": str(guild_id)})
        if not community:
            await message.reply("This server is not registered in CommunityPilot dashboard.")
            return

        # Strip the mention
        prompt = message.content.replace(f"<@{bot.user.id}>", "").strip()
        if not prompt:
            await message.reply("Yes? How can I help you today? You can ask me questions using `/ask`.")
            return

        # Start typing indicator
        async with message.channel.typing():
            # Sync user message to DB
            conv = await get_or_create_conversation(community.id, message.channel.id, f"Discord Chat - {message.channel.name}")
            await save_message(conv.id, prompt, str(message.author.id), message.author.display_name, False)

            # Run agent flow
            agent_output = await run_agent(prompt, community.id, message.author.display_name)
            response_content = agent_output.get("response", "I could not generate a response.")

            # Save bot message to DB
            await save_message(conv.id, response_content, "system-agent", "CommunityPilot Agent", True)
            
            # Reply
            await message.reply(response_content)

    await bot.process_commands(message)

# Async runner helpers
async def run_bot():
    global bot_running
    if DISCORD_BOT_TOKEN and DISCORD_BOT_TOKEN != "mock_discord_bot_token_here":
        try:
            bot_running = True
            await bot.start(DISCORD_BOT_TOKEN)
        except Exception as e:
            bot_running = False
            print(f"Error starting Discord Bot: {e}")
    else:
        print("Discord Bot Token not set or using mock token. Skipping bot execution.")

async def stop_bot():
    global bot_running
    if bot_running:
        await bot.close()
        bot_running = False
        print("Discord Bot connection closed.")
