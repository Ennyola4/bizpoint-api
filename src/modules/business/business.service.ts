
import bcrypt from "bcryptjs";
import { randomBytes, createHash } from "node:crypto";
import prisma from "../../config/prisma.js";
import { SESSION_DURATION_MS } from "../../config/session.js";
import { createDefaultBusinessRoles } from "../../services/business-role.service.js";
import {
  RegisterBusinessInput,
  CreateAdditionalBusinessInput,
  UpdateBusinessSettingsInput,
} from "./business.validator.js";

import { Prisma } from "../../../generated/prisma/client.js";

export async function registerBusiness(input: RegisterBusinessInput) {
  const existingUser = await prisma.user.findUnique({
    where: {
      email: input.email,
    },
  });

  if (existingUser) {
    throw new Error("An account with this email already exists");
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256")
    .update(rawToken)
    .digest("hex");

  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  const result = await prisma.$transaction(async (tx) => {
    // 1. Create user
    const user = await tx.user.create({
      data: {
        fullName: input.fullName,
        email: input.email,
        passwordHash,
        phone: input.phone,
      },
    });

    // 2. Create the account owned by the original registrant.
    const account = await tx.account.create({
      data: {
        ownerUserId: user.id,
      },
    });

    // 3. Create the Account's default Free subscription.
    const freePlan = await tx.plan.findUnique({
      where: {
        code: "FREE",
      },
    });

    if (!freePlan) {
      throw new Error("Free subscription plan not found");
    }

    await tx.subscription.create({
      data: {
        accountId: account.id,
        planId: freePlan.id,
      },
    });

    // 4. Create the business under the new account.
    const business = await tx.business.create({
      data: {
        accountId: account.id,
        name: input.businessName,
        type: input.businessType,
        ownerName: input.fullName,
        phone: input.businessPhone,
        address: input.address,
        state: input.state,
      },
    });

    // 3. Create default roles and permissions
    const roles = await createDefaultBusinessRoles(tx, business.id);

    // 4. Find Owner role
    const ownerRole = roles.find((role) => role.name === "Owner");

    if (!ownerRole) {
      throw new Error("Owner role could not be created");
    }

    // 5. Create Owner membership
    const membership = await tx.membership.create({
      data: {
        userId: user.id,
        businessId: business.id,
        roleId: ownerRole.id,
      },
    });

    // 6. Create session
    const session = await tx.session.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    // 7. Record business creation
    await tx.auditLog.create({
      data: {
        businessId: business.id,
        actorUserId: user.id,
        action: "BUSINESS_REGISTERED",
        entityType: "Business",
        entityId: business.id,
        afterJson: {
          name: business.name,
          owner: user.fullName,
        },
      },
    });

    return {
      user,
      business,
      membership,
      session,
    };
  });

  return {
    user: {
      id: result.user.id,
      fullName: result.user.fullName,
      email: result.user.email,
    },
    business: result.business,
    membership: result.membership,
    accessToken: rawToken,
    expiresAt,
  };
}



export async function getUserBusinesses(userId: string) {
  const memberships = await prisma.membership.findMany({
    where: {
      userId,
      status: "ACTIVE",
      business: {
        status: "ACTIVE",
      },
    },
    include: {
      business: true,
      role: {
        include: {
          permissions: {
            include: {
              permission: true,
            },
          },
        },
      },
    },
    orderBy: {
      joinedAt: "asc",
    },
  });

  return memberships.map((membership) => ({
    membershipId: membership.id,

    business: membership.business,

    role: {
      id: membership.role.id,
      name: membership.role.name,
      description: membership.role.description,
    },

    permissions: membership.role.permissions.map(
      (rolePermission) => rolePermission.permission.code,
    ),
  }));
}


export async function getBusinessSettings(businessId: string) {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      id: true,
      name: true,
      phone: true,
      address: true,
      currency: true,
      timezone: true,
      receiptFooter: true,
      defaultLowStockLevel: true,
      allowSalesWhenStockIsZero: true,
      dailySummaryEnabled: true,
      lowStockAlertsEnabled: true,
    },
  });

  if (!business) {
    throw new Error("Business not found");
  }

  return business;
}

