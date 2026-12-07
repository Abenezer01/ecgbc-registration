import { check } from "express-validator";
import { validate } from "../../../shared/middlewares/validate.middleware";

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const createRoleValidator = [
  check("name").trim().not().isEmpty().withMessage("name is required."),
  check("description")
    .optional({ nullable: true })
    .isString()
    .withMessage("description must be a string."),
  check("templateKey")
    .optional({ nullable: true })
    .isString()
    .withMessage("templateKey must be a string."),
  check("permissions")
    .optional()
    .isArray()
    .withMessage("permissions must be an array.")
    .custom((value: unknown[]) => {
      if (value.length === 0) return true;
      const isValid = value.every(
        (id) => typeof id === "string" && UUID_REGEX.test(id)
      );
      if (!isValid) {
        throw new Error("permissions must be an array of valid UUIDs.");
      }
      return true;
    }),
  validate,
];
