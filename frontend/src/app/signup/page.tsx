import { AuthForm } from "@/components/AuthForm";
import { CheforaBrandMark } from "@/components/CheforaBrand";

export default function SignupPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <CheforaBrandMark href="/" />
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 pb-16 sm:px-6">
        <AuthForm mode="signup" />
      </main>
    </div>
  );
}
