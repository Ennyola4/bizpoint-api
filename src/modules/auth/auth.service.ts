
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import prisma from "../../config/prisma.js";
import { SESSION_DURATION_MS } from "../../config/session.js";
import type { LoginInput } from "./auth.validator.js";

export async function loginUser(input: LoginInput) {
  // 1. Find user by email
  const user = await prisma.user.findUnique({
    where: {
      email: input.email,
    },
  });

  // Use a generic error to avoid revealing registered emails
  if (!user) {
    throw new Error("Invalid email or password");
  }

  // 2. Verify password
  const passwordMatches = await bcrypt.compare(
    input.password,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new Error("Invalid email or password");
  }

  // 3. Check account status
  if (user.status !== "ACTIVE") {
    throw new Error("Your account is currently suspended");
  }

  // 4. Generate a secure session token
  const rawToken = randomBytes(32).toString("hex");

  // 5. Hash the token before storing it
  const tokenHash = createHash("sha256")
    .update(rawToken)
    .digest("hex");

  // 6. Set session expiration
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  // 7. Create database session
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
    },
  });

  // 8. Return user details and raw token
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



export async function logoutUser(rawToken: string) {
  const tokenHash = createHash("sha256")
    .update(rawToken)
    .digest("hex");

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

