import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import { isCommissioner } from "@/lib/auth";
import CommissionerBadge from "@/components/CommissionerBadge";
import CommissionerLogin from "@/components/CommissionerLogin";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "FF Commish",
  description: "Fantasy Football Commissioner App",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const commish = await isCommissioner();

  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-screen bg-gray-950 text-white flex flex-col">
        <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between">
          <span className="text-lg font-bold text-green-400 tracking-tight">FF Commish</span>
          {commish && <CommissionerBadge />}
        </header>

        <main className="flex-1 flex flex-col">
          {children}
        </main>

        <footer className="border-t border-gray-800 px-6 py-4 flex items-center justify-end">
          {!commish && <CommissionerLogin />}
        </footer>
      </body>
    </html>
  );
}
