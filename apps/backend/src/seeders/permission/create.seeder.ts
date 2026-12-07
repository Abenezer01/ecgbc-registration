import { syncPermissionsFromRegistry } from "../../app/features/permission/permission-sync.service";

export const seedPermissions = async (): Promise<any> => {
  await syncPermissionsFromRegistry();
};
