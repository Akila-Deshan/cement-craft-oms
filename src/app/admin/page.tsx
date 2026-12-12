"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const STATUS_OPTIONS = [
    "New",
    "Review",
    "Confirmed",
    "Preparing",
    "Ready",
    "Delivered",
    "Closed",
    "Cancelled",
] as const;

interface OrderItemRow {
    id: number;
    product_name: string;
    selected_size: string | null;
    selected_colour: string | null;
    selected_design: string | null;
    quantity: number;
    unit_price_snapshot: string | number;
    line_total: string | number;
}

interface PaymentRow {
    id: number;
    amount: string | number;
    payment_method: "CASH" | "BANK_TRANSFER";
    reference_note: string | null;
    paid_at: string;
}

interface ManagedOrder {
    id: number;
    order_number: string;
    customer_name: string;
    whatsapp_number: string;
    delivery_address: string;
    district: string | null;
    area: string | null;
    subtotal: number;
    delivery_charge: number;
    final_total: number;
    paid_amount: number;
    balance_due: number;
    status: string;
    delivery_date: string | null;
    delivery_person_id: number | null;
    delivery_person_name: string | null;
    notes: string | null;
    created_at: string;
    items: OrderItemRow[];
    payments: PaymentRow[];
}

interface SummaryData {
    todayOrdersCount: number;
    todayOrdersValue: number;
    todayPaymentsCollected: number;
    completedOrdersCount: number;
    totalRemainingBalance: number;
}

interface RiderOption {
    id: number;
    name: string;
    phone: string;
}

function formatWaPhone(raw: string): string {
    const digits = raw.replace(/\D/g, "");
    if (digits.startsWith("0") && digits.length === 10) {
        return `94${digits.slice(1)}`;
    }
    return digits;
}

