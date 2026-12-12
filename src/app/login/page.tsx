"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
    const router = useRouter();
    const [name, setName] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            const res = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, password }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Sign-in failed");
            }

            if (data.user.role === "DELIVERY") {
                router.push("/delivery");
            } else {
                router.push("/admin");
            }
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Sign-in failed");
        } finally {
            setLoading(false);
        }
    }

    return (
        <main className="min-h-screen bg-stone-100 flex items-center justify-center px-4">
            <div className="w-full max-w-sm bg-white rounded-xl border border-stone-300 p-6 shadow-sm space-y-5">
                <div>
                    <h1 className="text-xl font-bold text-stone-950">Cement Craft OMS</h1>
                    <p className="text-xs text-stone-600 mt-1">
                        Sign in for Admin, Staff, or Delivery access
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label
                            htmlFor="login-username"
                            className="block text-xs font-semibold text-stone-800 mb-1"
                        >
                            User Name
                        </label>
                        <input
                            id="login-username"
                            type="text"
                            required
                            autoComplete="username"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Enter your user name"
                            className="w-full rounded-lg border-2 border-stone-400 bg-white px-3 py-2 text-sm font-medium text-stone-950 placeholder:text-stone-500 focus:border-stone-950 focus:outline-none"
                        />
                    </div>

                    <div>
                        <label
                            htmlFor="login-password"
                            className="block text-xs font-semibold text-stone-800 mb-1"
                        >
                            Password
                        </label>
                        <input
                            id="login-password"
                            type="password"
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            className="w-full rounded-lg border-2 border-stone-400 bg-white px-3 py-2 text-sm font-medium text-stone-950 placeholder:text-stone-500 focus:border-stone-950 focus:outline-none"
                        />
                    </div>

                    {error && <p className="text-xs text-red-600 font-semibold">{error}</p>}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-stone-900 hover:bg-stone-800 disabled:bg-stone-400 text-white font-semibold py-2.5 rounded-lg text-sm transition"
                    >
                        {loading ? "Signing in..." : "Sign In"}
                    </button>
                </form>
            </div>
        </main>
    );
}