import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { pool } from "@/lib/db";
import { COOKIE_NAME, signSessionToken, UserRole } from "@/lib/auth";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const name = String(body.name ?? "").trim();
        const password = String(body.password ?? "");

        if (!name || !password) {
            return NextResponse.json(
                { error: "User name and password are required." },
                { status: 400 }
            );
        }

        const res = await pool.query(
            `SELECT id, name, phone, password_hash, role, is_active
       FROM users
       WHERE LOWER(name) = LOWER($1)
       LIMIT 1`,
            [name]
        );

        const user = res.rows[0];
        if (!user || !user.is_active) {
            return NextResponse.json(
                { error: "Invalid credentials." },
                { status: 401 }
            );
        }

        const passwordMatch = await bcrypt.compare(password, user.password_hash);
        if (!passwordMatch) {
            return NextResponse.json(
                { error: "Invalid credentials." },
                { status: 401 }
            );
        }

        const sessionUser = {
            id: Number(user.id),
            name: String(user.name),
            phone: String(user.phone),
            role: user.role as UserRole,
        };

        const token = signSessionToken(sessionUser);
        const response = NextResponse.json({ user: sessionUser });

        response.cookies.set(COOKIE_NAME, token, {
            httpOnly: true,
            sameSite: "lax",
            path: "/",
            maxAge: 60 * 60 * 24 * 7,
            secure: process.env.NODE_ENV === "production",
        });

        return response;
    } catch (error) {
        console.error("POST /api/auth/login error:", error);
        return NextResponse.json(
            { error: "Login failed." },
            { status: 500 }
        );
    }
}