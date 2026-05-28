import type { Metadata } from "next";
import { Geist, Lora, Fira_Code } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

const fontSans = Geist({
  subsets: ["latin"],
  variable: "--font-sans",
});

const fontSerif = Lora({
  subsets: ["latin"],
  variable: "--font-serif",
});

const fontMono = Fira_Code({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "CommunityPilot - AI Community Manager",
  description: "Deploy AI Agents to manage, moderate, and automate support for your online communities.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="en" className="h-full dark antialiased">
        <body className={`${fontSans.variable} ${fontSerif.variable} ${fontMono.variable} min-h-full flex flex-col font-sans`}>
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}
