import Link from "next/link";
import { LogoutButton } from "@/components/LogoutButton";

interface AppNavProps {
  active: "dashboard" | "profile" | "cook" | "recipes";
}

const NAV_ITEMS: Array<{
  key: AppNavProps["active"];
  href: string;
  label: string;
}> = [
  { key: "dashboard", href: "/dashboard", label: "Dashboard" },
  { key: "profile", href: "/settings", label: "My Food Profile" },
  { key: "cook", href: "/scan", label: "Cook with Chefora" },
  { key: "recipes", href: "/recipes", label: "My Recipes" },
];

export function AppNav({ active }: AppNavProps) {
  return (
    <nav
      aria-label="Chefora sections"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7DFD3] pb-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-2 text-sm font-semibold tracking-tight text-[#C2592B]">
          Chefora
        </span>
        {NAV_ITEMS.map((item) => {
          const isActive = item.key === active;
          return (
            <Link
              key={item.key}
              href={item.href}
              className={
                isActive
                  ? "rounded border border-[#C2592B] bg-[#C2592B] px-3 py-1.5 text-sm font-medium text-white"
                  : "rounded border border-[#E7DFD3] bg-white px-3 py-1.5 text-sm font-medium text-[#1F1D1A] hover:border-[#C2592B]"
              }
            >
              {item.label}
            </Link>
          );
        })}
      </div>
      <LogoutButton />
    </nav>
  );
}
