"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { jsPDF } from "jspdf";

interface DeliveryItem {
    id: number;
    product_name: string;
    selected_size: string | null;
    selected_colour: string | null;
    selected_design: string | null;
    quantity: number;
    unit_price_snapshot: string | number;
    line_total: string | number;
}

interface DeliveryPayment {
    id: number;
    amount: string | number;
    payment_method: "CASH" | "BANK_TRANSFER";
    reference_note: string | null;
    paid_at: string;
}

interface DeliveryOrder {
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
    notes: string | null;
    items: DeliveryItem[];
    payments: DeliveryPayment[];
}

export default function DeliveryPortalPage() {
    const router = useRouter();
    const [riderName, setRiderName] = useState<string>("");
    const [orders, setOrders] = useState<DeliveryOrder[]>([]);
    const [loading, setLoading] = useState(true);
    const [feedback, setFeedback] = useState<string | null>(null);

    const [amountDrafts, setAmountDrafts] = useState<Record<number, string>>({});
    const [methodDrafts, setMethodDrafts] = useState<
        Record<number, "CASH" | "BANK_TRANSFER">
    >({});
    const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
    const [printOrder, setPrintOrder] = useState<DeliveryOrder | null>(null);

    const loadOrders = useCallback(async () => {
        try {
            setLoading(true);
            const res = await fetch("/api/delivery/orders");
            if (res.status === 401) {
                router.push("/login");
                return;
            }
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to load deliveries");

            setRiderName(data.user?.name ?? "Delivery Rider");
            const list: DeliveryOrder[] = data.orders ?? [];
            setOrders(list);

            setMethodDrafts((prev) => {
                const next = { ...prev };
                for (const o of list) {
                    if (!next[o.id]) next[o.id] = "CASH";
                }
                return next;
            });
        } catch (err: unknown) {
            setFeedback(err instanceof Error ? err.message : "Error loading orders");
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        loadOrders();
    }, [loadOrders]);

    async function handleRecordPayment(orderId: number) {
        setFeedback(null);
        const amount = Number(amountDrafts[orderId]);
        const payment_method = methodDrafts[orderId] ?? "CASH";
        const reference_note = noteDrafts[orderId] ?? "";

        const res = await fetch(`/api/orders/${orderId}/payments`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ amount, payment_method, reference_note }),
        });
        const data = await res.json();
        if (!res.ok) {
            setFeedback(data.error || "Failed to record payment");
            return;
        }

        setAmountDrafts((prev) => ({ ...prev, [orderId]: "" }));
        setNoteDrafts((prev) => ({ ...prev, [orderId]: "" }));
        setFeedback("Payment recorded.");
        await loadOrders();
    }

    async function handleUpdateDeliveryStatus(
        orderId: number,
        status: "Delivered" | "Closed"
    ) {
        setFeedback(null);
        const res = await fetch(`/api/orders/${orderId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status }),
        });
        const data = await res.json();
        if (!res.ok) {
            setFeedback(data.error || "Could not update order status");
            return;
        }
        setFeedback(`Order marked as ${status}.`);
        await loadOrders();
    }

    function handleDownloadPdfReceipt(order: DeliveryOrder) {
        const doc = new jsPDF();
        const businessName =
            process.env.NEXT_PUBLIC_BUSINESS_NAME || "Cement Craft";

        let y = 18;
        doc.setFontSize(16);
        doc.text(`${businessName} - Delivery Receipt`, 14, y);
        y += 8;

        doc.setFontSize(10);
        doc.text(`Order Number: ${order.order_number}`, 14, y);
        doc.text(`Status: ${order.status}`, 120, y);
        y += 6;

        doc.text(`Date: ${new Date().toLocaleDateString()}`, 14, y);
        doc.text(`Rider: ${riderName}`, 120, y);
        y += 8;

        doc.text(`Customer: ${order.customer_name}`, 14, y);
        y += 6;
        doc.text(`WhatsApp: ${order.whatsapp_number}`, 14, y);
        y += 6;
        const areaLabel = [order.district, order.area].filter(Boolean).join(" - ");
        doc.text(`Area: ${areaLabel || "N/A"}`, 14, y);
        y += 6;
        doc.text(`Address: ${order.delivery_address}`, 14, y);
        y += 10;

        doc.setFontSize(11);
        doc.text("Items:", 14, y);
        y += 6;
        doc.setFontSize(9.5);

        for (const item of order.items) {
            const opts = [item.selected_size, item.selected_colour, item.selected_design]
                .filter(Boolean)
                .join(", ");
            const line = `${item.product_name}${opts ? ` (${opts})` : ""} x${item.quantity} = Rs. ${Number(item.line_total).toFixed(2)}`;
            doc.text(line, 14, y);
            y += 5.5;
        }

        y += 6;
        doc.setFontSize(10.5);
        doc.text(`Subtotal: Rs. ${order.subtotal.toFixed(2)}`, 14, y);
        y += 6;
        doc.text(`Delivery Charge: Rs. ${order.delivery_charge.toFixed(2)}`, 14, y);
        y += 6;
        doc.text(`Final Total: Rs. ${order.final_total.toFixed(2)}`, 14, y);
        y += 6;
        doc.text(`Total Paid: Rs. ${order.paid_amount.toFixed(2)}`, 14, y);
        y += 6;
        doc.text(`Remaining Balance: Rs. ${order.balance_due.toFixed(2)}`, 14, y);

        doc.save(`Receipt-${order.order_number}.pdf`);
    }

    function handlePrintReceipt(order: DeliveryOrder) {
        setPrintOrder(order);
        setTimeout(() => {
            window.print();
        }, 100);
    }

    async function handleLogout() {
        await fetch("/api/auth/logout", { method: "POST" });
        router.push("/login");
    }

    return (
        <main className="min-h-screen bg-stone-100 text-stone-950 pb-16">
            {/* Screen Header (hidden when printing) */}
            <header className="bg-stone-900 text-white px-4 py-4 print:hidden">
                <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
                    <div>
                        <h1 className="text-lg font-bold">Delivery Rider Portal</h1>
                        <p className="text-xs text-stone-300">Rider: {riderName}</p>
                    </div>
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="text-xs bg-red-600 hover:bg-red-700 px-3 py-1.5 rounded-lg"
                    >
                        Logout
                    </button>
                </div>
            </header>

            <div className="max-w-4xl mx-auto px-4 mt-6 space-y-4 print:hidden">
                {feedback && (
                    <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-medium px-4 py-2.5 rounded-lg">
                        {feedback}
                    </div>
                )}

                {loading ? (
                    <p className="text-sm text-stone-600">Loading assigned deliveries...</p>
                ) : orders.length === 0 ? (
                    <div className="bg-white rounded-xl border border-stone-300 p-6 text-sm text-stone-600">
                        No deliveries currently assigned to you.
                    </div>
                ) : (
                    orders.map((order) => (
                        <section
                            key={order.id}
                            className="bg-white rounded-xl border border-stone-300 p-4 shadow-sm space-y-4"
                        >
                            <div className="flex flex-wrap justify-between gap-2 border-b border-stone-200 pb-3">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <h2 className="font-bold text-base">{order.order_number}</h2>
                                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-stone-200 font-semibold">
                      {order.status}
                    </span>
                                    </div>
                                    <p className="text-sm font-medium mt-1">
                                        {order.customer_name} • {order.whatsapp_number}
                                    </p>
                                    <p className="text-xs text-stone-700 mt-0.5">
                                        {[order.district, order.area].filter(Boolean).join(" - ") ||
                                            "Area N/A"}
                                        : {order.delivery_address}
                                    </p>
                                    {order.delivery_date && (
                                        <p className="text-xs text-stone-500 mt-0.5">
                                            Scheduled Date: {String(order.delivery_date).slice(0, 10)}
                                        </p>
                                    )}
                                </div>

                                <div className="text-right text-xs space-y-0.5">
                                    <div>Subtotal: Rs. {order.subtotal.toFixed(2)}</div>
                                    <div>Delivery: Rs. {order.delivery_charge.toFixed(2)}</div>
                                    <div className="font-bold text-sm">
                                        Final Total: Rs. {order.final_total.toFixed(2)}
                                    </div>
                                    <div className="text-emerald-700 font-semibold">
                                        Paid: Rs. {order.paid_amount.toFixed(2)}
                                    </div>
                                    <div className="text-amber-700 font-bold">
                                        Balance Due: Rs. {order.balance_due.toFixed(2)}
                                    </div>
                                </div>
                            </div>

                            {/* Items */}
                            <div className="bg-stone-50 rounded-lg p-3 text-xs space-y-1">
                                <p className="font-semibold text-stone-800">Items:</p>
                                {order.items.map((item) => (
                                    <div key={item.id} className="flex justify-between">
                    <span>
                      {item.product_name} ({item.selected_size || "-"},{" "}
                        {item.selected_colour || "-"}, {item.selected_design || "-"}) x
                        {item.quantity}
                    </span>
                                        <span className="font-medium">
                      Rs. {Number(item.line_total).toFixed(2)}
                    </span>
                                    </div>
                                ))}
                            </div>

                            {/* Record Payment on Delivery */}
                            <div className="border border-stone-200 rounded-lg p-3 space-y-2 text-xs">
                                <p className="font-semibold text-stone-800">
                                    Record Payment Received
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="Amount Rs."
                                        value={amountDrafts[order.id] ?? ""}
                                        onChange={(e) =>
                                            setAmountDrafts((prev) => ({
                                                ...prev,
                                                [order.id]: e.target.value,
                                            }))
                                        }
                                        className="w-32 rounded border-2 border-stone-400 bg-white px-2.5 py-1.5 text-stone-950"
                                    />
                                    <select
                                        value={methodDrafts[order.id] ?? "CASH"}
                                        onChange={(e) =>
                                            setMethodDrafts((prev) => ({
                                                ...prev,
                                                [order.id]: e.target.value as "CASH" | "BANK_TRANSFER",
                                            }))
                                        }
                                        className="rounded border-2 border-stone-400 bg-white px-2.5 py-1.5 text-stone-950"
                                    >
                                        <option value="CASH">Cash</option>
                                        <option value="BANK_TRANSFER">Bank Transfer</option>
                                    </select>
                                    <input
                                        type="text"
                                        placeholder="Note / slip ref"
                                        value={noteDrafts[order.id] ?? ""}
                                        onChange={(e) =>
                                            setNoteDrafts((prev) => ({
                                                ...prev,
                                                [order.id]: e.target.value,
                                            }))
                                        }
                                        className="flex-1 min-w-36 rounded border-2 border-stone-400 bg-white px-2.5 py-1.5 text-stone-950"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => handleRecordPayment(order.id)}
                                        className="bg-amber-600 hover:bg-amber-700 text-white font-semibold px-3 py-1.5 rounded"
                                    >
                                        Save Payment
                                    </button>
                                </div>
                            </div>

                            {/* Delivery Completion, Close Invoice & Receipt Actions */}
                            <div className="flex flex-wrap gap-2 text-xs">
                                {order.status !== "Delivered" && order.status !== "Closed" && (
                                    <button
                                        type="button"
                                        onClick={() => handleUpdateDeliveryStatus(order.id, "Delivered")}
                                        className="bg-stone-900 hover:bg-stone-800 text-white font-semibold px-3.5 py-2 rounded-lg"
                                    >
                                        Mark as Delivered
                                    </button>
                                )}

                                {order.balance_due === 0 && order.status !== "Closed" && (
                                    <button
                                        type="button"
                                        onClick={() => handleUpdateDeliveryStatus(order.id, "Closed")}
                                        className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-3.5 py-2 rounded-lg"
                                    >
                                        Close Settled Invoice
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={() => handleDownloadPdfReceipt(order)}
                                    className="bg-blue-700 hover:bg-blue-800 text-white font-semibold px-3.5 py-2 rounded-lg"
                                >
                                    Download PDF Receipt
                                </button>

                                <button
                                    type="button"
                                    onClick={() => handlePrintReceipt(order)}
                                    className="border border-stone-400 bg-white hover:bg-stone-100 text-stone-900 font-semibold px-3.5 py-2 rounded-lg"
                                >
                                    Print Receipt
                                </button>
                            </div>
                        </section>
                    ))
                )}
            </div>

            {/* Print-Only Receipt Layout */}
            {printOrder && (
                <div className="hidden print:block p-6 text-black bg-white">
                    <h1 className="text-xl font-bold">
                        {process.env.NEXT_PUBLIC_BUSINESS_NAME || "Cement Craft"} — Receipt
                    </h1>
                    <p className="text-sm mt-1">Order #: {printOrder.order_number}</p>
                    <p className="text-sm">Customer: {printOrder.customer_name}</p>
                    <p className="text-sm">WhatsApp: {printOrder.whatsapp_number}</p>
                    <p className="text-sm">Address: {printOrder.delivery_address}</p>
                    <hr className="my-3" />
                    {printOrder.items.map((item) => (
                        <div key={item.id} className="flex justify-between text-sm py-0.5">
              <span>
                {item.product_name} x{item.quantity}
              </span>
                            <span>Rs. {Number(item.line_total).toFixed(2)}</span>
                        </div>
                    ))}
                    <hr className="my-3" />
                    <p className="text-sm">Subtotal: Rs. {printOrder.subtotal.toFixed(2)}</p>
                    <p className="text-sm">
                        Delivery Charge: Rs. {printOrder.delivery_charge.toFixed(2)}
                    </p>
                    <p className="text-sm font-bold">
                        Final Total: Rs. {printOrder.final_total.toFixed(2)}
                    </p>
                    <p className="text-sm">Paid: Rs. {printOrder.paid_amount.toFixed(2)}</p>
                    <p className="text-sm font-bold">
                        Remaining Balance: Rs. {printOrder.balance_due.toFixed(2)}
                    </p>
                </div>
            )}
        </main>
    );
}