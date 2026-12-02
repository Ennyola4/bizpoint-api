
import type { RequestHandler } from "express";
import prisma from "../config/prisma.js";

export function requirePermission(
  permissionCode: string,
): RequestHandler {
  return async (req, res, next) => {
    try {
      // Ensure the user is authenticated
      if (!req.authUser) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      // Ensure business membership has been verified
      if (!req.businessContext) {
        return res.status(403).json({
          success: false,
          message: "Business access has not been verified",
        });
      }

      // Check whether the user's role has the required permission
      const permission = await prisma.rolePermission.findFirst({
        where: {
          roleId: req.businessContext.roleId,
          permission: {
            code: permissionCode,
          },
        },
        select: {
          permissionId: true,
        },
      });

      if (!permission) {
        return res.status(403).json({
          success: false,
          message: `You do not have permission to perform this action: ${permissionCode}`,
        });
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
