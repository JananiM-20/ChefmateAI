import Link from "next/link";
import { AppNavProfileMenu } from "@/components/AppNavProfileMenu";
import { CheforaBrandMark } from "@/components/CheforaBrand";

interface AppNavProps {
  active: "dashboard" | "profile" | "cook" | "recipes";
  userName?: string | null;
  userEmail?: string | null;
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

export function AppNav({ active, userName, userEmail }: AppNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b-[1.5px] border-[#70463F] bg-[#FFF5E9]/95 backdrop-blur-xs">
      <nav
        aria-label="Chefora sections"
        className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2.5 px-3 py-3 sm:px-6"
      >
        <div className="min-w-0 lg:order-1">
          <CheforaBrandMark href="/dashboard" />
        </div>

        <div className="lg:order-3">
          <AppNavProfileMenu initialName={userName} initialEmail={userEmail} />
        </div>

        <div className="grid w-full grid-cols-2 gap-1.5 border-t border-[#70463F]/15 pt-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2 lg:order-2 lg:w-auto lg:border-t-0 lg:pt-0">
          {NAV_ITEMS.map((item) => {
            const isActive = item.key === active;
            return (
              <Link
                key={item.key}
                href={item.href}
                className={
                  isActive
                    ? "inline-flex min-h-[38px] items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#D98289] px-3.5 py-1.5 text-center text-xs font-bold text-[#70463F] shadow-[2px_2px_0_#70463F] transition-all duration-150 sm:px-4 sm:text-sm"
                    : "nav-link-underline inline-flex min-h-[38px] items-center justify-center rounded-full border-[1.5px] border-transparent px-3 py-1.5 text-center text-xs font-semibold text-[#70463F] transition-colors duration-150 hover:bg-white/80 sm:px-3.5 sm:text-sm"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
