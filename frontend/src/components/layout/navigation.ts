import {
  Building2,
  Layers,
  ListFilter,
  Mail,
  Search,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: "/" | "/leads" | "/prospects" | "/research" | "/outreach";
  label: string;
  /** For the tab bar on phones. */
  shortLabel: string;
  icon: LucideIcon;
  /** Other paths belonging to this item. */
  section?: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "My Verticals",
    shortLabel: "Verticals",
    icon: Layers,
    section: "/verticals",
  },
  {
    href: "/leads",
    label: "Lead Finder",
    shortLabel: "Leads",
    icon: ListFilter,
  },
  {
    href: "/prospects",
    label: "My Prospects",
    shortLabel: "Prospects",
    icon: Building2,
  },
  {
    href: "/research",
    label: "Research",
    shortLabel: "Research",
    icon: Search,
  },
  { href: "/outreach", label: "Outreach", shortLabel: "Outreach", icon: Mail },
];
