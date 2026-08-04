import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth-config";
import { SleeperUsernameForm } from "@/components/SleeperUsernameForm";

export default async function AccountPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/");
  }

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-xl">
        <h1 className="text-2xl font-bold mb-2">Account</h1>
        <p className="text-sm text-gray-400 mb-8">
          Signed in as <span className="text-gray-200">{session.user.email}</span>
        </p>

        <section className="rounded-lg border border-gray-800 bg-gray-900/40 p-6">
          <h2 className="text-lg font-semibold mb-1">Link your Sleeper account</h2>
          <p className="text-sm text-gray-400 mb-4">
            We&apos;ll use this to show your leagues on the home page.
          </p>
          <SleeperUsernameForm currentUsername={session.user.sleeperUsername} />
        </section>

        <div className="mt-8">
          <Link href="/" className="text-sm text-gray-400 hover:text-white">
            ← Back to leagues
          </Link>
        </div>
      </div>
    </div>
  );
}
