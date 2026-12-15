
import { RequestHandler } from "express";
import { createHash } from "node:crypto";
import prisma from "../config/prisma.js";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from "../config/session.js";

export const requireAuth: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];

    if (!token || typeof token !== "string") {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    // Hash the received token
    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    // Find the matching session
    const session = await prisma.session.findUnique({
      where: {
        tokenHash,
      },
      include: {
        user: true,
      },
    });

    // Validate session
    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date() ||
      session.user.status !== "ACTIVE"
    ) {
      res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());

      return res.status(401).json({
        success: false,
        message: "Session is invalid or has expired",
      });
    }

    const now = new Date();
    const renewal = await prisma.session.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      data: {
        expiresAt: new Date(now.getTime() + SESSION_DURATION_MS),
      },
    });

    if (renewal.count !== 1) {
      res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());

      return res.status(401).json({
        success: false,
        message: "Session is invalid or has expired",
      });
    }

    // Update account-wide last activity at most once every 5 minutes
    const lastActivityThreshold = new Date(
      now.getTime() - 5 * 60 * 1000,
    );

    await prisma.user.updateMany({
      where: {
        id: session.user.id,
        OR: [
          { lastActiveAt: null },
          { lastActiveAt: { lt: lastActivityThreshold } },
        ],
      },
      data: {
        lastActiveAt: now,
      },
    });

    res.cookie(SESSION_COOKIE_NAME, token, {
      ...getSessionCookieOptions(),
      maxAge: SESSION_DURATION_MS,
    });

    // Attach authenticated user to the request
    req.authUser = {
      id: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
    };

    next();
  } catch (error) {
    next(error);
  }
};
