import { AuthActionLinks } from "@/components/AuthActionLinks";
import { BackendStatus } from "@/components/BackendStatus";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <header className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wider text-[#C2592B]">
          ChefMate.AI
        </p>
        <h1 className="text-2xl font-semibold text-[#1F1D1A]">Chefora</h1>
        <p className="text-sm text-[#5C554C]">
          AI-powered cooking and nutrition assistant. Sign in to set your
          dietary preferences and prepare your kitchen profile.
        </p>
      </header>

      <AuthActionLinks />

      <BackendStatus />
    </main>
  );
}
