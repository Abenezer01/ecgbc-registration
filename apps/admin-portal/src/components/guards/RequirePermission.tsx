"use client";

import React from "react";
import { useAuth } from "../../context/AuthContext";

interface RequirePermissionProps {
  permission?: string;
  anyOf?: string[];
  allOf?: string[];
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export function RequirePermission({
  permission,
  anyOf,
  allOf,
  children,
  fallback = null,
}: RequirePermissionProps) {
  const { hasPermission, hasAnyPermission, hasAllPermissions, isLoading } = useAuth();

  if (isLoading) {
    return <></>;
  }

  let allowed = true;
  if (permission) allowed = allowed && hasPermission(permission);
  if (anyOf?.length) allowed = allowed && hasAnyPermission(anyOf);
  if (allOf?.length) allowed = allowed && hasAllPermissions(allOf);

  if (!allowed) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
