import { auth, signIn, signOut } from "@/lib/auth-config";
import { UserMenuDropdown } from "./UserMenuDropdown";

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
    <UserMenuDropdown
      name={name ?? null}
      email={email ?? null}
      image={image ?? null}
      signOutAction={async () => {
        "use server";
        await signOut({ redirectTo: "/" });
      }}
    />
  );
}
