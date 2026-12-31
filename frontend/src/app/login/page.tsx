import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { CheforaBrandMark } from "@/components/CheforaBrand";

interface LoginPageProps {
  searchParams: Promise<{
    next?: string;
    config?: string;
    error?: string;
  }>;
}

async function LoginContent({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <>
      {params.error === "auth_callback_failed" && (
        <p className="mx-auto w-full max-w-md rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/30 p-3 text-sm font-semibold text-[#70463F]">
          Authentication link could not be verified or has expired. Please try
          again.
        </p>
      )}
      <AuthForm
        mode="login"
        nextPath={params.next}
        configMissing={params.config === "missing"}
      />
    </>
  );
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <CheforaBrandMark href="/" />
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-4 pb-16 sm:px-6">
        <Suspense
          fallback={
            <div className="journal-card mx-auto w-full max-w-md rounded-3xl p-8 text-sm text-[#70463F]/80">
              Loading login...
            </div>
          }
        >
          <LoginContent searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
