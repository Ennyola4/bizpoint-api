
import type { RequestHandler } from "express";
import prisma from "../config/prisma.js";


export const requireBusinessMembership: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        // Ensure the user is authenticated
        if (!req.authUser) {
            return res.status(401).json({
                success: false,
                message: "Authentication required",
            });
        }

        // Read the business ID from the URL
        const businessId = req.params.businessId;

        if (typeof businessId !== "string" || !businessId.trim()) {
            return res.status(400).json({
                success: false,
                message: "A valid Business ID is required",
            });
        }

        if (!businessId) {
            return res.status(400).json({
                success: false,
                message: "Business ID is required",
            });
        }

        // Verify that the user has an active membership
        // in the requested active business
        const membership = await prisma.membership.findFirst({
            where: {
                businessId,
                userId: req.authUser.id,
                status: "ACTIVE",
                business: {
                    status: "ACTIVE",
                },
            },
            include: {
                business: {
                    select: {
                        id: true,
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

        if (!membership) {
            return res.status(403).json({
                success: false,
                message: "You do not have access to this business",
            });
        }

        // Attach verified business context to the request
        req.businessContext = {
            businessId: membership.business.id,
            businessName: membership.business.name,
            membershipId: membership.id,
            roleId: membership.role.id,
            roleName: membership.role.name,
        };

        next();
    } catch (error) {
        next(error);
    }
};
