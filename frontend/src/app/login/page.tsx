import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";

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
        <p className="mx-auto w-full max-w-md rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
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
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-6 py-12">
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-md rounded border border-zinc-300 p-6 text-sm text-zinc-500">
            Loading login...
          </div>
        }
      >
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
