import Link from "next/link";
import { ChefCapLogo, CheforaBrandMark } from "@/components/CheforaBrand";
import { LogoutButton } from "@/components/LogoutButton";

interface AppNavProps {
  active: "dashboard" | "profile" | "cook" | "recipes";
  userName?: string | null;
}

const NAV_ITEMS: Array<{
  key: AppNavProps["active"];
  href: string;
  label: string;
}> = [
  { key: "dashboard", href: "/dashboard", label: "Explore" },
  { key: "cook", href: "/scan", label: "Scan Ingredients" },
  { key: "recipes", href: "/recipes", label: "My Recipes" },
  { key: "profile", href: "/settings", label: "My Kitchen" },
];

export function AppNav({ active, userName }: AppNavProps) {
  const displayLabel = userName?.trim() || "My Kitchen";

  return (
    <header className="sticky top-0 z-30 border-b-[1.5px] border-[#70463F] bg-[#FFF5E9]/95 backdrop-blur-xs">
      <nav
        aria-label="Chefora sections"
        className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6"
      >
        <CheforaBrandMark href="/dashboard" />

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {NAV_ITEMS.map((item) => {
            const isActive = item.key === active;
            return (
              <Link
                key={item.key}
                href={item.href}
                className={
                  isActive
                    ? "rounded-full border-[1.5px] border-[#70463F] bg-[#D98289] px-4 py-1.5 text-sm font-bold text-[#70463F] shadow-[2px_2px_0_#70463F]"
                    : "rounded-full border-[1.5px] border-transparent px-3.5 py-1.5 text-sm font-semibold text-[#70463F] transition-colors hover:border-[#70463F]/50 hover:bg-white"
                }
              >
                {item.label}
              </Link>
            );
          })}

          {userName !== undefined && (
            <Link
              href="/settings"
              title="Open kitchen profile"
              className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-[#70463F] bg-white py-1 pl-1.5 pr-3 text-xs font-bold text-[#70463F] shadow-[2px_2px_0_#70463F] hover:bg-[#FFF5E9]"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#70463F] bg-[#D98289] text-[11px] font-bold text-[#70463F]">
                <ChefCapLogo className="h-4 w-4" />
              </span>
              <span className="max-w-[110px] truncate">{displayLabel}</span>
            </Link>
          )}

          <LogoutButton className="ml-1" />
        </div>
      </nav>
    </header>
  );
}
