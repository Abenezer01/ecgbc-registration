"use client";

import React from "react";
import { Building2, FileText, ShieldAlert, Users } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";

export function useFellowshipTabs(fellowshipId: string) {
  const { hasPermission, hasAnyPermission } = useAuth();

  const canViewMembers = hasPermission(PERMISSIONS.MEMBER_VIEW);
  const canViewReports = hasPermission(PERMISSIONS.REPORT_VIEW);
  const canManageUsers = hasPermission(PERMISSIONS.CHURCH_USER_VIEW);
  const canUpdateFellowship = hasPermission(PERMISSIONS.FELLOWSHIP_UPDATE);
  const canDeactivateFellowship = hasPermission(PERMISSIONS.FELLOWSHIP_DEACTIVATE);
  const canManageSettings = hasAnyPermission([
    PERMISSIONS.FELLOWSHIP_UPDATE,
    PERMISSIONS.FELLOWSHIP_DEACTIVATE,
  ]);

  const tabs = [
    {
      id: "overview",
      label: "Overview",
      icon: <Building2 />,
      path: `/fellowships/${fellowshipId}/overview`,
    },
    {
      id: "members",
      label: "Members",
      icon: <Users />,
      path: `/fellowships/${fellowshipId}/members`,
      visible: canViewMembers,
    },
    {
      id: "reports",
      label: "Reports",
      icon: <FileText />,
      path: `/fellowships/${fellowshipId}/reports`,
      visible: canViewReports,
    },
    {
      id: "users",
      label: "Fellowship Users",
      icon: <Users />,
      path: `/fellowships/${fellowshipId}/users`,
      visible: canManageUsers,
    },
    {
      id: "settings",
      label: "Settings",
      icon: <ShieldAlert />,
      path: `/fellowships/${fellowshipId}/settings`,
      visible: canManageSettings,
    },
  ];

  return {
    tabs,
    visibleTabs: tabs.filter((tab) => tab.visible !== false),
    canViewMembers,
    canViewReports,
    canManageUsers,
    canUpdateFellowship,
    canDeactivateFellowship,
    canManageSettings,
  };
}