export default function AdminDashboardPage() {
    const router = useRouter();
    const [user, setUser] = useState<{ name: string; role: "ADMIN" | "STAFF" } | null>(null);
    const [summary, setSummary] = useState<SummaryData>({
        todayOrdersCount: 0,
        todayOrdersValue: 0,
        todayPaymentsCollected: 0,
        completedOrdersCount: 0,
        totalRemainingBalance: 0,
    });
    const [orders, setOrders] = useState<ManagedOrder[]>([]);
    const [riders, setRiders] = useState<RiderOption[]>([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState<string | null>(null);

    // Draft inputs per order ID
    const [chargeDrafts, setChargeDrafts] = useState<Record<number, string>>({});
    const [dateDrafts, setDateDrafts] = useState<Record<number, string>>({});
    const [riderDrafts, setRiderDrafts] = useState<Record<number, string>>({});
    const [payAmountDrafts, setPayAmountDrafts] = useState<Record<number, string>>({});
    const [payMethodDrafts, setPayMethodDrafts] = useState<
        Record<number, "CASH" | "BANK_TRANSFER">
    >({});
    const [payNoteDrafts, setPayNoteDrafts] = useState<Record<number, string>>({});

    const loadDashboard = useCallback(
        async (searchQuery: string) => {
            try {
                setLoading(true);
                const res = await fetch(
                    `/api/orders/manage?search=${encodeURIComponent(searchQuery)}`
                );
                if (res.status === 401) {
                    router.push("/login");
                    return;
                }
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Failed to load dashboard");

                setUser(data.user);
                setSummary(data.summary);
                setRiders(data.deliveryRiders ?? []);

                const list: ManagedOrder[] = data.orders ?? [];
                setOrders(list);

                const nextCharges: Record<number, string> = {};
                const nextDates: Record<number, string> = {};
                const nextRiders: Record<number, string> = {};
                const nextMethods: Record<number, "CASH" | "BANK_TRANSFER"> = {};

                for (const o of list) {
                    nextCharges[o.id] = String(o.delivery_charge ?? 0);
                    nextDates[o.id] = o.delivery_date ? String(o.delivery_date).slice(0, 10) : "";
                    nextRiders[o.id] = o.delivery_person_id ? String(o.delivery_person_id) : "";
                    nextMethods[o.id] = "BANK_TRANSFER";
                }

                setChargeDrafts(nextCharges);
                setDateDrafts(nextDates);
                setRiderDrafts(nextRiders);
                setPayMethodDrafts((prev) => ({ ...nextMethods, ...prev }));
            } catch (err: unknown) {
                setMessage(err instanceof Error ? err.message : "Error loading orders");
            } finally {
                setLoading(false);
            }
        },
        [router]
    );

    useEffect(() => {
        loadDashboard(search);
    }, [loadDashboard, search]);

    async function handleUpdateOrder(orderId: number, patchPayload: Record<string, unknown>) {
        setMessage(null);
        const res = await fetch(`/api/orders/${orderId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patchPayload),
        });
        const data = await res.json();
        if (!res.ok) {
            setMessage(data.error || "Could not update order");
            return;
        }
        setMessage(`Order updated successfully.`);
        await loadDashboard(search);
    }

    async function handleAddPayment(orderId: number) {
        setMessage(null);
        const amount = Number(payAmountDrafts[orderId]);
        const paymentMethod = payMethodDrafts[orderId] ?? "BANK_TRANSFER";
        const referenceNote = payNoteDrafts[orderId] ?? "";

        const res = await fetch(`/api/orders/${orderId}/payments`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                amount,
                payment_method: paymentMethod,
                reference_note: referenceNote,
            }),
        });
        const data = await res.json();
        if (!res.ok) {
            setMessage(data.error || "Could not record payment");
            return;
        }
        setPayAmountDrafts((prev) => ({ ...prev, [orderId]: "" }));
        setPayNoteDrafts((prev) => ({ ...prev, [orderId]: "" }));
        setMessage("Payment recorded.");
        await loadDashboard(search);
    }

    async function handleLogout() {
        await fetch("/api/auth/logout", { method: "POST" });
        router.push("/login");
    }

    function buildCustomerConfirmWaUrl(order: ManagedOrder): string {
        const phone = formatWaPhone(order.whatsapp_number);
        const text = [
            `Hello ${order.customer_name},`,
            `Your *Cement Craft* order *${order.order_number}* has been reviewed.`,
            `Item Subtotal: Rs. ${order.subtotal.toFixed(2)}`,
            `Delivery Charge: Rs. ${order.delivery_charge.toFixed(2)}`,
            `*Final Total: Rs. ${order.final_total.toFixed(2)}*`,
            `Paid So Far: Rs. ${order.paid_amount.toFixed(2)} | Balance: Rs. ${order.balance_due.toFixed(2)}`,
            `Status: ${order.status}`,
        ].join("\n");
        return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
    }

    return (
        <main className="min-h-screen bg-stone-100 text-stone-900 pb-16">
            <header className="bg-stone-900 text-white px-4 py-4">
                <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-lg font-bold">Cement Craft OMS — Operations</h1>
                        <p className="text-xs text-stone-300">
                            {user ? `${user.name} (${user.role})` : "Loading session..."}
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <a
                            href="/"
                            target="_blank"
                            className="text-xs bg-stone-800 hover:bg-stone-700 px-3 py-1.5 rounded-lg"
                        >
                            Customer Page
                        </a>
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="text-xs bg-red-600 hover:bg-red-700 px-3 py-1.5 rounded-lg"
                        >
                            Logout
                        </button>
                    </div>
                </div>
            </header>

            <div className="max-w-6xl mx-auto px-4 mt-6 space-y-6">
                {/* Daily Summary Cards */}
                <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="bg-white rounded-xl p-4 border border-stone-200">
                        <p className="text-xs text-stone-500">Today&apos;s Orders</p>
                        <p className="text-xl font-bold mt-1">{summary.todayOrdersCount}</p>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-stone-200">
                        <p className="text-xs text-stone-500">Today&apos;s Order Value</p>
                        <p className="text-xl font-bold mt-1">
                            Rs. {summary.todayOrdersValue.toFixed(2)}
                        </p>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-stone-200">
                        <p className="text-xs text-stone-500">Received Today</p>
                        <p className="text-xl font-bold mt-1 text-emerald-700">
                            Rs. {summary.todayPaymentsCollected.toFixed(2)}
                        </p>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-stone-200">
                        <p className="text-xs text-stone-500">Completed Orders</p>
                        <p className="text-xl font-bold mt-1">{summary.completedOrdersCount}</p>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-stone-200 col-span-2 lg:col-span-1">
                        <p className="text-xs text-stone-500">Remaining Balance</p>
                        <p className="text-xl font-bold mt-1 text-amber-700">
                            Rs. {summary.totalRemainingBalance.toFixed(2)}
                        </p>
                    </div>
                </section>

                {/* Search & Feedback */}
                <section className="bg-white rounded-xl p-4 border border-stone-200 flex flex-wrap items-center justify-between gap-3">
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search order #, customer name, WhatsApp, district or area..."
                        className="w-full sm:w-96 rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    {message && (
                        <span className="text-xs font-medium text-emerald-700">{message}</span>
                    )}
                </section>

                {/* Orders List */}
                {loading ? (
                    <p className="text-sm text-stone-500">Loading orders...</p>
                ) : orders.length === 0 ? (
                    <div className="bg-white rounded-xl p-6 text-sm text-stone-500 border border-stone-200">
                        No matching orders found.
                    </div>
                ) : (
                    <section className="space-y-4">
                        {orders.map((order) => (
                            <div
                                key={order.id}
                                className="bg-white rounded-xl border border-stone-200 p-4 sm:p-5 shadow-sm space-y-4"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3">
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-base">
                        {order.order_number}
                      </span>
                                            <span className="text-xs px-2.5 py-0.5 rounded-full bg-stone-200 font-medium">
                        {order.status}
                      </span>
                                        </div>
                                        <p className="text-sm font-medium mt-1">
                                            {order.customer_name} • {order.whatsapp_number}
                                        </p>
                                        <p className="text-xs text-stone-500">
                                            {[order.district, order.area].filter(Boolean).join(" — ") ||
                                                "Area N/A"}{" "}
                                            | {order.delivery_address}
                                        </p>
                                    </div>

                                    <div className="text-right text-xs space-y-0.5">
                                        <div>Subtotal: Rs. {order.subtotal.toFixed(2)}</div>
                                        <div>Delivery: Rs. {order.delivery_charge.toFixed(2)}</div>
                                        <div className="font-bold text-sm">
                                            Final Total: Rs. {order.final_total.toFixed(2)}
                                        </div>
                                        <div className="text-emerald-700 font-medium">
                                            Paid: Rs. {order.paid_amount.toFixed(2)}
                                        </div>
                                        <div className="text-amber-700 font-semibold">
                                            Balance: Rs. {order.balance_due.toFixed(2)}
                                        </div>
                                    </div>
                                </div>

                                {/* Snapshot Line Items */}
                                <div className="bg-stone-50 rounded-lg p-3 text-xs space-y-1">
                                    <p className="font-semibold text-stone-700 mb-1">Items:</p>
                                    {order.items.map((item) => (
                                        <div key={item.id} className="flex justify-between">
                      <span>
                        {item.product_name} ({item.selected_size || "-"},{" "}
                          {item.selected_colour || "-"}, {item.selected_design || "-"}) x
                          {item.quantity} @ Rs. {Number(item.unit_price_snapshot).toFixed(2)}
                      </span>
                                            <span className="font-medium">
                        Rs. {Number(item.line_total).toFixed(2)}
                      </span>
                                        </div>
                                    ))}
                                </div>

                                {/* Controls: Status, Delivery Charge & Assignment, WhatsApp, Payments */}
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                                    {/* Status & WhatsApp */}
                                    <div className="space-y-2 border border-stone-200 rounded-lg p-3">
                                        <p className="font-semibold">Status &amp; Customer WhatsApp</p>
                                        <div className="flex gap-2">
                                            <select
                                                value={order.status}
                                                onChange={(e) =>
                                                    handleUpdateOrder(order.id, { status: e.target.value })
                                                }
                                                className="flex-1 rounded border border-stone-300 px-2 py-1.5 bg-white"
                                            >
                                                {STATUS_OPTIONS.map((st) => (
                                                    <option key={st} value={st}>
                                                        {st}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <a
                                            href={buildCustomerConfirmWaUrl(order)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-block w-full text-center bg-emerald-600 hover:bg-emerald-700 text-white font-medium py-1.5 rounded"
                                        >
                                            Confirm Final Total via WhatsApp
                                        </a>
                                    </div>

                                    {/* Delivery Charge (Admin only) & Delivery Date/Rider */}
                                    <div className="space-y-2 border border-stone-200 rounded-lg p-3">
                                        <p className="font-semibold">Delivery &amp; Charges</p>
                                        {user?.role === "ADMIN" ? (
                                            <div className="flex gap-2 items-center">
                                                <label className="w-28 text-stone-600">Delivery Rs.:</label>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    value={chargeDrafts[order.id] ?? "0"}
                                                    onChange={(e) =>
                                                        setChargeDrafts((prev) => ({
                                                            ...prev,
                                                            [order.id]: e.target.value,
                                                        }))
                                                    }
                                                    className="flex-1 rounded border border-stone-300 px-2 py-1"
                                                />
                                            </div>
                                        ) : (
                                            <p className="text-stone-500">
                                                Delivery charge managed by Admin (Rs.{" "}
                                                {order.delivery_charge.toFixed(2)})
                                            </p>
                                        )}

                                        <div className="flex gap-2 items-center">
                                            <label className="w-28 text-stone-600">Delivery Date:</label>
                                            <input
                                                type="date"
                                                value={dateDrafts[order.id] ?? ""}
                                                onChange={(e) =>
                                                    setDateDrafts((prev) => ({
                                                        ...prev,
                                                        [order.id]: e.target.value,
                                                    }))
                                                }
                                                className="flex-1 rounded border border-stone-300 px-2 py-1"
                                            />
                                        </div>

                                        <div className="flex gap-2 items-center">
                                            <label className="w-28 text-stone-600">Rider:</label>
                                            <select
                                                value={riderDrafts[order.id] ?? ""}
                                                onChange={(e) =>
                                                    setRiderDrafts((prev) => ({
                                                        ...prev,
                                                        [order.id]: e.target.value,
                                                    }))
                                                }
                                                className="flex-1 rounded border border-stone-300 px-2 py-1 bg-white"
                                            >
                                                <option value="">Unassigned</option>
                                                {riders.map((r) => (
                                                    <option key={r.id} value={r.id}>
                                                        {r.name} ({r.phone})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() =>
                                                handleUpdateOrder(order.id, {
                                                    ...(user?.role === "ADMIN"
                                                        ? { delivery_charge: Number(chargeDrafts[order.id] || 0) }
                                                        : {}),
                                                    delivery_date: dateDrafts[order.id] || null,
                                                    delivery_person_id: riderDrafts[order.id]
                                                        ? Number(riderDrafts[order.id])
                                                        : null,
                                                })
                                            }
                                            className="w-full bg-stone-800 hover:bg-stone-700 text-white py-1.5 rounded font-medium"
                                        >
                                            Save Delivery Details
                                        </button>
                                    </div>

                                    {/* Advance / Partial Payments */}
                                    <div className="space-y-2 border border-stone-200 rounded-lg p-3">
                                        <p className="font-semibold">Record Advance / Payment</p>
                                        <div className="flex gap-2">
                                            <input
                                                type="number"
                                                step="0.01"
                                                placeholder="Amount Rs."
                                                value={payAmountDrafts[order.id] ?? ""}
                                                onChange={(e) =>
                                                    setPayAmountDrafts((prev) => ({
                                                        ...prev,
                                                        [order.id]: e.target.value,
                                                    }))
                                                }
                                                className="w-28 rounded border border-stone-300 px-2 py-1"
                                            />
                                            <select
                                                value={payMethodDrafts[order.id] ?? "BANK_TRANSFER"}
                                                onChange={(e) =>
                                                    setPayMethodDrafts((prev) => ({
                                                        ...prev,
                                                        [order.id]: e.target.value as "CASH" | "BANK_TRANSFER",
                                                    }))
                                                }
                                                className="flex-1 rounded border border-stone-300 px-2 py-1 bg-white"
                                            >
                                                <option value="BANK_TRANSFER">Bank Transfer</option>
                                                <option value="CASH">Cash</option>
                                            </select>
                                        </div>
                                        <input
                                            type="text"
                                            placeholder="Slip / advance note (optional)"
                                            value={payNoteDrafts[order.id] ?? ""}
                                            onChange={(e) =>
                                                setPayNoteDrafts((prev) => ({
                                                    ...prev,
                                                    [order.id]: e.target.value,
                                                }))
                                            }
                                            className="w-full rounded border border-stone-300 px-2 py-1"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => handleAddPayment(order.id)}
                                            className="w-full bg-amber-600 hover:bg-amber-700 text-white py-1.5 rounded font-medium"
                                        >
                                            Add Payment
                                        </button>

                                        {order.payments.length > 0 && (
                                            <div className="pt-1 space-y-0.5 text-[11px] text-stone-600">
                                                {order.payments.map((p) => (
                                                    <div key={p.id}>
                                                        + Rs. {Number(p.amount).toFixed(2)} ({p.payment_method}
                                                        {p.reference_note ? ` — ${p.reference_note}` : ""})
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </section>
                )}
            </div>
        </main>
    );
}