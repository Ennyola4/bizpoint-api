
import type { RequestHandler } from "express";
import prisma from "../config/prisma.js";

type PlanFeature =
    | "priceGuardEnabled"
    | "customerCreditEnabled"
    | "reportExportEnabled"
    | "advancedReportsEnabled"
    | "earlyAccessEnabled";

export function requireFeature(
    feature: PlanFeature,
    featureName: string,
): RequestHandler {
    return async (req, res, next) => {
        try {
            if (!req.businessContext) {
                return res.status(403).json({
                    success: false,
                    message: "Business access has not been verified",
                });
            }

            const business = await prisma.business.findUnique({
                where: {
                    id: req.businessContext.businessId,
                },
                select: {
                    account: {
                        select: {
                            subscription: {
                                select: {
                                    status: true,
                                    gracePeriodEndsAt: true,
                                    plan: {
                                        select: {
                                            priceGuardEnabled: true,
                                            customerCreditEnabled: true,
                                            reportExportEnabled: true,
                                            advancedReportsEnabled: true,
                                            earlyAccessEnabled: true,
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            });

            const subscription = business?.account.subscription;

            const hasActiveAccess =
                subscription?.status === "ACTIVE" ||
                subscription?.status === "TRIALING" ||
                (
                    subscription?.status === "PAST_DUE" &&
                    subscription.gracePeriodEndsAt !== null &&
                    subscription.gracePeriodEndsAt !== undefined &&
                    subscription.gracePeriodEndsAt > new Date()
                );

            const enabled =
                hasActiveAccess &&
                (subscription?.plan[feature] ?? false);

            if (!enabled) {
                return res.status(403).json({
                    success: false,
                    message: `${featureName} is not available on your current plan. Please upgrade your subscription to unlock this feature.`,
                });
            }

            next();
        } catch (error) {
            next(error);
        }
    };
}
