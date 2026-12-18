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

            const enabled =
                business?.account.subscription?.plan[feature] ?? false;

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