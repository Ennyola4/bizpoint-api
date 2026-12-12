
import type { RequestHandler } from "express";

import {
    CustomerConflictError,
    createCustomer,
    getCustomers,
    getCustomerById,
    updateCustomer,
    deactivateCustomer,
    reactivateCustomer,
    CustomerNotFoundError,
    CustomerCreditLimitBelowDebtError,
    updateCustomerCreditLimit,
} from "./customer.service.js";

import {
    createCustomerSchema,
    updateCustomerSchema,
    updateCustomerCreditLimitSchema,
} from "./customer.validator.js";

// ==========================================
// CREATE CUSTOMER
// ==========================================

export const createCustomerController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;

        const validation = createCustomerSchema.safeParse(req.body);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid customer information",
                errors: validation.error.flatten(),
            });
        }

        const customer = await createCustomer(
            businessId,
            validation.data,
        );

        return res.status(201).json({
            success: true,
            message: "Customer created successfully",
            data: customer,
        });
    } catch (error) {
        if (error instanceof CustomerConflictError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
};

// ==========================================
// GET ALL CUSTOMERS
// ==========================================

export const getCustomersController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;

        const customers = await getCustomers(businessId);

        return res.status(200).json({
            success: true,
            message: "Customers retrieved successfully",
            data: customers,
        });
    } catch (error) {
        next(error);
    }
};

// ==========================================
// GET ONE CUSTOMER
// ==========================================

export const getCustomerByIdController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;
        const customerId = req.params.customerId;

        if (typeof customerId !== "string") {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID",
            });
        }

        const customer = await getCustomerById(
            businessId,
            customerId,
        );

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Customer retrieved successfully",
            data: customer,
        });
    } catch (error) {
        next(error);
    }
};

// ==========================================
// UPDATE CUSTOMER
// ==========================================

export const updateCustomerController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;
        const customerId = req.params.customerId;

        if (typeof customerId !== "string") {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID",
            });
        }

        const validation = updateCustomerSchema.safeParse(req.body);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid customer information",
                errors: validation.error.flatten(),
            });
        }

        const customer = await updateCustomer(
            businessId,
            customerId,
            validation.data,
        );

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Customer updated successfully",
            data: customer,
        });
    } catch (error) {
        if (error instanceof CustomerConflictError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
};

// ==========================================
// DEACTIVATE CUSTOMER
// ==========================================

export const deactivateCustomerController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;
        const customerId = req.params.customerId;

        if (typeof customerId !== "string") {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID",
            });
        }

        const customer = await deactivateCustomer(
            businessId,
            customerId,
        );

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found or already inactive",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Customer deactivated successfully",
            data: customer,
        });
    } catch (error) {
        next(error);
    }
};

// ==========================================
// REACTIVATE CUSTOMER
// ==========================================

export const reactivateCustomerController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;
        const customerId = req.params.customerId;

        if (typeof customerId !== "string") {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID",
            });
        }

        const customer = await reactivateCustomer(
            businessId,
            customerId,
        );

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found or already active",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Customer reactivated successfully",
            data: customer,
        });
    } catch (error) {
        next(error);
    }
};

// ==========================================
// UPDATE CUSTOMER CREDIT LIMIT
// ==========================================

export const updateCustomerCreditLimitController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;
        const customerId = req.params.customerId;

        if (typeof customerId !== "string") {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID",
            });
        }

        const validation = updateCustomerCreditLimitSchema.safeParse(
            req.body,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid credit limit",
                errors: validation.error.flatten(),
            });
        }

        const customer = await updateCustomerCreditLimit(
            businessId,
            customerId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Customer credit limit updated successfully",
            data: customer,
        });
    } catch (error) {
        if (error instanceof CustomerNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof CustomerCreditLimitBelowDebtError) {
            return res.status(409).json({
                success: false,
                message: error.message,
                data: {
                    outstandingDebt: Number(
                        error.outstandingDebtKobo,
                    ) / 100,
                    outstandingDebtKobo:
                        error.outstandingDebtKobo.toString(),
                },
            });
        }

        next(error);
    }
};
