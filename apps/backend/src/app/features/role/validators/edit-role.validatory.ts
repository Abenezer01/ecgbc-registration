import { check } from "express-validator";
import { validate } from "../../../shared/middlewares/validate.middleware";

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const editRoleValidator = [
  check("name").optional().trim().notEmpty().withMessage("name should be a non-empty string"),
  check("description").optional({ nullable: true }).isString().withMessage("description should be a string"),
  check("permissions")
    .optional()
    .isArray()
    .withMessage("permissions must be an array.")
    .custom((value: unknown[]) => {
      const isValid = value.every(
        (id) => typeof id === "string" && UUID_REGEX.test(id)
      );
      if (!isValid) {
        throw new Error("permissions must be an array of valid UUIDs.");
      }
      return true;
    }),
  check("allowedFileTypes")
    .optional({ nullable: true })
    .custom((value: unknown) => {
      if (value === null) return true;
      if (!Array.isArray(value)) {
        throw new Error("allowedFileTypes must be an array of valid UUIDs or null.");
      }
      const isValid = value.every(
        (id) => typeof id === "string" && UUID_REGEX.test(id)
      );
      if (!isValid) {
        throw new Error("allowedFileTypes must contain only valid UUIDs.");
      }
      return true;
    }),
  validate,
];
