import { NextFunction, Request, Response } from 'express';
import { validationResult } from 'express-validator';
import {
  formatExpressValidationErrors,
  logFormError,
} from '../services/form-error-logger.service';

export const validate = (req: Request, res: Response, next: NextFunction) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const rawErrors = errors.array();
    logFormError({
      req,
      source: 'VALIDATOR',
      statusCode: 400,
      message: 'Validation failed',
      fieldErrors: formatExpressValidationErrors(rawErrors),
    });
    return res.status(400).json({ errors: rawErrors });
  }
  next();
};

/**
 * Shared express-validator error responder for `{ status, message, errors }`
 * contracts (church-auth and church-user validators), logging all failures.
 */
export const handleValidationErrors = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = formatExpressValidationErrors(errors.array());
    logFormError({
      req,
      source: 'VALIDATOR',
      statusCode: 400,
      message: 'Validation failed',
      fieldErrors: formatted,
    });
    res.status(400).json({
      status: 'error',
      message: 'Validation failed',
      errors: formatted,
    });
    return;
  }
  next();
};