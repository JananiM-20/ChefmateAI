"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChefCapLogo } from "@/components/CheforaBrand";
import { fetchMe } from "@/lib/api/profile";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface AppNavProfileMenuProps {
  initialName?: string | null;
  initialEmail?: string | null;
}

export function AppNavProfileMenu({
  initialName,
  initialEmail,
}: AppNavProfileMenuProps) {
  const router = useRouter();
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [openForPath, setOpenForPath] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [displayName, setDisplayName] = useState<string | null>(
    initialName?.trim() || null
  );
  const [email, setEmail] = useState<string | null>(
    initialEmail?.trim() || null
  );

  const isOpen = openForPath === pathname;

  useEffect(() => {
    if (displayName && email) {
      return;
    }

    let active = true;
    (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!active || !user) return;

        if (!email && user.email) {
          setEmail(user.email);
        }

        const metaName =
          typeof user.user_metadata?.display_name === "string"
            ? user.user_metadata.display_name.trim()
            : typeof user.user_metadata?.full_name === "string"
              ? user.user_metadata.full_name.trim()
              : "";

        if (!displayName && metaName) {
          setDisplayName(metaName);
          return;
        }

        if (!displayName) {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (active && session?.access_token) {
            try {
              const me = await fetchMe(session.access_token);
              if (active && me.profile.display_name?.trim()) {
                setDisplayName(me.profile.display_name.trim());
              }
              if (active && !email && me.profile.email) {
                setEmail(me.profile.email);
              }
              return;
            } catch {
              // Fall back to email local-part cleanly if backend profile lookup fails
            }
          }
          if (active && user.email) {
            setDisplayName(user.email.split("@")[0] || "Chef");
          }
        }
      } catch {
        // Ignore non-fatal client lookup errors
      }
    })();

    return () => {
      active = false;
    };
  }, [displayName, email]);

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpenForPath(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenForPath(null);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  async function handleLogout() {
    setSigningOut(true);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      setOpenForPath(null);
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const buttonLabel =
    displayName || (email ? email.split("@")[0] : null) || "Account";

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="Open account menu"
        onClick={() => setOpenForPath(isOpen ? null : pathname)}
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border-[1.5px] border-[#70463F] bg-white py-1 pl-1.5 pr-2.5 text-xs font-bold text-[#70463F] shadow-[2px_2px_0_#70463F] transition-colors hover:bg-[#FFF5E9] sm:gap-2 sm:pr-3"
      >
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#70463F] bg-[#D98289] text-[#70463F]">
          <ChefCapLogo className="h-4 w-4" />
        </span>
        <span className="max-w-[78px] truncate sm:max-w-[115px]">
          {buttonLabel}
        </span>
        <svg
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            isOpen ? "rotate-180" : ""
          }`}
        >
          <path
            d="M4 6L8 10L12 6"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="User account menu"
          className="animate-dropdown-enter absolute right-0 top-full z-40 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl border-[1.5px] border-[#70463F] bg-white p-2 text-[#70463F] shadow-[3px_4px_0_#70463F] sm:w-64"
        >
          <div className="rounded-xl border border-[#70463F]/25 bg-[#FFF5E9] px-3 py-2.5">
            <p className="truncate font-display text-sm font-bold text-[#70463F]">
              {buttonLabel}
            </p>
            <p className="truncate text-xs text-[#70463F]/80">
              {email ?? "Authenticated session"}
            </p>
          </div>

          <div className="mt-1.5">
            <button
              type="button"
              role="menuitem"
              disabled={signingOut}
              onClick={handleLogout}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-bold text-[#70463F] transition-colors hover:bg-[#D98289]/35 disabled:opacity-50"
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="h-4 w-4 shrink-0"
              >
                <path
                  d="M6 13.5H3.5C2.95 13.5 2.5 13.05 2.5 12.5V3.5C2.5 2.95 2.95 2.5 3.5 2.5H6M10.5 11L13.5 8L10.5 5M13.5 8H6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{signingOut ? "Signing out..." : "Log out"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
