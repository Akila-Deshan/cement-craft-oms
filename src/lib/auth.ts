import { cookies } from "next/headers";
import jwt from "jsonwebtoken";

export type UserRole = "ADMIN" | "STAFF" | "DELIVERY";

export interface SessionUser {
    id: number;
    name: string;
    phone: string;
    role: UserRole;
}

const COOKIE_NAME = "cc_oms_session";

function getJwtSecret(): string {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("JWT_SECRET is not configured in .env.local");
    }
    return secret;
}

export function signSessionToken(user: SessionUser): string {
    return jwt.sign(user, getJwtSecret(), { expiresIn: "7d" });
}

export function verifySessionToken(token: string): SessionUser | null {
    try {
        const decoded = jwt.verify(token, getJwtSecret()) as SessionUser;
        if (!decoded || !decoded.id || !decoded.role) return null;
        return decoded;
    } catch {
        return null;
    }
}

export async function getCurrentUser(): Promise<SessionUser | null> {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return null;
    return verifySessionToken(token);
}

export { COOKIE_NAME };