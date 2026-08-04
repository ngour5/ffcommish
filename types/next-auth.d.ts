import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      sleeperUsername: string | null;
      sleeperUserId: string | null;
    } & DefaultSession["user"];
  }

  interface User {
    sleeperUsername?: string | null;
    sleeperUserId?: string | null;
  }
}
