import Link from 'next/link';

export default function Home() {
  return (
    <div className="relative min-h-screen bg-background text-foreground flex flex-col justify-between overflow-hidden">
      {/* Background Gradients */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary/10 rounded-full blur-3xl -z-10" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-accent/10 rounded-full blur-3xl -z-10" />

      {/* Navigation Header */}
      <header className="border-b border-border bg-background/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="CommunityPilot Logo" className="w-8 h-8 rounded-lg object-cover shadow-sm shadow-primary/25" />
            <span className="text-xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              CommunityPilot
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/sign-in"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition"
            >
              Sign In
            </Link>
            <Link
              href="/dashboard"
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-primary to-accent text-sm font-semibold hover:opacity-90 transition shadow-lg shadow-primary/20"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-grow flex items-center py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-primary/30 bg-primary/5 text-xs font-semibold text-primary mb-6 backdrop-blur">
            ✨ Introducing Multi-Agent Community Orchestration
          </div>
          
          <h1 className="text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight mb-8">
            Deploy AI Pilots For Your{' '}
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              Online Communities
            </span>
          </h1>
          
          <p className="max-w-2xl mx-auto text-lg sm:text-xl text-muted-foreground mb-10 leading-relaxed">
            Auto-answer members, moderate chats, welcome new users, and synthesize channel summaries
            using LangGraph multi-agent teams. Syncs directly with your Discord server.
          </p>

          <div className="flex justify-center gap-4">
            <Link
              href="/dashboard"
              className="px-6 py-3 rounded-lg bg-gradient-to-r from-primary to-accent text-base font-semibold hover:opacity-90 transition shadow-lg shadow-primary/25 flex items-center gap-2"
            >
              Configure Your Bot
            </Link>
            <a
              href="#features"
              className="px-6 py-3 rounded-lg border border-border bg-card/50 text-base font-semibold text-muted-foreground hover:text-foreground transition backdrop-blur-sm"
            >
              Explore Features
            </a>
          </div>

          {/* Feature Grid preview */}
          <div id="features" className="mt-32 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="p-6 rounded-xl border border-border bg-card/40 backdrop-blur-md hover:border-primary/30 transition text-left group">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary mb-4 group-hover:scale-105 transition">
                📚
              </div>
              <h3 className="text-lg font-bold mb-2">AI Knowledge Base (RAG)</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Upload manuals, policy PDFs, or paste web documentation. Our Qdrant semantic pipeline digests them for context-aware support.
              </p>
            </div>
            
            <div className="p-6 rounded-xl border border-border bg-card/40 backdrop-blur-md hover:border-primary/30 transition text-left group">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary mb-4 group-hover:scale-105 transition">
                🧠
              </div>
              <h3 className="text-lg font-bold mb-2">LangGraph Multi-Agent Flow</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Intent router classifies messages to Support, Moderation, or Onboarding agents. Automatic confidence checks escalate low-confidence queries.
              </p>
            </div>
            
            <div className="p-6 rounded-xl border border-border bg-card/40 backdrop-blur-md hover:border-primary/30 transition text-left group">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary mb-4 group-hover:scale-105 transition">
                👾
              </div>
              <h3 className="text-lg font-bold mb-2">Discord Bot Integration</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Connect your bot via simple commands. Synchronizes conversations, auto-tags threads, and handles member queries seamlessly.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground bg-background">
        &copy; {new Date().getFullYear()} CommunityPilot. All rights reserved.
      </footer>
    </div>
  );
}
