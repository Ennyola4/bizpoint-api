import {
    createCipheriv,
    createDecipheriv,
    randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";

function getEncryptionKey(): Buffer {
    const value = process.env.BILLING_ENCRYPTION_KEY;

    if (!value || !/^[a-f0-9]{64}$/i.test(value)) {
        throw new Error(
            "Billing encryption is not configured correctly.",
        );
    }

    return Buffer.from(value, "hex");
}

export function encryptAuthorizationCode(authorizationCode: string) {
    if (!authorizationCode) {
        throw new Error("Authorization code cannot be empty.");
    }

    const iv = randomBytes(12);
    const cipher = createCipheriv(
        ALGORITHM,
        getEncryptionKey(),
        iv,
    );

    const encrypted = Buffer.concat([
        cipher.update(authorizationCode, "utf8"),
        cipher.final(),
    ]);

    return {
        encrypted: encrypted.toString("base64"),
        iv: iv.toString("base64"),
        tag: cipher.getAuthTag().toString("base64"),
    };
}

export function decryptAuthorizationCode(input: {
    encrypted: string;
    iv: string;
    tag: string;
}): string {
    const decipher = createDecipheriv(
        ALGORITHM,
        getEncryptionKey(),
        Buffer.from(input.iv, "base64"),
    );

    decipher.setAuthTag(Buffer.from(input.tag, "base64"));

    const decrypted = Buffer.concat([
        decipher.update(
            Buffer.from(input.encrypted, "base64"),
        ),
        decipher.final(),
    ]);

    return decrypted.toString("utf8");
}
