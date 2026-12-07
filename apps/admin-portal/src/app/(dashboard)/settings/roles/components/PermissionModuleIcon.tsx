import React from "react";
import {
  LayoutDashboard,
  Users,
  FileSignature,
  Building2,
  FolderOpen,
  FileText,
  DollarSign,
  UserCheck,
  Database,
  ShieldCheck,
  Key,
  History,
  Layers,
} from "lucide-react";

const ICON_MAP: Record<string, React.ElementType> = {
  dashboard: LayoutDashboard,
  member: Users,
  onboarding: FileSignature,
  fellowship: Building2,
  file: FolderOpen,
  report: FileText,
  finance: DollarSign,
  church_user: UserCheck,
  lookup: Database,
  access_control: ShieldCheck,
  api_key: Key,
  audit_log: History,
};

export function PermissionModuleIcon({
  moduleKey,
  className = "h-4 w-4",
}: {
  moduleKey: string;
  className?: string;
}) {
  const Icon = ICON_MAP[moduleKey] || Layers;
  return <Icon className={className} />;
}