export async function updateBusinessSettings(
  businessId: string,
  actorUserId: string,
  input: UpdateBusinessSettingsInput,
) {
  return prisma.$transaction(async (tx) => {
    const business = await tx.business.findUnique({
      where: { id: businessId },
      select: {
        id: true,
        name: true,
        phone: true,
        address: true,
        receiptFooter: true,
        defaultLowStockLevel: true,
        allowSalesWhenStockIsZero: true,
        dailySummaryEnabled: true,
        lowStockAlertsEnabled: true,
      },
    });

    if (!business) {
      throw new Error("Business not found");
    }

    const updatedBusiness = await tx.business.update({
      where: { id: businessId },
      data: input,
      select: {
        id: true,
        name: true,
        phone: true,
        address: true,
        currency: true,
        timezone: true,
        receiptFooter: true,
        defaultLowStockLevel: true,
        allowSalesWhenStockIsZero: true,
        dailySummaryEnabled: true,
        lowStockAlertsEnabled: true,
      },
    });

    const changedFields = Object.keys(input) as Array<
      keyof UpdateBusinessSettingsInput
    >;

    const beforeJson = Object.fromEntries(
      changedFields.map((field) => [field, business[field]]),
    ) as Prisma.InputJsonObject;

    const afterJson = Object.fromEntries(
      changedFields.map((field) => [field, updatedBusiness[field]]),
    ) as Prisma.InputJsonObject;

    await tx.auditLog.create({
      data: {
        businessId,
        actorUserId,
        action: "BUSINESS_SETTINGS_UPDATED",
        entityType: "Business",
        entityId: businessId,
        beforeJson,
        afterJson,
      },
    });

    return updatedBusiness;
  });
}

export class BusinessLocationLimitError extends Error {
  constructor(limit: number, planName: string) {
    super(
      `This account has reached its ${limit}-location limit on the ${planName} plan. Upgrade your subscription to create another business.`,
    );
    this.name = "BusinessLocationLimitError";
  }
}

export async function createAdditionalBusiness(
  userId: string,
  input: CreateAdditionalBusinessInput,
) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          // Confirm the user owns at least one active business.
          const existingOwnership = await tx.membership.findFirst({
            where: {
              userId,
              status: "ACTIVE",
              role: {
                name: "Owner",
              },
              business: {
                status: "ACTIVE",
              },
            },
            select: {
              id: true,
            },
          });

          if (!existingOwnership) {
            throw new Error(
              "Only an existing business Owner can create another business",
            );
          }

          // Retrieve the authenticated user's details.
          const user = await tx.user.findUnique({
            where: { id: userId },
            select: {
              id: true,
              fullName: true,
            },
          });

          if (!user) {
            throw new Error("User not found");
          }

          // Reuse the user's Account, or create a separate one.
          const account = await tx.account.upsert({
            where: {
              ownerUserId: userId,
            },
            create: {
              ownerUserId: userId,
            },
            update: {},
          });

          // Retrieve the Account subscription.
          let subscription = await tx.subscription.findUnique({
            where: {
              accountId: account.id,
            },
            include: {
              plan: true,
            },
          });

          // New Accounts must start on the Free plan.
          if (!subscription) {
            const freePlan = await tx.plan.findUnique({
              where: {
                code: "FREE",
              },
            });

            if (!freePlan) {
              throw new Error("Free subscription plan not found");
            }

            subscription = await tx.subscription.create({
              data: {
                accountId: account.id,
                planId: freePlan.id,
              },
              include: {
                plan: true,
              },
            });
          }

          // Enforce the Account-wide location allowance.
          const locationCount = await tx.business.count({
            where: {
              accountId: account.id,
            },
          });

          const locationLimit = subscription.plan.locationLimit;

          if (
            locationLimit !== null &&
            locationCount >= locationLimit
          ) {
            throw new BusinessLocationLimitError(
              locationLimit,
              subscription.plan.name,
            );
          }

          // Create the new business under the correct Account.
          const business = await tx.business.create({
            data: {
              accountId: account.id,
              name: input.businessName,
              type: input.businessType,
              ownerName: user.fullName,
              phone: input.businessPhone,
              address: input.address,
              state: input.state,
            },
          });

          // Create default roles and permissions.
          const roles = await createDefaultBusinessRoles(tx, business.id);

          const ownerRole = roles.find(
            (role) => role.name === "Owner",
          );

          if (!ownerRole) {
            throw new Error("Owner role could not be created");
          }

          // Add the existing user as Owner of the new business.
          const membership = await tx.membership.create({
            data: {
              userId,
              businessId: business.id,
              roleId: ownerRole.id,
            },
          });

          // Record the creation in the audit log.
          await tx.auditLog.create({
            data: {
              businessId: business.id,
              actorUserId: userId,
              action: "BUSINESS_CREATED",
              entityType: "Business",
              entityId: business.id,
              afterJson: {
                name: business.name,
                owner: user.fullName,
              },
            },
          });

          return {
            business,
            membership,
          };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error: unknown) {
      const isTransactionConflict =
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2034";

      if (isTransactionConflict && attempt < 3) {
        continue;
      }

      throw error;
    }
  }

  throw new Error(
    "Business creation could not be completed. Please try again.",
  );
}