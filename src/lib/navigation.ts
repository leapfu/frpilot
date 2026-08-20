import type { LucideIcon } from "lucide-react";
import {
  Boxes,
  LayoutDashboard,
  Network,
  ServerCog,
  Settings,
  Stethoscope,
  TerminalSquare,
} from "lucide-react";
import type { NavigationId } from "../types/domain";

export const navigationBase: Array<{
  id: NavigationId;
  icon: LucideIcon;
}> = [
  { id: "overview", icon: LayoutDashboard },
  { id: "servers", icon: ServerCog },
  { id: "tunnels", icon: Network },
  { id: "logs", icon: TerminalSquare },
  { id: "diagnostics", icon: Stethoscope },
  { id: "runtimes", icon: Boxes },
  { id: "settings", icon: Settings },
];
