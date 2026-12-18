import type { RequestHandler } from "express";

import {
    getEmployees,
    getEmployeeRoles,
    createEmployeeInvitation,
    getEmployeeInvitationDetails,
    acceptEmployeeInvitation,
    EmployeeInvitationConflictError,
    EmployeeRoleNotFoundError,
    EmployeeOwnerRoleError,
    EmployeePlanLimitError,
    EmployeeInvitationInvalidError,
    EmployeeInvitationEmailMismatchError,
    EmployeeAccountAlreadyExistsError,
    EmployeeAccountSuspendedError,
    updateEmployeeStatus,
    EmployeeMembershipNotFoundError,
    EmployeeStatusConflictError,
    EmployeeOwnerProtectionError,
    EmployeeSelfActionError,
} from "./employees.service.js";

import {
    createEmployeeInvitationSchema,
    acceptEmployeeInvitationSchema,
    updateEmployeeStatusSchema,
} from "./employees.validator.js";

import {
    getSessionCookieOptions,
    SESSION_COOKIE_NAME,
    SESSION_DURATION_MS,
} from "../../config/session.js";

// ==========================================
// GET ALL BUSINESS EMPLOYEES
// ==========================================

export const getEmployeesController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;

        const employees = await getEmployees(businessId);

        return res.status(200).json({
            success: true,
            message: "Employees retrieved successfully",
            data: employees,
        });
    } catch (error) {
        next(error);
    }
};

export const getEmployeeRolesController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;
        const roles = await getEmployeeRoles(businessId);

        return res.status(200).json({
            success: true,
            message: "Employee roles retrieved successfully",
            data: roles,
        });
    } catch (error) {
        next(error);
    }
};

// ==========================================
// CREATE EMPLOYEE INVITATION
// ==========================================

export const createEmployeeInvitationController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;
        const actorUserId = req.authUser!.id;

        const validation = createEmployeeInvitationSchema.safeParse(
            req.body,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid employee invitation information",
                errors: validation.error.flatten(),
            });
        }

        const invitation = await createEmployeeInvitation(
            businessId,
            actorUserId,
            validation.data,
        );

        return res.status(201).json({
            success: true,
            message: "Employee invitation sent successfully",
            data: invitation,
        });
    } catch (error) {
        if (error instanceof EmployeeInvitationConflictError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeRoleNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeOwnerRoleError) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeePlanLimitError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
};


// ==========================================
// GET EMPLOYEE INVITATION PREVIEW
// ==========================================

export const getEmployeeInvitationPreviewController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const token = String(req.query.token ?? "");

        if (!token) {
            return res.status(400).json({
                success: false,
                message: "Invitation token is required",
            });
        }

        const invitation = await getEmployeeInvitationDetails(token);

        return res.status(200).json({
            success: true,
            message: "Invitation details retrieved successfully",
            data: invitation,
        });
    } catch (error) {
        if (error instanceof EmployeeInvitationInvalidError) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
};

// ==========================================
// ACCEPT INVITATION â€” NEW ACCOUNT
// ==========================================

export const acceptEmployeeInvitationController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const validation = acceptEmployeeInvitationSchema.safeParse(
            req.body,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid invitation acceptance information",
                errors: validation.error.flatten(),
            });
        }

        const result = await acceptEmployeeInvitation(
            validation.data,
        );

        if (!result.accessToken) {
            return res.status(500).json({
                success: false,
                message: "Unable to create employee session",
            });
        }

        res.cookie(SESSION_COOKIE_NAME, result.accessToken, {
            ...getSessionCookieOptions(),
            maxAge: SESSION_DURATION_MS,
        });

        return res.status(201).json({
            success: true,
            message: "Invitation accepted and employee account created successfully",
            data: {
                user: result.user,
                business: result.business,
                membershipId: result.membershipId,
                role: result.role,
                joinedAt: result.joinedAt,
                expiresAt: result.expiresAt,
            },
        });
    } catch (error) {
        if (error instanceof EmployeeInvitationInvalidError) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeInvitationEmailMismatchError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeAccountAlreadyExistsError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeAccountSuspendedError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeInvitationConflictError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeePlanLimitError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
};

// ==========================================
// ACCEPT INVITATION â€” EXISTING ACCOUNT
// ==========================================

export const acceptExistingEmployeeInvitationController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const validation = acceptEmployeeInvitationSchema.safeParse(
            req.body,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid invitation acceptance information",
                errors: validation.error.flatten(),
            });
        }

        const result = await acceptEmployeeInvitation(
            validation.data,
            req.authUser!.id,
        );

        return res.status(200).json({
            success: true,
            message: "Employee invitation accepted successfully",
            data: {
                user: result.user,
                business: result.business,
                membershipId: result.membershipId,
                role: result.role,
                joinedAt: result.joinedAt,
            },
        });
    } catch (error) {
        if (error instanceof EmployeeInvitationInvalidError) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeInvitationEmailMismatchError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeAccountAlreadyExistsError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeAccountSuspendedError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeInvitationConflictError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeePlanLimitError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
};



 // ==========================================
// UPDATE EMPLOYEE MEMBERSHIP STATUS
// ==========================================

export const updateEmployeeStatusController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;
        const actorUserId = req.authUser!.id;
        const membershipId = String(req.params.membershipId);

        const validation = updateEmployeeStatusSchema.safeParse(
            req.body,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid employee status",
                errors: validation.error.flatten(),
            });
        }

        const employee = await updateEmployeeStatus(
            businessId,
            membershipId,
            actorUserId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: `Employee status updated to ${employee.status}`,
            data: employee,
        });
    } catch (error) {
        if (error instanceof EmployeeMembershipNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeStatusConflictError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeOwnerProtectionError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeeSelfActionError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof EmployeePlanLimitError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
};
