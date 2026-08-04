import Image from "next/image";
import { auth, signIn, signOut } from "@/lib/auth-config";

export async function UserMenu() {
  const session = await auth();

  if (!session?.user) {
    return (
      <form
        action={async () => {
          "use server";
          await signIn("google", { redirectTo: "/" });
        }}
      >
        <button
          type="submit"
          className="text-sm px-3 py-1.5 rounded-md bg-green-500 text-black font-medium hover:bg-green-400 transition-colors"
        >
          Sign in with Google
        </button>
      </form>
    );
  }

  const { name, email, image } = session.user;

  return (
    <div className="flex items-center gap-3">
      {image && (
        <Image
          src={image}
          alt={name ?? email ?? "User"}
          width={28}
          height={28}
          className="rounded-full"
        />
      )}
      <span className="text-sm text-gray-300 hidden sm:inline">{name ?? email}</span>
      <form
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/" });
        }}
      >
        <button
          type="submit"
          className="text-sm text-gray-400 hover:text-white transition-colors"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
