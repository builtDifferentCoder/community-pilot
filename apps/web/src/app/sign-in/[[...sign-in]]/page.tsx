import { SignIn } from "@clerk/nextjs";
import Link from "next/link";

export default function SignInPage() {
  return (
    <div className="relative min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 overflow-hidden">
      {/* Background Gradients */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary/10 rounded-full blur-3xl -z-10" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-accent/10 rounded-full blur-3xl -z-10" />

      <div className="w-full max-w-md flex flex-col items-center gap-6 z-10">
        <Link href="/" className="flex items-center gap-2.5 hover:opacity-90 transition">
          <img src="/logo.png" alt="CommunityPilot Logo" className="w-10 h-10 rounded-xl object-cover shadow-lg shadow-primary/25" />
          <span className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
            CommunityPilot
          </span>
        </Link>
        <div className="w-full flex justify-center bg-card/40 backdrop-blur-md p-6 rounded-2xl border border-border/40 shadow-xl">
          <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" />
        </div>
      </div>
    </div>
  );
}
