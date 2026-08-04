import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import { UserMenu } from "@/components/UserMenu";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "FF Commish",
  description: "Fantasy Football Commissioner App",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-screen bg-gray-950 text-white flex flex-col">
        <header style={{ viewTransitionName: 'site-header' }} className="border-b border-gray-800 px-6 py-4 flex items-center justify-between">
          <span className="text-lg font-bold text-green-400 tracking-tight">FF Commish</span>
          <UserMenu />
        </header>

        <main className="flex-1 flex flex-col">
          {children}
        </main>
      </body>
    </html>
  );
}
