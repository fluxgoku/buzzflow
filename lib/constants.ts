export type NavIconKey =
  | "overview"
  | "customers"
  | "invoices"
  | "payments"
  | "meetings"
  | "tasks"
  | "analytics"
  | "automation"
  | "ai"
  | "settings";

export type NavItem = {
  label: string;
  href: string;
  icon: NavIconKey;
  subtitle: string;
  available: boolean;
};

export const MENU_NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/",
    icon: "overview",
    subtitle: "Business management workspace",
    available: true,
  },
  {
    label: "Customers",
    href: "/customers",
    icon: "customers",
    subtitle: "Manage and organize your business customers",
    available: true,
  },
  {
    label: "Invoices",
    href: "/invoices",
    icon: "invoices",
    subtitle: "Create, manage and track your business invoices",
    available: true,
  },
  {
    label: "Payments",
    href: "/payments",
    icon: "payments",
    subtitle: "Track and manage all your business payments",
    available: true,
  },
  {
    label: "Meetings",
    href: "/meetings",
    icon: "meetings",
    subtitle: "Schedule, connect and collaborate with clients",
    available: true,
  },
  {
    label: "Tasks",
    href: "/tasks",
    icon: "tasks",
    subtitle: "Organize work and prioritize daily assignments",
    available: true,
  },
  {
    label: "Analytics",
    href: "/analytics",
    icon: "analytics",
    subtitle: "Business insights and revenue trends",
    available: false,
  },
];

export const WORKFLOW_NAV_ITEMS: NavItem[] = [
  {
    label: "Automation",
    href: "/automation",
    icon: "automation",
    subtitle: "Workflow rules and automated reminders",
    available: false,
  },
  {
    label: "AI Assistant",
    href: "/ai-assistant",
    icon: "ai",
    subtitle: "Your intelligent business assistant",
    available: false,
  },
];

export const SETTINGS_NAV_ITEM: NavItem = {
  label: "Settings",
  href: "/settings",
  icon: "settings",
  subtitle: "Workspace preferences and account configuration",
  available: false,
};

export const ALL_NAV_ITEMS: NavItem[] = [
  ...MENU_NAV_ITEMS,
  ...WORKFLOW_NAV_ITEMS,
  SETTINGS_NAV_ITEM,
];

export const THEME_STORAGE_KEY = "buzzflow-theme";
