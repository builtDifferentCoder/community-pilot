'use client';

import { useState, useEffect, useRef } from 'react';
import { useAuth, useUser, UserButton } from '@clerk/nextjs';
import { 
  BarChart3, 
  Settings, 
  Database, 
  MessageSquare, 
  Play, 
  Plus, 
  Globe, 
  FileText, 
  Send, 
  CheckCircle2, 
  AlertTriangle, 
  Users, 
  Bot, 
  Sparkles,
  RefreshCw,
  Loader2,
  ChevronDown,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://127.0.0.1:8000';
const WS_BACKEND_URL = process.env.NEXT_PUBLIC_WS_BACKEND_URL || 'ws://127.0.0.1:8000';

type TabType = 'overview' | 'agent' | 'knowledge' | 'logs' | 'playground';

interface Document {
  id: string;
  title: string;
  sourceType: string;
  fileUrl: string | null;
  createdAt: string;
}

interface Message {
  id: string;
  content: string;
  senderName: string;
  isBot: boolean;
  createdAt: string;
}

interface Conversation {
  id: string;
  externalId: string | null;
  title: string | null;
  updatedAt: string;
  messages?: Message[];
}

const sparklineData1 = [{ v: 10 }, { v: 15 }, { v: 12 }, { v: 22 }, { v: 18 }, { v: 28 }, { v: 24 }, { v: 35 }];
const sparklineData2 = [{ v: 5 }, { v: 18 }, { v: 8 }, { v: 24 }, { v: 10 }, { v: 30 }, { v: 15 }, { v: 42 }];
const sparklineData3 = [{ v: 20 }, { v: 15 }, { v: 25 }, { v: 10 }, { v: 30 }, { v: 18 }, { v: 35 }, { v: 40 }];
const sparklineData4 = [{ v: 12 }, { v: 14 }, { v: 10 }, { v: 18 }, { v: 15 }, { v: 22 }, { v: 20 }, { v: 30 }];

export default function Dashboard() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  
  // Organization and Community state
  const [orgs, setOrgs] = useState<any[]>([]);
  const [activeOrg, setActiveOrg] = useState<any>(null);
  const [activeCommunity, setActiveCommunity] = useState<any>(null);
  const [showNewOrgModal, setShowNewOrgModal] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');
  const [showNewCommunityModal, setShowNewCommunityModal] = useState(false);
  const [newCommunityName, setNewCommunityName] = useState('');
  const [newCommunityGuildId, setNewCommunityGuildId] = useState('');
  
  // Custom Dropdown Open/Close states
  const [showOrgDropdown, setShowOrgDropdown] = useState(false);
  const [showCommunityDropdown, setShowCommunityDropdown] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  
  // Dashboard content states
  const [analytics, setAnalytics] = useState<any>({
    totalAnswers: 0,
    activeUsers: 0,
    totalTokens: 0,
    monthlyMessages: 0,
    chartData: []
  });
  const [agentSettings, setAgentSettings] = useState<any>({
    name: '',
    systemPrompt: '',
    temperature: 0.7,
    isActive: true
  });
  const [documents, setDocuments] = useState<Document[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  
  // Ingest/Crawl form states
  const [crawlUrl, setCrawlUrl] = useState('');
  const [crawlTitle, setCrawlTitle] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Playground WebSocket states
  const [wsMessages, setWsMessages] = useState<any[]>([]);
  const [wsInput, setWsInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Trigger Toast Notification
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  // Load Orgs on mount
  useEffect(() => {
    fetchOrgs();
  }, [user]);

  // Load community-specific content when activeCommunity changes
  useEffect(() => {
    if (activeCommunity) {
      fetchAnalytics();
      fetchAgentSettings();
      fetchDocuments();
      fetchConversations();
      setupPlaygroundWebSocket();
    }
  }, [activeCommunity]);

  // Scroll playground chat to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [wsMessages, isThinking]);

  // API Call helper with Auth headers
  const apiCall = async (endpoint: string, options: RequestInit = {}) => {
    const token = await getToken();
    const headers = {
      'Authorization': `Bearer ${token}`,
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    };
    const response = await fetch(`${BACKEND_URL}${endpoint}`, { ...options, headers });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Unknown error occurred' }));
      throw new Error(err.detail || 'API request failed');
    }
    return response.json();
  };

  // Fetch Actions
  const fetchOrgs = async () => {
    try {
      const data = await apiCall('/api/organizations');
      setOrgs(data);
      if (data.length > 0) {
        setActiveOrg(data[0]);
        if (data[0].communities?.length > 0) {
          setActiveCommunity(data[0].communities[0]);
        }
      }
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const fetchAnalytics = async () => {
    if (!activeCommunity) return;
    try {
      const data = await apiCall(`/api/communities/${activeCommunity.id}/analytics`);
      setAnalytics(data);
    } catch (e: any) {
      console.error(e);
    }
  };

  const fetchAgentSettings = async () => {
    if (!activeCommunity) return;
    try {
      const data = await apiCall(`/api/communities/${activeCommunity.id}/agent`);
      setAgentSettings(data);
    } catch (e: any) {
      console.error(e);
    }
  };

  const fetchDocuments = async () => {
    if (!activeCommunity) return;
    try {
      const data = await apiCall(`/api/communities/${activeCommunity.id}/documents`);
      setDocuments(data);
    } catch (e: any) {
      console.error(e);
    }
  };

  const fetchConversations = async () => {
    if (!activeCommunity) return;
    try {
      const data = await apiCall(`/api/communities/${activeCommunity.id}/conversations`);
      setConversations(data);
      if (data.length > 0 && !selectedConversation) {
        setSelectedConversation(data[0]);
      }
    } catch (e: any) {
      console.error(e);
    }
  };

  // Mutative Actions
  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    try {
      await apiCall('/api/organizations', {
        method: 'POST',
        body: JSON.stringify({ name: newOrgName })
      });
      showToast('Organization created successfully!');
      setShowNewOrgModal(false);
      setNewOrgName('');
      fetchOrgs();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommunityName.trim() || !newCommunityGuildId.trim() || !activeOrg) return;
    try {
      await apiCall(`/api/organizations/${activeOrg.id}/communities`, {
        method: 'POST',
        body: JSON.stringify({
          name: newCommunityName,
          platform: 'DISCORD',
          platformId: newCommunityGuildId
        })
      });
      showToast('Community Pilot created!');
      setShowNewCommunityModal(false);
      setNewCommunityName('');
      setNewCommunityGuildId('');
      fetchOrgs();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleUpdateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCommunity) return;
    setLoadingAction('agent');
    try {
      await apiCall(`/api/communities/${activeCommunity.id}/agent`, {
        method: 'PATCH',
        body: JSON.stringify(agentSettings)
      });
      showToast('Agent configurations saved.');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleCrawlUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crawlUrl.trim() || !activeCommunity) return;
    setLoadingAction('crawl');
    try {
      await apiCall(`/api/communities/${activeCommunity.id}/documents/crawl`, {
        method: 'POST',
        body: JSON.stringify({
          url: crawlUrl,
          title: crawlTitle || 'Crawled Site'
        })
      });
      showToast('Website crawled and indexed!');
      setCrawlUrl('');
      setCrawlTitle('');
      fetchDocuments();
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile || !activeCommunity) return;
    setLoadingAction('upload');
    
    const formData = new FormData();
    formData.append('file', pdfFile);
    
    try {
      await apiCall(`/api/communities/${activeCommunity.id}/documents/upload`, {
        method: 'POST',
        body: formData
      });
      showToast('PDF uploaded and indexed successfully!');
      setPdfFile(null);
      fetchDocuments();
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setLoadingAction(null);
    }
  };

  // WebSocket Live Playground Setup
  const setupPlaygroundWebSocket = (clearMessages = true) => {
    if (!activeCommunity) return;
    if (wsRef.current) {
      wsRef.current.onmessage = null;
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.close();
    }
    
    if (clearMessages) {
      setWsMessages([]);
    }
    setIsThinking(false);
    
    console.log(`Connecting to WebSocket: ${WS_BACKEND_URL}/api/ws/chat/${activeCommunity.id}`);
    const ws = new WebSocket(`${WS_BACKEND_URL}/api/ws/chat/${activeCommunity.id}`);
    
    ws.onopen = () => {
      console.log('Playground WebSocket successfully opened.');
    };
    
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'status' && data.content === 'thinking') {
          setIsThinking(true);
        } else if (data.type === 'message') {
          setIsThinking(false);
          setWsMessages(prev => [...prev, {
            sender: data.sender,
            content: data.content,
            isBot: true,
            intent: data.intent,
            confidence: data.confidence,
            escalated: data.escalated,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }]);
        }
      } catch (err) {
        console.error('Error parsing WebSocket message:', err);
      }
    };

    ws.onerror = (error) => {
      console.error('Playground WebSocket error:', error);
      showToast('WebSocket connection error. Make sure the API server is running.', 'error');
    };

    ws.onclose = (event) => {
      console.log(`Playground WebSocket closed. Code: ${event.code}`);
      setIsThinking(false);
    };

    wsRef.current = ws;
  };

  const sendPlaygroundMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsInput.trim()) return;
    
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      showToast('Connection to Agent is not active. Attempting to reconnect...', 'error');
      setWsMessages(prev => [...prev, {
        sender: 'System',
        content: '⚠️ Failed to send message: Connection to AI agent is offline. Retrying connection...',
        isBot: true,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }]);
      setupPlaygroundWebSocket(false);
      return;
    }
    
    const msg = wsInput;
    setWsInput('');
    setWsMessages(prev => [...prev, {
      sender: user?.fullName || 'Admin',
      content: msg,
      isBot: false,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }]);
    
    try {
      wsRef.current.send(JSON.stringify({
        message: msg,
        senderName: user?.fullName || 'Admin'
      }));
    } catch (err: any) {
      console.error('Error sending WebSocket message:', err);
      showToast(`Failed to send message: ${err.message}`, 'error');
    }
  };

  return (
    <div className="flex h-screen bg-background text-foreground overflow-hidden font-sans">
      
      {/* Toast Notification */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-xl backdrop-blur-md border ${
          toast.type === 'success' 
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300' 
            : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
        }`}>
          {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      )}

      {/* Sidebar */}
      <aside className={`border-r border-sidebar-border bg-sidebar text-sidebar-foreground flex flex-col justify-between p-5 select-none transition-all duration-300 ease-in-out shrink-0 ${
        isSidebarCollapsed ? 'w-20' : 'w-72'
      }`}>
        <div className="flex flex-col gap-6">
          
          {/* Custom Wings brand logo & Title */}
          <div className="flex items-center justify-between min-h-[44px]">
            <div className={`flex items-center ${isSidebarCollapsed ? 'justify-center w-full' : 'gap-3 px-1'}`}>
              <img 
                src="/logo.png" 
                alt="CommunityPilot Logo" 
                className="w-11 h-11 rounded-xl object-cover shadow-lg shadow-primary/20 shrink-0 cursor-pointer hover:scale-105 transition" 
                onClick={() => isSidebarCollapsed && setIsSidebarCollapsed(false)}
              />
              {!isSidebarCollapsed && (
                <div className="flex flex-col animate-in fade-in duration-300">
                  <span className="text-[17px] font-black tracking-tight text-white leading-none">
                    CommunityPilot
                  </span>
                  <span className="text-[9px] uppercase tracking-widest text-primary font-bold mt-1.5 leading-none">
                    AI Orchestrator
                  </span>
                </div>
              )}
            </div>
            {!isSidebarCollapsed && (
              <button 
                type="button" 
                onClick={() => setIsSidebarCollapsed(true)}
                className="p-1.5 rounded-lg hover:bg-sidebar-accent/50 text-sidebar-foreground/50 hover:text-sidebar-foreground cursor-pointer transition shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Org & Community Pickers */}
          {isSidebarCollapsed ? (
            <div className="flex flex-col gap-3 items-center">
              
              {/* Org Dropdown Collapsed */}
              <div className="relative w-full flex justify-center">
                <button 
                  type="button"
                  onClick={() => {
                    setShowOrgDropdown(!showOrgDropdown);
                    setShowCommunityDropdown(false);
                  }}
                  className="w-10 h-10 rounded-xl bg-input border border-sidebar-border flex items-center justify-center text-xs font-bold text-foreground hover:bg-sidebar-accent/30 transition cursor-pointer shadow-sm shrink-0"
                  title={activeOrg ? activeOrg.name : "Select Organization"}
                >
                  {activeOrg ? activeOrg.name.charAt(0).toUpperCase() : "?"}
                </button>
                {showOrgDropdown && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowOrgDropdown(false)} />
                    <div className="absolute left-12 top-0 w-48 bg-card border border-sidebar-border rounded-lg shadow-xl z-50 py-1 max-h-48 overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
                      {orgs.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground">No organizations...</div>
                      ) : (
                        orgs.map(o => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              setActiveOrg(o);
                              if (o.communities?.length > 0) {
                                  setActiveCommunity(o.communities[0]);
                              } else {
                                  setActiveCommunity(null);
                              }
                              setShowOrgDropdown(false);
                            }}
                            className="w-full text-left px-3 py-2 text-xs text-foreground hover:bg-primary/10 hover:text-primary transition cursor-pointer font-medium"
                          >
                            {o.name}
                          </button>
                        ))
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Community Dropdown Collapsed */}
              {activeOrg && (
                <div className="relative w-full flex justify-center animate-in fade-in slide-in-from-top-1 duration-200">
                  <button 
                    type="button"
                    onClick={() => {
                      setShowCommunityDropdown(!showCommunityDropdown);
                      setShowOrgDropdown(false);
                    }}
                    className="w-10 h-10 rounded-xl bg-input border border-sidebar-border flex items-center justify-center text-sm font-bold text-foreground hover:bg-sidebar-accent/30 transition cursor-pointer shadow-sm shrink-0"
                    title={activeCommunity ? activeCommunity.name : "Select Pilot"}
                  >
                    <Bot className="w-4.5 h-4.5 text-primary" />
                  </button>
                  {showCommunityDropdown && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowCommunityDropdown(false)} />
                      <div className="absolute left-12 top-0 w-48 bg-card border border-sidebar-border rounded-lg shadow-xl z-50 py-1 max-h-48 overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
                        {activeOrg.communities?.length === 0 ? (
                          <div className="px-3 py-2 text-xs text-muted-foreground">No pilots deployed</div>
                        ) : (
                          activeOrg.communities.map((c: any) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setActiveCommunity(c);
                                setShowCommunityDropdown(false);
                              }}
                              className="w-full text-left px-3 py-2 text-xs text-foreground hover:bg-primary/10 hover:text-primary transition cursor-pointer font-medium"
                            >
                              {c.name}
                            </button>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              
              {/* Org Dropdown */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] uppercase font-bold tracking-wider text-sidebar-foreground/40 px-1">Organization</label>
                <div className="flex gap-1.5 relative">
                  <div className="relative flex-grow">
                    <button 
                      type="button"
                      onClick={() => {
                        setShowOrgDropdown(!showOrgDropdown);
                        setShowCommunityDropdown(false);
                      }}
                      className="w-full bg-input border border-sidebar-border rounded-lg py-2 px-3 text-xs text-foreground flex items-center justify-between hover:bg-sidebar-accent/30 transition cursor-pointer text-left font-medium min-h-[34px]"
                    >
                      <span className="truncate">{activeOrg ? activeOrg.name : "No organizations..."}</span>
                      <ChevronDown className="w-3.5 h-3.5 text-sidebar-foreground/50 shrink-0 ml-1" />
                    </button>
                    
                    {showOrgDropdown && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setShowOrgDropdown(false)} />
                        <div className="absolute left-0 right-0 mt-1 bg-card border border-sidebar-border rounded-lg shadow-xl z-50 py-1 max-h-48 overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
                          {orgs.length === 0 ? (
                            <div className="px-3 py-2 text-xs text-muted-foreground">No organizations...</div>
                          ) : (
                            orgs.map(o => (
                              <button
                                key={o.id}
                                type="button"
                                onClick={() => {
                                  setActiveOrg(o);
                                  if (o.communities?.length > 0) {
                                    setActiveCommunity(o.communities[0]);
                                  } else {
                                    setActiveCommunity(null);
                                  }
                                  setShowOrgDropdown(false);
                                }}
                                className="w-full text-left px-3 py-2 text-xs text-foreground hover:bg-primary/10 hover:text-primary transition cursor-pointer font-medium"
                              >
                                {o.name}
                              </button>
                            ))
                          )}
                        </div>
                      </>
                    )}
                  </div>
                  
                  <button 
                    onClick={() => setShowNewOrgModal(true)}
                    className="p-2 border border-sidebar-border bg-input rounded-lg hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Community Dropdown */}
              {activeOrg && (
                <div className="flex flex-col gap-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
                  <label className="text-[10px] uppercase font-bold tracking-wider text-sidebar-foreground/40 px-1">Community Pilot</label>
                  <div className="flex gap-1.5 relative">
                    <div className="relative flex-grow">
                      <button 
                        type="button"
                        onClick={() => {
                          setShowCommunityDropdown(!showCommunityDropdown);
                          setShowOrgDropdown(false);
                        }}
                        className="w-full bg-input border border-sidebar-border rounded-lg py-2 px-3 text-xs text-foreground flex items-center justify-between hover:bg-sidebar-accent/30 transition cursor-pointer text-left font-medium min-h-[34px]"
                      >
                        <span className="truncate">{activeCommunity ? activeCommunity.name : "No pilots deployed"}</span>
                        <ChevronDown className="w-3.5 h-3.5 text-sidebar-foreground/50 shrink-0 ml-1" />
                      </button>
                      
                      {showCommunityDropdown && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setShowCommunityDropdown(false)} />
                          <div className="absolute left-0 right-0 mt-1 bg-card border border-sidebar-border rounded-lg shadow-xl z-50 py-1 max-h-48 overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
                            {activeOrg.communities?.length === 0 ? (
                              <div className="px-3 py-2 text-xs text-muted-foreground">No pilots deployed</div>
                            ) : (
                              activeOrg.communities.map((c: any) => (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => {
                                    setActiveCommunity(c);
                                    setShowCommunityDropdown(false);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs text-foreground hover:bg-primary/10 hover:text-primary transition cursor-pointer font-medium"
                                >
                                  {c.name}
                                </button>
                              ))
                            )}
                          </div>
                        </>
                      )}
                    </div>
                    
                    <button 
                      onClick={() => setShowNewCommunityModal(true)}
                      className="p-2 border border-sidebar-border bg-input rounded-lg hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

            </div>
          )}

          {/* Navigation Links */}
          <nav className="flex flex-col gap-1.5 mt-2">
            
            {/* Overview */}
            <button
              onClick={() => setActiveTab('overview')}
              className={`flex items-center transition-all duration-200 cursor-pointer rounded-lg font-medium relative ${
                isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2 text-sm pl-4.5'
              } ${
                activeTab === 'overview' 
                  ? 'bg-[#4c1d95]/30 border border-[#7c3aed]/20 text-white font-bold shadow-xs' 
                  : 'text-slate-400 hover:bg-[#312e81]/20 hover:text-white'
              }`}
              title="Overview"
            >
              {activeTab === 'overview' && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-[#c084fc] rounded-r-md animate-in fade-in duration-200" />
              )}
              <BarChart3 className={`w-4.5 h-4.5 shrink-0 transition-colors duration-200 ${
                activeTab === 'overview' ? 'text-[#c084fc]' : 'text-slate-500'
              }`} />
              {!isSidebarCollapsed && <span>Overview</span>}
            </button>
            
            {/* AI Agent Settings */}
            <button
              onClick={() => setActiveTab('agent')}
              className={`flex items-center transition-all duration-200 cursor-pointer rounded-lg font-medium relative ${
                isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2 text-sm pl-4.5'
              } ${
                activeTab === 'agent' 
                  ? 'bg-[#4c1d95]/30 border border-[#7c3aed]/20 text-white font-bold shadow-xs' 
                  : 'text-slate-400 hover:bg-[#312e81]/20 hover:text-white'
              }`}
              title="AI Agent Settings"
            >
              {activeTab === 'agent' && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-[#c084fc] rounded-r-md animate-in fade-in duration-200" />
              )}
              <Settings className={`w-4.5 h-4.5 shrink-0 transition-colors duration-200 ${
                activeTab === 'agent' ? 'text-[#c084fc]' : 'text-slate-500'
              }`} />
              {!isSidebarCollapsed && <span>AI Agent Settings</span>}
            </button>

            {/* Knowledge System */}
            <button
              onClick={() => setActiveTab('knowledge')}
              className={`flex items-center transition-all duration-200 cursor-pointer rounded-lg font-medium relative ${
                isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2 text-sm pl-4.5'
              } ${
                activeTab === 'knowledge' 
                  ? 'bg-[#4c1d95]/30 border border-[#7c3aed]/20 text-white font-bold shadow-xs' 
                  : 'text-slate-400 hover:bg-[#312e81]/20 hover:text-white'
              }`}
              title="Knowledge System"
            >
              {activeTab === 'knowledge' && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-[#c084fc] rounded-r-md animate-in fade-in duration-200" />
              )}
              <Database className={`w-4.5 h-4.5 shrink-0 transition-colors duration-200 ${
                activeTab === 'knowledge' ? 'text-[#c084fc]' : 'text-slate-500'
              }`} />
              {!isSidebarCollapsed && <span>Knowledge System</span>}
            </button>

            {/* Conversation Logs */}
            <button
              onClick={() => setActiveTab('logs')}
              className={`flex items-center transition-all duration-200 cursor-pointer rounded-lg font-medium relative ${
                isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2 text-sm pl-4.5'
              } ${
                activeTab === 'logs' 
                  ? 'bg-[#4c1d95]/30 border border-[#7c3aed]/20 text-white font-bold shadow-xs' 
                  : 'text-slate-400 hover:bg-[#312e81]/20 hover:text-white'
              }`}
              title="Conversation Logs"
            >
              {activeTab === 'logs' && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-[#c084fc] rounded-r-md animate-in fade-in duration-200" />
              )}
              <MessageSquare className={`w-4.5 h-4.5 shrink-0 transition-colors duration-200 ${
                activeTab === 'logs' ? 'text-[#c084fc]' : 'text-slate-500'
              }`} />
              {!isSidebarCollapsed && <span>Conversation Logs</span>}
            </button>

            {/* AI Playground */}
            <button
              onClick={() => setActiveTab('playground')}
              className={`flex items-center transition-all duration-200 cursor-pointer rounded-lg font-medium relative ${
                isSidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2 text-sm pl-4.5'
              } ${
                activeTab === 'playground' 
                  ? 'bg-[#4c1d95]/30 border border-[#7c3aed]/20 text-white font-bold shadow-xs' 
                  : 'text-slate-400 hover:bg-[#312e81]/20 hover:text-white'
              }`}
              title="AI Playground"
            >
              {activeTab === 'playground' && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-[#c084fc] rounded-r-md animate-in fade-in duration-200" />
              )}
              <Play className={`w-4.5 h-4.5 shrink-0 transition-colors duration-200 ${
                activeTab === 'playground' ? 'text-[#c084fc]' : 'text-slate-500'
              }`} />
              {!isSidebarCollapsed && <span>AI Playground</span>}
            </button>
          </nav>
        </div>

        {/* Footer User Info & Sidebar Collapse Toggle */}
        <div className={`border-t border-sidebar-border pt-4 flex ${
          isSidebarCollapsed ? 'flex-col items-center gap-4' : 'flex-row items-center justify-between px-1'
        }`}>
          <div className={`flex items-center ${isSidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
            <UserButton />
            {!isSidebarCollapsed && (
              <div className="flex flex-col animate-in fade-in duration-300">
                <span className="text-xs font-semibold text-sidebar-foreground">{user?.fullName || 'User'}</span>
                <span className="text-[10px] text-sidebar-foreground/40">Workspace Member</span>
              </div>
            )}
          </div>
          
          <button
            type="button"
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            className="p-1.5 rounded-lg hover:bg-sidebar-accent/50 text-sidebar-foreground/40 hover:text-sidebar-foreground cursor-pointer transition shrink-0"
            title={isSidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {isSidebarCollapsed ? (
              <ChevronRight className="w-4.5 h-4.5 text-primary" />
            ) : (
              <ChevronLeft className="w-4.5 h-4.5 text-primary" />
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-grow flex flex-col overflow-hidden bg-background">
        
        {/* Top Header */}
        <header className="h-16 border-b border-border px-6 flex items-center justify-between bg-background/80 backdrop-blur-md">
          <h2 className="text-lg font-bold capitalize text-foreground">{activeTab} Manager</h2>
          <div className="flex items-center gap-4">
            {activeCommunity && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-accent/15 text-accent-foreground border border-accent/20">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                Active on Guild: {activeCommunity.platformId}
              </span>
            )}
          </div>
        </header>

        {/* Dynamic Tab Body */}
        <div className="flex-grow overflow-y-auto p-6">
          
          {/* Empty State Welcome Onboarding if no Orgs exist */}
          {orgs.length === 0 ? (
            <div className="max-w-2xl mx-auto my-12 p-8 rounded-2xl border border-border/50 bg-card/60 shadow-lg text-center flex flex-col items-center gap-6">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                <Sparkles className="w-8 h-8" />
              </div>
              <div className="flex flex-col gap-2">
                <h3 className="text-xl font-bold text-foreground">Welcome to CommunityPilot</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  To get started with your AI community managers, you first need to create an Organization. 
                  Organizations allow you to group multiple community bots and manage shared knowledge bases.
                </p>
              </div>
              <button
                onClick={() => setShowNewOrgModal(true)}
                className="px-6 py-3 rounded-lg bg-gradient-to-r from-primary to-accent text-sm font-semibold text-primary-foreground hover:opacity-90 transition shadow-lg shadow-primary/20 flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create First Organization
              </button>
            </div>
          ) : (
            <>
              {/* Tab 1: Overview (Analytics) */}
              {activeTab === 'overview' && (
                <div className="flex flex-col gap-6">
                  
                  {/* Stat Cards with Sparkline Wave Previews */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                    
                    {/* Stat 1 */}
                    <div className="p-6 rounded-2xl border border-border/40 bg-card/60 shadow-xs flex flex-col justify-between h-44">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Total Answers</span>
                          <Bot className="w-4 h-4 text-primary" />
                        </div>
                        <h4 className="text-3xl font-extrabold text-foreground">{analytics.totalAnswers}</h4>
                        <p className="text-[10px] text-emerald-400 mt-0.5">↑ Generated by agent graph</p>
                      </div>
                      <div className="h-10 w-full mt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={sparklineData1}>
                            <defs>
                              <linearGradient id="sparkGrad1" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.15}/>
                                <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <Area type="monotone" dataKey="v" stroke="var(--color-primary)" strokeWidth={1.5} fillOpacity={1} fill="url(#sparkGrad1)" dot={false} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                    
                    {/* Stat 2 */}
                    <div className="p-6 rounded-2xl border border-border/40 bg-card/60 shadow-xs flex flex-col justify-between h-44">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Active Users</span>
                          <Users className="w-4 h-4 text-accent" />
                        </div>
                        <h4 className="text-3xl font-extrabold text-foreground">{analytics.activeUsers}</h4>
                        <p className="text-[10px] text-muted-foreground mt-0.5">Unique Discord members</p>
                      </div>
                      <div className="h-10 w-full mt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={sparklineData2}>
                            <defs>
                              <linearGradient id="sparkGrad2" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="var(--color-accent)" stopOpacity={0.15}/>
                                <stop offset="95%" stopColor="var(--color-accent)" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <Area type="monotone" dataKey="v" stroke="var(--color-accent)" strokeWidth={1.5} fillOpacity={1} fill="url(#sparkGrad2)" dot={false} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Stat 3 */}
                    <div className="p-6 rounded-2xl border border-border/40 bg-card/60 shadow-xs flex flex-col justify-between h-44">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Monthly Volume</span>
                          <MessageSquare className="w-4 h-4 text-primary" />
                        </div>
                        <h4 className="text-3xl font-extrabold text-foreground">{analytics.monthlyMessages}</h4>
                        <p className="text-[10px] text-muted-foreground mt-0.5">Aggregated chat logs</p>
                      </div>
                      <div className="h-10 w-full mt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={sparklineData3}>
                            <defs>
                              <linearGradient id="sparkGrad3" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.15}/>
                                <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <Area type="monotone" dataKey="v" stroke="var(--color-primary)" strokeWidth={1.5} fillOpacity={1} fill="url(#sparkGrad3)" dot={false} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Stat 4 */}
                    <div className="p-6 rounded-2xl border border-border/40 bg-card/60 shadow-xs flex flex-col justify-between h-44">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Token Metering</span>
                          <Sparkles className="w-4 h-4 text-accent" />
                        </div>
                        <h4 className="text-3xl font-extrabold text-foreground">{analytics.totalTokens.toLocaleString()}</h4>
                        <p className="text-[10px] text-muted-foreground mt-0.5">Usage from LLM execution</p>
                      </div>
                      <div className="h-10 w-full mt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={sparklineData4}>
                            <defs>
                              <linearGradient id="sparkGrad4" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="var(--color-accent)" stopOpacity={0.15}/>
                                <stop offset="95%" stopColor="var(--color-accent)" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <Area type="monotone" dataKey="v" stroke="var(--color-accent)" strokeWidth={1.5} fillOpacity={1} fill="url(#sparkGrad4)" dot={false} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                  </div>

                  {/* Chart */}
                  <div className="p-6 rounded-2xl border border-border/40 bg-card/50 shadow-md">
                    <h3 className="text-sm font-bold text-muted-foreground mb-6">Message Traffic Analytics (Last 30 Days)</h3>
                    <div className="h-64">
                      {analytics.chartData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={analytics.chartData}>
                            <defs>
                              <linearGradient id="colorMsgs" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.2}/>
                                <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <XAxis dataKey="date" stroke="#475569" fontSize={10} />
                            <YAxis stroke="#475569" fontSize={10} />
                            <Tooltip contentStyle={{ backgroundColor: 'var(--color-popover)', borderColor: 'var(--color-border)' }} />
                            <Area type="monotone" dataKey="messages" stroke="var(--color-primary)" fillOpacity={1} fill="url(#colorMsgs)" />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                          No traffic data indexed for this community yet.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Agent Config */}
              {activeTab === 'agent' && (
                <div className="max-w-3xl rounded-2xl border border-border/40 bg-card/50 shadow-md p-6">
                  <h3 className="text-sm font-bold text-foreground mb-6 font-semibold">Tune System Prompt & Behaviors</h3>
                  
                  <form onSubmit={handleUpdateAgent} className="flex flex-col gap-6">
                    
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-muted-foreground">Agent Persona Name</label>
                      <input 
                        type="text"
                        className="bg-input border border-border/60 rounded-lg py-2.5 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
                        value={agentSettings.name}
                        onChange={(e) => setAgentSettings({...agentSettings, name: e.target.value})}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-muted-foreground">System Instruction Prompt</label>
                      <textarea 
                        rows={6}
                        className="bg-input border border-border/60 rounded-lg py-2.5 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-primary text-foreground font-mono"
                        value={agentSettings.systemPrompt}
                        onChange={(e) => setAgentSettings({...agentSettings, systemPrompt: e.target.value})}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-6">
                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-semibold text-muted-foreground">Temperature (Creativity: {agentSettings.temperature})</label>
                        <input 
                          type="range"
                          min="0"
                          max="1"
                          step="0.1"
                          className="accent-primary"
                          value={agentSettings.temperature}
                          onChange={(e) => setAgentSettings({...agentSettings, temperature: parseFloat(e.target.value)})}
                        />
                      </div>
                      
                      <div className="flex items-center gap-3">
                        <input 
                          type="checkbox"
                          id="agentActive"
                          className="w-4 h-4 accent-primary bg-input border-border/60 rounded focus:ring-primary"
                          checked={agentSettings.isActive}
                          onChange={(e) => setAgentSettings({...agentSettings, isActive: e.target.checked})}
                        />
                        <label htmlFor="agentActive" className="text-xs font-semibold text-muted-foreground">Enable Agent Responses</label>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loadingAction === 'agent'}
                      className="w-full py-2.5 rounded-lg bg-gradient-to-r from-primary to-accent text-sm font-semibold hover:opacity-90 text-primary-foreground transition shadow-lg flex justify-center items-center gap-2 cursor-pointer"
                    >
                      {loadingAction === 'agent' && <Loader2 className="w-4 h-4 animate-spin" />}
                      Save Configurations
                    </button>
                  </form>
                </div>
              )}

              {/* Tab 3: Knowledge Base */}
              {activeTab === 'knowledge' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  
                  {/* forms column */}
                  <div className="flex flex-col gap-6 lg:col-span-1">
                    
                    {/* PDF Upload */}
                    <div className="p-6 rounded-2xl border border-border/40 bg-card/50 shadow-md">
                      <h3 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-primary" />
                        Upload PDF Documentation
                      </h3>
                      <form onSubmit={handleUploadPdf} className="flex flex-col gap-4">
                        <input 
                          type="file" 
                          accept=".pdf"
                          onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                          className="text-xs text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-secondary file:text-secondary-foreground file:hover:opacity-90 transition cursor-pointer"
                        />
                        <button
                          type="submit"
                          disabled={!pdfFile || loadingAction === 'upload'}
                          className="w-full py-2 bg-primary text-primary-foreground hover:opacity-90 rounded-lg text-xs font-semibold disabled:opacity-50 transition flex justify-center items-center gap-1.5 cursor-pointer"
                        >
                          {loadingAction === 'upload' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Index PDF
                        </button>
                      </form>
                    </div>

                    {/* Crawler */}
                    <div className="p-6 rounded-2xl border border-border/40 bg-card/50 shadow-md">
                      <h3 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
                        <Globe className="w-4 h-4 text-accent" />
                        Crawl Website Link
                      </h3>
                      <form onSubmit={handleCrawlUrl} className="flex flex-col gap-4">
                        <input 
                          type="text" 
                          placeholder="Title (e.g. API Docs)"
                          className="bg-input border border-border/60 rounded-lg py-2 px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
                          value={crawlTitle}
                          onChange={(e) => setCrawlTitle(e.target.value)}
                        />
                        <input 
                          type="url" 
                          placeholder="https://example.com/docs"
                          className="bg-input border border-border/60 rounded-lg py-2 px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
                          value={crawlUrl}
                          onChange={(e) => setCrawlUrl(e.target.value)}
                        />
                        <button
                          type="submit"
                          disabled={!crawlUrl || loadingAction === 'crawl'}
                          className="w-full py-2 bg-accent text-accent-foreground hover:opacity-90 rounded-lg text-xs font-semibold disabled:opacity-50 transition flex justify-center items-center gap-1.5 cursor-pointer"
                        >
                          {loadingAction === 'crawl' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Crawl URL
                        </button>
                      </form>
                    </div>

                  </div>

                  {/* Indexed Files Table */}
                  <div className="lg:col-span-2 p-6 rounded-2xl border border-border/40 bg-card/50 shadow-md flex flex-col">
                    <h3 className="text-sm font-bold text-foreground mb-6">Indexed Knowledge Sources</h3>
                    
                    <div className="flex-grow overflow-x-auto">
                      <table className="w-full text-xs text-left text-muted-foreground">
                        <thead className="text-[10px] text-muted-foreground uppercase border-b border-border/60">
                          <tr>
                            <th className="py-3 px-4">Title</th>
                            <th className="py-3 px-4">Type</th>
                            <th className="py-3 px-4">Indexed Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {documents.map((doc) => (
                            <tr key={doc.id} className="border-b border-border/40 hover:bg-muted/10">
                              <td className="py-3.5 px-4 font-semibold text-foreground flex items-center gap-2">
                                {doc.sourceType === 'UPLOAD' ? <FileText className="w-3.5 h-3.5 text-primary" /> : <Globe className="w-3.5 h-3.5 text-accent" />}
                                {doc.title}
                              </td>
                              <td className="py-3.5 px-4">{doc.sourceType}</td>
                              <td className="py-3.5 px-4">{new Date(doc.createdAt).toLocaleDateString()}</td>
                            </tr>
                          ))}
                          {documents.length === 0 && (
                            <tr>
                              <td colSpan={3} className="py-10 text-center text-muted-foreground">
                                No documents ingested. Use the side forms to populate the agent's RAG knowledge.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                </div>
              )}

              {/* Tab 4: Conversation Logs */}
              {activeTab === 'logs' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 border border-border/40 rounded-2xl overflow-hidden bg-card/40 shadow-md h-[550px]">
                  
                  {/* Left pane: Convs list */}
                  <div className="lg:col-span-1 border-r border-border/40 overflow-y-auto flex flex-col">
                    <div className="p-4 border-b border-border/40 flex justify-between items-center bg-background/20">
                      <span className="text-xs font-bold text-muted-foreground">Conversations</span>
                      <button onClick={fetchConversations} className="p-1 hover:bg-muted rounded transition text-muted-foreground cursor-pointer">
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    
                    <div className="flex flex-col divide-y divide-border/40">
                      {conversations.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => setSelectedConversation(c)}
                          className={`p-4 text-left hover:bg-muted/30 transition flex flex-col gap-1.5 cursor-pointer ${
                            selectedConversation?.id === c.id ? 'bg-muted/40 border-l-2 border-primary' : ''
                          }`}
                        >
                          <span className="text-xs font-bold text-foreground truncate">{c.title || `Thread ${c.externalId || c.id}`}</span>
                          <div className="flex justify-between items-center text-[10px] text-muted-foreground">
                            <span>Guild Channel: {c.externalId}</span>
                            <span>{new Date(c.updatedAt).toLocaleDateString()}</span>
                          </div>
                        </button>
                      ))}
                      {conversations.length === 0 && (
                        <div className="py-10 text-center text-xs text-muted-foreground">
                          No synced conversations.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right pane: Messages display */}
                  <div className="lg:col-span-2 flex flex-col justify-between overflow-hidden bg-background/10 h-full">
                    {selectedConversation ? (
                      <>
                        {/* Log Header */}
                        <div className="p-4 border-b border-border/40 bg-background/20 flex justify-between items-center">
                          <span className="text-xs font-bold text-foreground">
                            {selectedConversation.title || `Thread - ${selectedConversation.externalId}`}
                          </span>
                        </div>
                        
                        {/* Messages Body */}
                        <div className="flex-grow p-4 overflow-y-auto flex flex-col gap-4">
                          {selectedConversation.messages?.map((msg) => (
                            <div key={msg.id} className={`flex flex-col max-w-[80%] ${msg.isBot ? '' : 'self-end items-end'}`}>
                              <span className="text-[10px] text-muted-foreground mb-1 px-1 font-semibold">{msg.senderName}</span>
                              <div className={`p-3 rounded-xl text-xs leading-relaxed ${
                                msg.isBot 
                                  ? 'bg-card text-foreground border border-border/40 shadow-xs' 
                                  : 'bg-primary text-primary-foreground shadow-md'
                              }`}>
                                {msg.content}
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                        Select a conversation thread to inspect message sync logs.
                      </div>
                    )}
                  </div>

                </div>
              )}

              {/* Tab 5: Live Playground */}
              {activeTab === 'playground' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-[550px]">
                  
                  {/* Chat Interface */}
                  <div className="lg:col-span-2 border border-border/40 rounded-2xl overflow-hidden bg-card/30 backdrop-blur-sm flex flex-col justify-between h-full shadow-md">
                    
                    {/* Chat window messages */}
                    <div className="flex-grow p-4 overflow-y-auto flex flex-col gap-4">
                      <div className="text-xs text-muted-foreground text-center py-2 border-b border-border/30">
                        💬 Real-time WebSocket connection to CommunityPilot Agent
                      </div>
                      
                      {wsMessages.map((msg, idx) => {
                        const isBot = msg.isBot;
                        return (
                          <div
                            key={idx}
                            className={`flex gap-3 items-start max-w-[85%] ${
                              isBot ? 'self-start' : 'self-end flex-row-reverse'
                            }`}
                          >
                            {/* Avatar */}
                            {isBot ? (
                              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#7c3aed] to-[#c084fc] flex items-center justify-center text-white shrink-0 shadow-sm shadow-[#7c3aed]/20">
                                <Bot className="w-4 h-4 text-white" />
                              </div>
                            ) : (
                              user?.imageUrl ? (
                                <img
                                  src={user.imageUrl}
                                  alt="User Avatar"
                                  className="w-8 h-8 rounded-full object-cover shrink-0 shadow-sm"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-slate-600 to-slate-700 flex items-center justify-center text-white shrink-0 shadow-sm font-bold text-xs uppercase">
                                  {msg.sender.charAt(0)}
                                </div>
                              )
                            )}

                            {/* Message content block */}
                            <div className={`flex flex-col ${isBot ? 'items-start' : 'items-end'}`}>
                              <span className="text-[10px] text-muted-foreground/80 mb-1 px-1 font-semibold">
                                {msg.sender}
                              </span>
                              
                              <div className={`p-3.5 rounded-2xl text-xs leading-relaxed shadow-xs transition-all duration-200 ${
                                isBot
                                  ? 'bg-card text-foreground border border-border/40 rounded-tl-none'
                                  : 'bg-primary text-primary-foreground rounded-tr-none'
                              }`}>
                                {msg.content}
                              </div>

                              {/* Time and Metadata */}
                              <div className={`flex flex-wrap items-center gap-1.5 text-[9px] text-muted-foreground/60 px-1 mt-1 font-medium`}>
                                <span>{msg.time}</span>
                                {isBot && msg.intent && (
                                  <>
                                    <span>•</span>
                                    <span className="bg-[#312e81]/30 border border-[#7c3aed]/20 px-1.5 py-0.5 rounded text-[#c084fc] text-[8px] font-bold uppercase tracking-wider">
                                      {msg.intent}
                                    </span>
                                    <span>•</span>
                                    <span className={`px-1.5 py-0.5 rounded border text-[8px] font-bold ${
                                      msg.confidence > 0.7
                                        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                                        : 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                                    }`}>
                                      {(msg.confidence * 100).toFixed(0)}%
                                    </span>
                                    {msg.escalated && (
                                      <>
                                        <span>•</span>
                                        <span className="bg-destructive/10 border border-destructive/20 px-1.5 py-0.5 rounded text-destructive text-[8px] font-bold uppercase tracking-wider">
                                          Escalated
                                        </span>
                                      </>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {isThinking && (
                        <div className="flex gap-3 items-start max-w-[85%] self-start">
                          {/* Avatar */}
                          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#7c3aed] to-[#c084fc] flex items-center justify-center text-white shrink-0 shadow-sm shadow-[#7c3aed]/20">
                            <Bot className="w-4 h-4 text-white" />
                          </div>

                          <div className="flex flex-col items-start">
                            <span className="text-[10px] text-muted-foreground/80 mb-1 px-1 font-semibold">
                              Agent
                            </span>
                            
                            <div className="bg-card text-foreground border border-border/40 rounded-2xl rounded-tl-none px-4 py-3 text-xs shadow-xs flex items-center justify-center min-w-[70px]">
                              <div className="flex gap-1 items-center justify-center h-3">
                                <span className="w-1.5 h-1.5 bg-[#c084fc] rounded-full animate-bounce [animation-delay:-0.3s]" />
                                <span className="w-1.5 h-1.5 bg-[#c084fc] rounded-full animate-bounce [animation-delay:-0.15s]" />
                                <span className="w-1.5 h-1.5 bg-[#c084fc] rounded-full animate-bounce" />
                              </div>
                            </div>
                            <span className="text-[9px] text-muted-foreground/40 mt-1 px-1 font-medium">
                              Thinking...
                            </span>
                          </div>
                        </div>
                      )}

                      <div ref={messagesEndRef} />
                    </div>

                    {/* Input form */}
                    <form onSubmit={sendPlaygroundMessage} className="p-4 border-t border-border/40 bg-background/40 flex gap-2">
                      <input
                        type="text"
                        placeholder="Ask the agent a question (e.g. How do I sync Discord?)..."
                        className="flex-grow bg-input border border-border/60 rounded-lg py-2.5 px-4 text-xs focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
                        value={wsInput}
                        onChange={(e) => setWsInput(e.target.value)}
                      />
                      <button
                        type="submit"
                        className="p-2.5 bg-primary hover:opacity-90 text-primary-foreground rounded-lg transition cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>

                  </div>

                  {/* Side panel: Node architecture status */}
                  <div className="lg:col-span-1 border border-border/40 rounded-2xl p-6 bg-card/60 shadow-md flex flex-col gap-6">
                    <h3 className="text-sm font-bold text-foreground font-semibold">LangGraph Live Flow</h3>
                    
                    <div className="flex flex-col gap-4 text-xs">
                      <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/30">
                        <div className="p-1.5 rounded bg-primary/10 text-primary font-bold">1</div>
                        <div className="flex flex-col">
                          <span className="font-semibold text-foreground">Intent Classifier Node</span>
                          <span className="text-[10px] text-muted-foreground mt-0.5">LLM routes query dynamically based on structured output schemas.</span>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/30">
                        <div className="p-1.5 rounded bg-primary/10 text-primary font-bold">2</div>
                        <div className="flex flex-col">
                          <span className="font-semibold text-foreground">RAG Context Sufficiency</span>
                          <span className="text-[10px] text-muted-foreground mt-0.5">Calculates similarity scores and evaluates confidence values prior to generating replies.</span>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/30">
                        <div className="p-1.5 rounded bg-primary/10 text-primary font-bold">3</div>
                        <div className="flex flex-col">
                          <span className="font-semibold text-foreground">Guardrails & Human Hand-off</span>
                          <span className="text-[10px] text-muted-foreground mt-0.5">Flags threads and routes ticket alerts for low confidence evaluations.</span>
                        </div>
                      </div>
                    </div>
                  </div>

                </div>
              )}
            </>
          )}

        </div>
      </main>

      {/* New Org Modal */}
      {showNewOrgModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="w-full max-w-md p-6 rounded-2xl border border-border/40 bg-card shadow-2xl flex flex-col gap-4">
            <h3 className="text-sm font-bold text-foreground">Create New Organization</h3>
            <form onSubmit={handleCreateOrg} className="flex flex-col gap-4">
              <input
                type="text"
                placeholder="Org Name (e.g. Acme Corp)"
                className="bg-input border border-border/60 rounded-lg py-2 px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
              />
              <div className="flex justify-end gap-2 text-xs">
                <button 
                  type="button" 
                  onClick={() => setShowNewOrgModal(false)}
                  className="py-2 px-4 rounded bg-secondary text-secondary-foreground hover:opacity-90 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="py-2 px-4 rounded bg-primary text-primary-foreground hover:opacity-90 transition cursor-pointer"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Community Modal */}
      {showNewCommunityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="w-full max-w-md p-6 rounded-2xl border border-border/40 bg-card shadow-2xl flex flex-col gap-4">
            <h3 className="text-sm font-bold text-foreground">Create Community Pilot</h3>
            <form onSubmit={handleCreateCommunity} className="flex flex-col gap-4">
              <input
                type="text"
                placeholder="Pilot Name (e.g. Dev Group Bot)"
                className="bg-input border border-border/60 rounded-lg py-2.5 px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
                value={newCommunityName}
                onChange={(e) => setNewCommunityName(e.target.value)}
              />
              <input
                type="text"
                placeholder="Discord Server Guild ID"
                className="bg-input border border-border/60 rounded-lg py-2.5 px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
                value={newCommunityGuildId}
                onChange={(e) => setNewCommunityGuildId(e.target.value)}
              />
              <div className="flex justify-end gap-2 text-xs">
                <button 
                  type="button" 
                  onClick={() => setShowNewCommunityModal(false)}
                  className="py-2 px-4 rounded bg-secondary text-secondary-foreground hover:opacity-90 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="py-2 px-4 rounded bg-primary text-primary-foreground hover:opacity-90 transition cursor-pointer"
                >
                  Deploy Pilot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
