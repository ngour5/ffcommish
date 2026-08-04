import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "./db";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [Google],
  session: { strategy: "database" },
  callbacks: {
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
        session.user.sleeperUsername = (user as { sleeperUsername?: string | null }).sleeperUsername ?? null;
        session.user.sleeperUserId = (user as { sleeperUserId?: string | null }).sleeperUserId ?? null;
      }
      return session;
    },
  },
});
