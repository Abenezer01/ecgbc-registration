// ─── Member ───────────────────────────────────────────────────────────────────
export interface Category {
  id: string;
  name: string;
}

export interface Region {
  id: string;
  name: string;
}

export interface Fellowship {
  id: string;
  name: string;
  region?: Region;
}

export interface BoardMember {
  id: string;
  fullName: string;
  phoneNumber?: string;
}

export interface Report {
  id: string;
  year: number;
  crv?: string;
  remark?: string;
  reportedAt: string;
  bankReference?: string;
  status?: {
    value: string;
    description: string;
  };
  file?: string;
}

export interface Permission {
  id: string;
  codeName: string;
  module?: string;
  moduleLabel?: string;
  label?: string;
  description?: string;
  actionType?: string;
  riskLevel?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  dependsOn?: string[];
  endpoints?: string[];
  sortOrder?: number;
}

export interface PermissionModuleMeta {
  key: string;
  label: string;
  description: string;
  icon: string;
  sortOrder: number;
}

export interface RoleTemplate {
  key: string;
  name: string;
  description: string;
  badgeColor: string;
  permissions: string[];
}

export interface Role {
  id: string;
  name: string;
  description?: string;
  type?: {
    id?: string;
    value?: string;
    description?: string;
  };
  state?: {
    id?: string;
    value?: string;
    description?: string;
  };
  allowedFileTypes?: string[] | null;
  permissions?: Permission[];
  _count?: {
    staffs: number;
  };
  staffs?: Array<{
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phoneNumber?: string;
    avatar?: string;
    state?: { value?: string; description?: string };
    fellowships?: Array<{ fellowship?: { id: string; name: string } }>;
  }>;
  createdAt?: string;
  updatedAt?: string;
}

export interface StaffPermissionOverride {
  id?: string;
  permissionId: string;
  effect: "GRANT" | "DENY";
  reason?: string | null;
  permission?: Permission;
}

export interface AuthData {
  accessToken: string;
  refreshToken?: string;
  staff: Staff;
  rbac: RBACScope | null;
}

export interface RBACScope {
  allowedFellowshipIds?: string[];
  allowedTypeValues?: string[];
  allowedFileTypeIds?: string[];
  activeOnly?: boolean;
  permissions?: string[];
  role?: {
    id?: string;
    name?: string;
    type?: {
      value?: string;
      description?: string;
    };
  };
}

export interface Staff {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  avatar?: string;
  phoneNumber?: string;
  role?: {
    id?: string;
    name?: string;
    roleId?: string;
    permissions?: Permission[];
    type?: {
      value?: string;
      description?: string;
    };
  };
  roleId?: string;
  effectivePermissions?: string[];
  allowedMemberTypes?: string[] | null;
  allowedFileTypes?: string[] | null;
  permissionOverrides?: StaffPermissionOverride[];
  _count?: {
    permissionOverrides?: number;
  };
  state?: {
    value?: string;
    description?: string;
  };
  fellowships?: Array<{
    id?: string;
    name?: string;
    fellowship?: {
      id?: string;
      name?: string;
    };
  }>;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Member {
  id: string;
  name?: string;
  nameAm?: string;
  nameEn?: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  dateOfBirth?: string;
  gender?: string;
  isActive: boolean;
  currentActionState?: string;
  reasonForInactive?: string;
  category?: Category;
  fellowship?: Fellowship;
  boardMembers?: BoardMember[];
  certificateNo?: string;
  certificateIssuedDate?: string;
  isInEthiopia?: boolean;
  country?: string;
  city?: string;
  createdAt: string;
  updatedAt: string;
  reports?: Report[];
  fullName?: string;
}