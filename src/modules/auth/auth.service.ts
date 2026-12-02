
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import prisma from "../../config/prisma.js";
import { SESSION_DURATION_MS } from "../../config/session.js";
import { sendEmail } from "../../services/email.service.js";
import type {
  LoginInput,
  ForgotPasswordInput,
  ResetPasswordInput,
} from "./auth.validator.js";

// ==========================================
// CONSTANTS
// ==========================================

const PASSWORD_RESET_DURATION_MS = 5 * 60 * 1000;

// ==========================================
// TOKEN HASHING
// ==========================================

function hashToken(token: string) {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}

// ==========================================
// LOGIN
// ==========================================

export async function loginUser(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: {
      email: input.email,
    },
  });

  if (!user) {
    throw new Error("Invalid email or password");
  }

  const passwordMatches = await bcrypt.compare(
    input.password,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new Error("Invalid email or password");
  }

  if (user.status !== "ACTIVE") {
    throw new Error("Your account is currently suspended");
  }

  const rawToken = randomBytes(32).toString("hex");

  const tokenHash = hashToken(rawToken);

  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
    },
  });

  return {
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
    },
    accessToken: rawToken,
    expiresAt,
  };
}

// ==========================================
// LOGOUT
// ==========================================

export async function logoutUser(rawToken: string) {
  const tokenHash = hashToken(rawToken);

  await prisma.session.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

// ==========================================
// FORGOT PASSWORD
// ==========================================

export async function forgotPasswordUser(
  input: ForgotPasswordInput,
) {
  const user = await prisma.user.findUnique({
    where: {
      email: input.email,
    },
  });

  // Do not reveal whether an email exists.
  if (!user || user.status !== "ACTIVE") {
    return;
  }

  // Invalidate previous unused reset tokens.
  await prisma.passwordResetToken.updateMany({
    where: {
      userId: user.id,
      usedAt: null,
    },
    data: {
      usedAt: new Date(),
    },
  });

  // Generate a secure reset token.
  const rawToken = randomBytes(32).toString("hex");

  const tokenHash = hashToken(rawToken);

  const expiresAt = new Date(
    Date.now() + PASSWORD_RESET_DURATION_MS,
  );

  // Store only the hashed token.
  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
    },
  });

  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    throw new Error("FRONTEND_URL is not configured");
  }

  const resetLink = new URL(
    "/reset-password",
    frontendUrl,
  );

  resetLink.searchParams.set("token", rawToken);

  await sendEmail({
    to: user.email,
    subject: "Reset your BizPoint password",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px;">
        <h2>Reset your BizPoint password</h2>

        <p>Hello ${escapeHtml(user.fullName)},</p>

        <p>
          We received a request to reset your BizPoint account password.
          Click the button below to choose a new password.
        </p>

        <p style="margin: 30px 0;">
          <a
            href="${escapeHtml(resetLink.toString())}"
            style="background: #0B0844; color: white; padding: 14px 24px; text-decoration: none; border-radius: 6px;"
          >
            Reset Password
          </a>
        </p>

        <p>This link expires in 5 minutes.</p>

        <p>
          If you did not request this reset, you can safely ignore this email.
        </p>

        <p>Regards,<br />BizPoint Team</p>
      </div>
    `,
  });
}

// ==========================================
// HTML ESCAPING
// ==========================================

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character] ?? character;
  });
}

// ==========================================
// RESET PASSWORD
// ==========================================

export async function resetPasswordUser(
  input: ResetPasswordInput,
) {
  const tokenHash = hashToken(input.token);

  const resetToken = await prisma.passwordResetToken.findUnique({
    where: {
      tokenHash,
    },
  });

  if (
    !resetToken ||
    resetToken.usedAt ||
    resetToken.expiresAt <= new Date()
  ) {
    throw new Error("Invalid or expired password reset link");
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  // Update password, consume token, and revoke sessions atomically.
  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: resetToken.id,
        usedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      data: {
        usedAt: new Date(),
      },
    });

    if (consumed.count !== 1) {
      throw new Error("Invalid or expired password reset link");
    }

    await tx.user.update({
      where: {
        id: resetToken.userId,
      },
      data: {
        passwordHash,
      },
    });

    await tx.session.updateMany({
      where: {
        userId: resetToken.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    // Invalidate all other outstanding reset tokens.
    await tx.passwordResetToken.updateMany({
      where: {
        userId: resetToken.userId,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });
  });
}
