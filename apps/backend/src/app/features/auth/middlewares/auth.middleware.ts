import { NextFunction, Request, Response } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import { promisify } from "util";
import { cleanEnv, str } from "envalid";
import AppError from "../../../shared/errors/app.error";
import { catchAsync } from "../../../config/error.config";
import { resolveStaffAccess } from "../services/rbac.service";
import { CommonObjectState } from "../../data-lookup/enums/data-lookup.enum";

const env = cleanEnv(process.env, {
  JWT_ACCESS_SECRET_KEY: str(),
  JWT_ACCESS_EXPIRES_IN: str(),
  JWT_REFRESH_SECRET_KEY: str(),
  JWT_REFRESH_EXPIRES_IN: str(),
});

export const verifyStaff = catchAsync(
  async (req: Request, _: Response, next: NextFunction) => {
    let token: string | null = null;
    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith("Bearer")
    ) {
      token = req.headers.authorization.split(" ")[1];
    }
    if (!token) {
      return next(new AppError("Your not logged in", 401));
    }

    // @ts-ignore
    const payload = (await promisify(jwt.verify)(
      token,
      // @ts-ignore
      env.JWT_ACCESS_SECRET_KEY
    )) as JwtPayload;

    const access = await resolveStaffAccess(payload.staff?.id);

    if (!access) {
      return next(
        new AppError("The staff related to the token no longer exists", 401)
      );
    }

    if (
      access.staff.state?.value &&
      access.staff.state.value !== CommonObjectState.ACTIVE
    ) {
      return next(
        new AppError("Your staff account is inactive or disabled", 401)
      );
    }

    const reqAny = req as any;
    reqAny.staff = access.staff;
    reqAny.isAdminRole = access.isAdminRole;
    reqAny.effectivePermissions = access.effectivePermissionCodes;
    reqAny.user = { email: access.staff.email };
    if (access.rbac) {
      reqAny.rbac = access.rbac;
    }

    next();
  }
);

export function staffHasPermission(req: Request, permission: string): boolean {
  const reqAny = req as any;
  if (!reqAny.staff) return false;
  if (reqAny.isAdminRole) return true;
  const codes: string[] =
    reqAny.effectivePermissions ||
    (reqAny.staff.role?.permissions || []).map((p: any) => p.codeName);
  return codes.includes(permission);
}

export function staffHasAnyPermission(req: Request, permissions: string[]): boolean {
  return permissions.some((p) => staffHasPermission(req, p));
}

export const restrictStaff = (permission: string) =>
  catchAsync(async (req: Request, _: Response, next: NextFunction) => {
    if ((req as any).staff && !staffHasPermission(req, permission)) {
      return next(
        new AppError(
          `You're not allowed to perform current operation (missing: ${permission})`,
          403
        )
      );
    }
    next();
  });

export const restrictAnyStaff = (permissions: string[]) =>
  catchAsync(async (req: Request, _: Response, next: NextFunction) => {
    if ((req as any).staff && !staffHasAnyPermission(req, permissions)) {
      return next(
        new AppError(
          `You're not allowed to perform current operation (requires one of: ${permissions.join(", ")})`,
          403
        )
      );
    }
    next();
  });

export const restrictAllStaff = (permissions: string[]) =>
  catchAsync(async (req: Request, _: Response, next: NextFunction) => {
    if (
      (req as any).staff &&
      !permissions.every((p) => staffHasPermission(req, p))
    ) {
      return next(
        new AppError(
          `You're not allowed to perform current operation (requires all: ${permissions.join(", ")})`,
          403
        )
      );
    }
    next();
  });

export function restrictToOwner(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if ((req as any).staff?.id != req.params.id) {
    return next(new AppError(`You can only update your own profile`, 400));
  }
  next();
}
