import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth-config";
import { prisma } from "@/lib/db";
import { getUser } from "@/lib/sleeper";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let body: { username?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  if (!username) {
    return NextResponse.json({ error: "username is required" }, { status: 400 });
  }

  const sleeperUser = await getUser(username).catch(() => null);
  if (!sleeperUser) {
    return NextResponse.json({ error: "Sleeper user not found" }, { status: 404 });
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data: {
      sleeperUsername: sleeperUser.username,
      sleeperUserId: sleeperUser.user_id,
    },
  });

  return NextResponse.json({
    sleeperUsername: sleeperUser.username,
    sleeperUserId: sleeperUser.user_id,
  });
}
