"use client";

import React from "react";
import {
  FileText,
  FolderOpen,
  GitFork,
  History,
  ShieldAlert,
  User,
  Users,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";

export interface MemberProfileTabItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  path: string;
  visible?: boolean;
}

export function useMemberProfileTabs(memberId: string) {
  const { hasPermission, hasAnyPermission } = useAuth();

  const canEditProfile = hasPermission(PERMISSIONS.MEMBER_UPDATE_PROFILE);
  const canViewBoard = hasPermission(PERMISSIONS.MEMBER_VIEW_BOARD);
  const canManageBoard = hasPermission(PERMISSIONS.MEMBER_MANAGE_BOARD);
  const canViewFiles = hasPermission(PERMISSIONS.FILE_VIEW);
  const canViewReports = hasPermission(PERMISSIONS.REPORT_VIEW);
  const canManageUsers = hasPermission(PERMISSIONS.CHURCH_USER_VIEW);
  const canViewHistory = hasPermission(PERMISSIONS.LOG_VIEW);
  const canViewLineage = hasAnyPermission([
    PERMISSIONS.MEMBER_VIEW_LINEAGE,
    PERMISSIONS.MEMBER_VIEW_TRANSFERS,
  ]);

  const canDeactivate = hasPermission(PERMISSIONS.MEMBER_DEACTIVATE);
  const canRestore = hasPermission(PERMISSIONS.MEMBER_RESTORE);
  const canSubmitClosure = hasPermission(PERMISSIONS.CLOSURE_REQUEST_SUBMIT);
  const canReviewClosure = hasPermission(PERMISSIONS.CLOSURE_REQUEST_REVIEW);
  const canSoftDelete = hasPermission(PERMISSIONS.MEMBER_SOFT_DELETE);
  const canHardDelete = hasPermission(PERMISSIONS.MEMBER_HARD_DELETE);

  const canAccessSettings = hasAnyPermission([
    PERMISSIONS.MEMBER_DEACTIVATE,
    PERMISSIONS.MEMBER_RESTORE,
    PERMISSIONS.MEMBER_SOFT_DELETE,
    PERMISSIONS.MEMBER_HARD_DELETE,
    PERMISSIONS.CLOSURE_REQUEST_SUBMIT,
    PERMISSIONS.CLOSURE_REQUEST_REVIEW,
  ]);

  const tabs: MemberProfileTabItem[] = [
    {
      id: "overview",
      label: "Overview",
      icon: <User />,
      path: `/members/${memberId}/overview`,
    },
    {
      id: "reports",
      label: "Reports",
      icon: <FileText />,
      path: `/members/${memberId}/reports`,
      visible: canViewReports,
    },
    {
      id: "documents",
      label: "Documents",
      icon: <FolderOpen />,
      path: `/members/${memberId}/documents`,
      visible: canViewFiles,
    },
    {
      id: "church-users",
      label: "Church Users",
      icon: <Users />,
      path: `/members/${memberId}/church-users`,
      visible: canManageUsers,
    },
    {
      id: "history",
      label: "History",
      icon: <History />,
      path: `/members/${memberId}/history`,
      visible: canViewHistory,
    },
    {
      id: "lineage",
      label: "Lineage",
      icon: <GitFork />,
      path: `/members/${memberId}/lineage`,
      visible: canViewLineage,
    },
    {
      id: "settings",
      label: "Settings",
      icon: <ShieldAlert />,
      path: `/members/${memberId}/settings`,
      visible: canAccessSettings,
    },
  ];

  return {
    tabs,
    visibleTabs: tabs.filter((t) => t.visible !== false),
    canEditProfile,
    canViewBoard,
    canManageBoard,
    canViewFiles,
    canViewReports,
    canManageUsers,
    canViewHistory,
    canViewLineage,
    canDeactivate,
    canRestore,
    canSubmitClosure,
    canReviewClosure,
    canSoftDelete,
    canHardDelete,
    canAccessSettings,
  };
}
