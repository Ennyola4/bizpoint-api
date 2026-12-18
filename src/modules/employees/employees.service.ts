import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "../../../generated/prisma/client.js";
import prisma from "../../config/prisma.js";
import { SESSION_DURATION_MS } from "../../config/session.js";
import { sendEmail } from "../../services/email.service.js";
import type {
    CreateEmployeeInvitationInput,
    AcceptEmployeeInvitationInput,
    UpdateEmployeeStatusInput,
} from "./employees.validator.js";

// ==========================================
// CUSTOM ERRORS
// ==========================================

export class EmployeeInvitationConflictError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "EmployeeInvitationConflictError";
    }
}

export class EmployeeRoleNotFoundError extends Error {
    constructor() {
        super("The selected role does not exist in this business");
        this.name = "EmployeeRoleNotFoundError";
    }
}

export class EmployeeOwnerRoleError extends Error {
    constructor() {
        super("The Owner role cannot be assigned through an invitation");
        this.name = "EmployeeOwnerRoleError";
    }
}

export class EmployeePlanLimitError extends Error {
    constructor(
        public readonly limit: number,
        public readonly planName: string,
    ) {
        super(
            `This business has reached its ${limit}-staff limit on the ${planName} plan. Upgrade your subscription to add more staff.`,
        );
        this.name = "EmployeePlanLimitError";
    }
}

async function assertBusinessStaffCapacity(
    tx: Prisma.TransactionClient,
    businessId: string,
) {
    const business = await tx.business.findUnique({
        where: { id: businessId },
        select: {
            account: {
                select: {
                    subscription: {
                        select: {
                            plan: {
                                select: {
                                    name: true,
                                    staffLimit: true,
                                },
                            },
                        },
                    },
                },
            },
        },
    });

    const plan = business?.account.subscription?.plan;

    if (!plan) {
        throw new Error("Business subscription plan not found");
    }

    if (plan.staffLimit === null) {
        return;
    }

    const activeStaffCount = await tx.membership.count({
        where: {
            businessId,
            status: "ACTIVE",
        },
    });

    if (activeStaffCount >= plan.staffLimit) {
        throw new EmployeePlanLimitError(
            plan.staffLimit,
            plan.name,
        );
    }
}
// ==========================================
// INVITATION CONFIGURATION
// ==========================================

const INVITATION_DURATION_MS = 24 * 60 * 60 * 1000;

function hashInvitationToken(token: string) {
    return createHash("sha256")
        .update(token)
        .digest("hex");
}

function escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (character) => {
        const entities: Record<string, string> = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        };

        return entities[character];
    });
}

// ==========================================
// GET BUSINESS EMPLOYEES
// ==========================================

export async function getEmployees(businessId: string) {
    const memberships = await prisma.membership.findMany({
        where: {
            businessId,
            status: {
                in: ["ACTIVE", "SUSPENDED"],
            },
        },
        include: {
            user: {
                select: {
                    id: true,
                    fullName: true,
                    email: true,
                    phone: true,
                    status: true,
                    lastActiveAt: true,
                },
            },
            role: {
                select: {
                    id: true,
                    name: true,
                    description: true,
                    permissions: {
                        select: {
                            permission: {
                                select: {
                                    code: true,
                                    description: true,
                                },
                            },
                        },
                    },
                },
            },
        },
        orderBy: [
            {
                joinedAt: "asc",
            },
        ],
    });

    return memberships.map((membership) => ({
        membershipId: membership.id,
        userId: membership.user.id,
        name: membership.user.fullName,
        email: membership.user.email,
        phone: membership.user.phone,
        accountStatus: membership.user.status,
        membershipStatus: membership.status,
        role: {
            id: membership.role.id,
            name: membership.role.name,
            description: membership.role.description,
        },
        permissions: membership.role.permissions.map(
            (rolePermission) => ({
                code: rolePermission.permission.code,
                description: rolePermission.permission.description,
            }),
        ),
        lastActiveAt: membership.user.lastActiveAt,
        joinedAt: membership.joinedAt,
    }));
}

export async function getEmployeeRoles(businessId: string) {
    const roles = await prisma.role.findMany({
        where: { businessId },
        include: {
            permissions: {
                include: {
                    permission: {
                        select: {
                            code: true,
                            description: true,
                        },
                    },
                },
            },
        },
        orderBy: { name: "asc" },
    });

    return roles
        .filter((role) => role.name.toLowerCase() !== "owner")
        .map((role) => ({
            id: role.id,
            name: role.name,
            description: role.description,
            permissions: role.permissions.map(({ permission }) => ({
                code: permission.code,
                description: permission.description,
            })),
        }));
}

