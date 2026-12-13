
import type { Request, Response, NextFunction } from "express";

import {
  createDebtRepaymentSchema,
} from "./debt-repayment.validator.js";

import {
  createDebtRepayment,
  getCustomerDebtRepayments,
  reverseDebtRepayment,
  DebtRepaymentCustomerNotFoundError,
  DebtRepaymentAmountInvalidError,
  DebtRepaymentAlreadyReversedError,
  DebtRepaymentReversalNotAllowedError,
  DebtRepaymentExcessCreditAlreadySpentError,
} from "./debt-repayment.service.js";

// ==========================================
// CREATE DEBT REPAYMENT
// ==========================================

export async function createDebtRepaymentController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const customerId = req.params.customerId;

    if (typeof customerId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid customer ID",
      });
    }

    const validation = createDebtRepaymentSchema.safeParse(
      req.body,
    );

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.flatten(),
      });
    }

    const repayment = await createDebtRepayment(
      req.businessContext!.businessId,
      customerId,
      req.authUser.id,
      validation.data,
    );

    return res.status(201).json({
      success: true,
      message: "Debt repayment recorded successfully",
      data: repayment,
    });
  } catch (error) {
    if (error instanceof DebtRepaymentCustomerNotFoundError) {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }

    if (error instanceof DebtRepaymentAmountInvalidError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return next(error);
  }
}

// ==========================================
// GET CUSTOMER DEBT REPAYMENT HISTORY
// ==========================================

export async function getCustomerDebtRepaymentsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const customerId = req.params.customerId;

    if (typeof customerId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid customer ID",
      });
    }

    const repayments = await getCustomerDebtRepayments(
      req.businessContext!.businessId,
      customerId,
    );

    return res.status(200).json({
      success: true,
      message: "Customer repayment history retrieved successfully",
      data: repayments,
    });
  } catch (error) {
    if (error instanceof DebtRepaymentCustomerNotFoundError) {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }

    return next(error);
  }
}

// ==========================================
// REVERSE DEBT REPAYMENT
// ==========================================

export async function reverseDebtRepaymentController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const customerId = req.params.customerId;
    const repaymentId = req.params.repaymentId;

    if (
      typeof customerId !== "string" ||
      typeof repaymentId !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid customer ID or repayment ID",
      });
    }

    const reversal = await reverseDebtRepayment(
      req.businessContext!.businessId,
      customerId,
      repaymentId,
      req.authUser.id,
    );

    return res.status(201).json({
      success: true,
      message: "Debt repayment reversed successfully",
      data: reversal,
    });
  } catch (error) {
    if (error instanceof DebtRepaymentCustomerNotFoundError) {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }

    if (
      error instanceof DebtRepaymentAlreadyReversedError ||
      error instanceof DebtRepaymentExcessCreditAlreadySpentError
    ) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }

    if (error instanceof DebtRepaymentReversalNotAllowedError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    return next(error);
  }
}
