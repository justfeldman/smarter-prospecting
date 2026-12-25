import {
  Building2,
  LayoutDashboard,
  Mail,
  Search,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: "/" | "/prospects" | "/research" | "/contacts" | "/outreach";
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/prospects", label: "Prospects", icon: Building2 },
  { href: "/research", label: "Research", icon: Search },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/outreach", label: "Outreach", icon: Mail },
];