// ==========================================
// CREATE EMPLOYEE INVITATION
// ==========================================

export async function createEmployeeInvitation(
    businessId: string,
    actorUserId: string,
    input: CreateEmployeeInvitationInput,
) {
    const email = input.email;

    // Confirm the role belongs to this business.
    const role = await prisma.role.findFirst({
        where: {
            id: input.roleId,
            businessId,
        },
        select: {
            id: true,
            name: true,
        },
    });

    if (!role) {
        throw new EmployeeRoleNotFoundError();
    }

    // Never allow another employee to receive the Owner role.
    if (role.name.toLowerCase() === "owner") {
        throw new EmployeeOwnerRoleError();
    }

    // Confirm the business exists.
    const business = await prisma.business.findUnique({
        where: {
            id: businessId,
        },
        select: {
            name: true,
        },
    });

    if (!business) {
        throw new Error("Business not found");
    }

    // Check whether this email already belongs to a global user.
    const existingUser = await prisma.user.findUnique({
        where: {
            email,
        },
        select: {
            id: true,
        },
    });

    // A user can only have one membership per business.
    if (existingUser) {
        const existingMembership = await prisma.membership.findUnique({
            where: {
                businessId_userId: {
                    businessId,
                    userId: existingUser.id,
                },
            },
            select: {
                status: true,
            },
        });

        if (
            existingMembership &&
            existingMembership.status !== "REMOVED"
        ) {
            throw new EmployeeInvitationConflictError(
                `This user already has a ${existingMembership.status.toLowerCase()} membership in this business`,
            );
        }
    }

    // Generate a secure token. Only its hash will be stored.
    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashInvitationToken(rawToken);

    const expiresAt = new Date(
        Date.now() + INVITATION_DURATION_MS,
    );

    // Create the invitation and invalidate previous pending invitations.
    const invitation = await prisma.$transaction(async (tx) => {
        await assertBusinessStaffCapacity(tx, businessId);
        await tx.invitation.updateMany({
            where: {
                businessId,
                email,
                acceptedAt: null,
                revokedAt: null,
                expiresAt: {
                    gt: new Date(),
                },
            },
            data: {
                revokedAt: new Date(),
            },
        });

        const createdInvitation = await tx.invitation.create({
            data: {
                businessId,
                email,
                roleId: role.id,
                tokenHash,
                expiresAt,
            },
        });

        await tx.auditLog.create({
            data: {
                businessId,
                actorUserId,
                action: "EMPLOYEE_INVITED",
                entityType: "INVITATION",
                entityId: createdInvitation.id,
                afterJson: {
                    email,
                    roleId: role.id,
                    roleName: role.name,
                    expiresAt: expiresAt.toISOString(),
                },
            },
        });

        return createdInvitation;
    });

    const frontendUrl = (
        process.env.FRONTEND_URL || "http://localhost:5173"
    ).replace(/\/+$/, "");

    const invitationUrl =
        `${frontendUrl}/accept-invitation?token=${encodeURIComponent(rawToken)}&businessId=${encodeURIComponent(businessId)}`;

    const safeBusinessName = escapeHtml(business.name);
    const safeRoleName = escapeHtml(role.name);

    // Development-only recipient override for testing invitations.
    const invitationEmailRecipient =
        process.env.NODE_ENV === "development" &&
            process.env.EMAIL_TEST_RECIPIENT
            ? process.env.EMAIL_TEST_RECIPIENT.trim()
            : email;

    // Send the invitation email.
    console.log("Employee invitation delivery recipient:", invitationEmailRecipient);
    try {
        await sendEmail({
            to: invitationEmailRecipient,
            subject: `Invitation to join ${business.name} on BizPoint`,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; color: #222;">
                    <h2>You've been invited to BizPoint</h2>

                    <p>You have been invited to join
                    <strong>${safeBusinessName}</strong>
                    as a <strong>${safeRoleName}</strong>.</p>

                    <p>Accept this invitation using the button below:</p>

                    <p style="margin: 30px 0;">
                        <a
                            href="${invitationUrl}"
                            style="background: #0B0844; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px;"
                        >
                            Accept Invitation
                        </a>
                    </p>

                    <p>This invitation expires in 24 hours.</p>

                    <p>If you were not expecting this invitation,
                    you can safely ignore this email.</p>

                    <p>BizPoint Team</p>
                </div>
            `,
        });
    } catch {
        // Prevent an invitation from remaining usable when its email fails.
        await prisma.invitation.updateMany({
            where: {
                id: invitation.id,
                acceptedAt: null,
                revokedAt: null,
            },
            data: {
                revokedAt: new Date(),
            },
        });

        throw new Error(
            "Unable to send the employee invitation email. Please try again.",
        );
    }

    // Never return the raw invitation token.
    return {
        invitationId: invitation.id,
        email,
        role: {
            id: role.id,
            name: role.name,
        },
        expiresAt: invitation.expiresAt,
        status: "PENDING",
    };
}


// ==========================================
// EMPLOYEE INVITATION ERRORS
// ==========================================

export class EmployeeInvitationInvalidError extends Error {
    constructor() {
        super("This invitation is invalid, expired, or no longer available");
        this.name = "EmployeeInvitationInvalidError";
    }
}

export class EmployeeInvitationEmailMismatchError extends Error {
    constructor() {
        super("This invitation belongs to a different email address");
        this.name = "EmployeeInvitationEmailMismatchError";
    }
}

export class EmployeeAccountAlreadyExistsError extends Error {
    constructor() {
        super("An account with this email already exists. Please sign in to accept the invitation.");
        this.name = "EmployeeAccountAlreadyExistsError";
    }
}

export class EmployeeAccountSuspendedError extends Error {
    constructor() {
        super("Your BizPoint account is currently suspended");
        this.name = "EmployeeAccountSuspendedError";
    }
}

// ==========================================
// GET INVITATION DETAILS
// ==========================================

export async function getEmployeeInvitationDetails(token: string) {
    const tokenHash = hashInvitationToken(token);
    const now = new Date();

    const invitation = await prisma.invitation.findUnique({
        where: {
            tokenHash,
        },
        include: {
            business: {
                select: {
                    name: true,
                },
            },
            role: {
                select: {
                    name: true,
                },
            },
        },
    });

    if (
        !invitation ||
        invitation.acceptedAt ||
        invitation.revokedAt ||
        invitation.expiresAt <= now
    ) {
        throw new EmployeeInvitationInvalidError();
    }

    return {
        businessId: invitation.businessId,
        email: invitation.email,
        businessName: invitation.business.name,
        roleName: invitation.role.name,
        expiresAt: invitation.expiresAt,
    };
}

// ==========================================
// ACCEPT EMPLOYEE INVITATION
// ==========================================

export async function acceptEmployeeInvitation(
    input: AcceptEmployeeInvitationInput,
    actorUserId?: string,
) {
    const tokenHash = hashInvitationToken(input.token);
    const now = new Date();

    // Find and validate the invitation.
    const invitation = await prisma.invitation.findUnique({
        where: {
            tokenHash,
        },
        include: {
            business: {
                select: {
                    name: true,
                },
            },
            role: {
                select: {
                    id: true,
                    name: true,
                },
            },
        },
    });

    if (
        !invitation ||
        invitation.acceptedAt ||
        invitation.revokedAt ||
        invitation.expiresAt <= now
    ) {
        throw new EmployeeInvitationInvalidError();
    }

    let userId: string;
    let userEmail: string;
    let userFullName: string;
    let accessToken: string | null = null;

    // ==========================================
    // EXISTING ACCOUNT
    // ==========================================

    if (actorUserId) {
        const user = await prisma.user.findUnique({
            where: {
                id: actorUserId,
            },
            select: {
                id: true,
                email: true,
                fullName: true,
                status: true,
            },
        });

        if (!user) {
            throw new Error("Authenticated user not found");
        }

        if (user.status !== "ACTIVE") {
            throw new EmployeeAccountSuspendedError();
        }

        if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
            throw new EmployeeInvitationEmailMismatchError();
        }

        userId = user.id;
        userEmail = user.email;
        userFullName = user.fullName;
    } else {
        // ==========================================
        // NEW ACCOUNT
        // ==========================================

        if (!input.fullName || !input.password) {
            throw new Error("Full name and password are required");
        }

        const existingUser = await prisma.user.findUnique({
            where: {
                email: invitation.email,
            },
            select: {
                id: true,
            },
        });

        if (existingUser) {
            throw new EmployeeAccountAlreadyExistsError();
        }

        userEmail = invitation.email;
        userFullName = input.fullName;
        accessToken = randomBytes(32).toString("hex");
    }

    // Hash a new account password before entering the transaction.
    const passwordHash =
        !actorUserId && input.password
            ? await bcrypt.hash(input.password, 12)
            : undefined;

    const sessionTokenHash = accessToken
        ? hashInvitationToken(accessToken)
        : null;

    const sessionExpiresAt = new Date(
        Date.now() + SESSION_DURATION_MS,
    );

    // ==========================================
    // ATOMIC INVITATION ACCEPTANCE
    // ==========================================

    const result = await prisma.$transaction(async (tx) => {
        // Consume the invitation exactly once.
        const consumedInvitation = await tx.invitation.updateMany({
            where: {
                id: invitation.id,
                acceptedAt: null,
                revokedAt: null,
                expiresAt: {
                    gt: new Date(),
                },
            },
            data: {
                acceptedAt: new Date(),
            },
        });

        if (consumedInvitation.count !== 1) {
            throw new EmployeeInvitationInvalidError();
        }

        let acceptedUserId = userId;

        // Create the new global account when necessary.
        if (!actorUserId) {
            const newUser = await tx.user.create({
                data: {
                    email: userEmail,
                    fullName: userFullName,
                    passwordHash: passwordHash!,
                    status: "ACTIVE",
                },
                select: {
                    id: true,
                },
            });

            acceptedUserId = newUser.id;
        }

        // Defensively prevent duplicate business membership.

        // Check whether this user already has a membership in this business.
        const existingMembership = await tx.membership.findUnique({
            where: {
                businessId_userId: {
                    businessId: invitation.businessId,
                    userId: acceptedUserId,
                },
            },
            select: {
                id: true,
                roleId: true,
                status: true,
                joinedAt: true,
            },
        });

        let membership: {
            id: string;
            joinedAt: Date;
        };

        let isRehire = false;

        if (existingMembership) {
            // Only removed employees can rejoin through a fresh invitation.
            if (existingMembership.status !== "REMOVED") {
                throw new EmployeeInvitationConflictError(
                    `This user already has a ${existingMembership.status.toLowerCase()} membership in this business`,
                );
            }

            await assertBusinessStaffCapacity(tx, invitation.businessId);

            // Reactivate the existing membership without losing its history.
            const reactivatedMembership = await tx.membership.updateMany({
                where: {
                    id: existingMembership.id,
                    businessId: invitation.businessId,
                    userId: acceptedUserId,
                    status: "REMOVED",
                },
                data: {
                    roleId: invitation.roleId,
                    status: "ACTIVE",
                },
            });

            if (reactivatedMembership.count !== 1) {
                throw new EmployeeInvitationConflictError(
                    "This employee's membership changed during rehire. Please try again.",
                );
            }

            membership = {
                id: existingMembership.id,
                joinedAt: existingMembership.joinedAt,
            };

            isRehire = true;
        } else {
            await assertBusinessStaffCapacity(tx, invitation.businessId);

            // Create a membership for a first-time employee.
            const newMembership = await tx.membership.create({
                data: {
                    businessId: invitation.businessId,
                    userId: acceptedUserId,
                    roleId: invitation.roleId,
                    status: "ACTIVE",
                },
                select: {
                    id: true,
                    joinedAt: true,
                },
            });

            membership = newMembership;
        }


        // Create a session only for newly registered users.
        if (sessionTokenHash) {
            await tx.session.create({
                data: {
                    userId: acceptedUserId,
                    tokenHash: sessionTokenHash,
                    expiresAt: sessionExpiresAt,
                },
            });
        }


        // Record the invitation acceptance or employee rehire.
        await tx.auditLog.create({
            data: {
                businessId: invitation.businessId,
                actorUserId: acceptedUserId,
                action: isRehire
                    ? "EMPLOYEE_REHIRED"
                    : "EMPLOYEE_INVITATION_ACCEPTED",
                entityType: "MEMBERSHIP",
                entityId: membership.id,
                beforeJson: isRehire
                    ? {
                        status: "REMOVED",
                        roleId: existingMembership!.roleId,
                    }
                    : undefined,
                afterJson: {
                    email: userEmail,
                    fullName: userFullName,
                    roleId: invitation.roleId,
                    roleName: invitation.role.name,
                    status: "ACTIVE",
                    invitationId: invitation.id,
                },
            },
        });


        return {
            membershipId: membership.id,
            joinedAt: membership.joinedAt,
            userId: acceptedUserId,
        };
    });

    return {
        user: {
            id: result.userId,
            email: userEmail,
            fullName: userFullName,
        },
        business: {
            id: invitation.businessId,
            name: invitation.business.name,
        },
        membershipId: result.membershipId,
        role: {
            id: invitation.roleId,
            name: invitation.role.name,
        },
        joinedAt: result.joinedAt,
        accessToken,
        expiresAt: accessToken ? sessionExpiresAt : null,
    };
}


// ==========================================
// EMPLOYEE MEMBERSHIP STATUS ERRORS
// ==========================================

export class EmployeeMembershipNotFoundError extends Error {
    constructor() {
        super("Employee membership not found in this business");
        this.name = "EmployeeMembershipNotFoundError";
    }
}

export class EmployeeStatusConflictError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "EmployeeStatusConflictError";
    }
}

export class EmployeeOwnerProtectionError extends Error {
    constructor() {
        super("The business Owner's membership cannot be changed");
        this.name = "EmployeeOwnerProtectionError";
    }
}

export class EmployeeSelfActionError extends Error {
    constructor() {
        super("You cannot change your own employee membership status");
        this.name = "EmployeeSelfActionError";
    }
}

// ==========================================
// UPDATE EMPLOYEE MEMBERSHIP STATUS
// ==========================================

export async function updateEmployeeStatus(
    businessId: string,
    membershipId: string,
    actorUserId: string,
    input: UpdateEmployeeStatusInput,
) {
    return prisma.$transaction(async (tx) => {
        const membership = await tx.membership.findFirst({
            where: {
                id: membershipId,
                businessId,
            },
            include: {
                user: {
                    select: {
                        id: true,
                        fullName: true,
                        email: true,
                    },
                },
                role: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
        });

        if (!membership) {
            throw new EmployeeMembershipNotFoundError();
        }

        if (membership.role.name.toLowerCase() === "owner") {
            throw new EmployeeOwnerProtectionError();
        }

        if (membership.userId === actorUserId) {
            throw new EmployeeSelfActionError();
        }

        const currentStatus = membership.status;
        const newStatus = input.status;

        if (currentStatus === newStatus) {
            throw new EmployeeStatusConflictError(
                `Employee membership is already ${currentStatus}`,
            );
        }

        const allowedTransitions: Record<string, string[]> = {
            ACTIVE: ["SUSPENDED", "REMOVED"],
            SUSPENDED: ["ACTIVE", "REMOVED"],
            REMOVED: [],
        };

        if (!allowedTransitions[currentStatus].includes(newStatus)) {
            throw new EmployeeStatusConflictError(
                currentStatus === "REMOVED"
                    ? "Removed employees cannot be reactivated. Send a new invitation instead."
                    : `Cannot change employee status from ${currentStatus} to ${newStatus}`,
            );
        }

        if (currentStatus === "SUSPENDED" && newStatus === "ACTIVE") {
            await assertBusinessStaffCapacity(tx, businessId);
        }

        // Update only if the membership still has its original status.
        const updated = await tx.membership.updateMany({
            where: {
                id: membershipId,
                businessId,
                status: currentStatus,
            },
            data: {
                status: newStatus,
            },
        });

        if (updated.count !== 1) {
            throw new EmployeeStatusConflictError(
                "Employee membership changed during this operation. Please refresh and try again.",
            );
        }

        // Record the status change in the same transaction.
        await tx.auditLog.create({
            data: {
                businessId,
                actorUserId,
                action: `EMPLOYEE_${newStatus}`,
                entityType: "MEMBERSHIP",
                entityId: membershipId,
                beforeJson: {
                    status: currentStatus,
                    userId: membership.userId,
                    email: membership.user.email,
                    roleId: membership.roleId,
                    roleName: membership.role.name,
                },
                afterJson: {
                    status: newStatus,
                    userId: membership.userId,
                    email: membership.user.email,
                    roleId: membership.roleId,
                    roleName: membership.role.name,
                },
            },
        });

        return {
            membershipId: membership.id,
            userId: membership.user.id,
            name: membership.user.fullName,
            email: membership.user.email,
            role: {
                id: membership.role.id,
                name: membership.role.name,
            },
            previousStatus: currentStatus,
            status: newStatus,
        };
    });
}


