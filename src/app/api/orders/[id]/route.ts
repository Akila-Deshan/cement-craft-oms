import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

const ALLOWED_STATUSES = new Set([
    "New",
    "Review",
    "Confirmed",
    "Preparing",
    "Ready",
    "Delivered",
    "Closed",
    "Cancelled",
]);

export async function PATCH(
    req: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getCurrentUser();
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { id } = await context.params;
        const orderId = Number(id);
        if (!Number.isInteger(orderId) || orderId <= 0) {
            return NextResponse.json({ error: "Invalid order ID" }, { status: 400 });
        }

        const existingRes = await pool.query(
            `SELECT id, subtotal, delivery_charge, final_total, status, delivery_date, delivery_person_id
       FROM orders
       WHERE id = $1`,
            [orderId]
        );

        const existing = existingRes.rows[0];
        if (!existing) {
            return NextResponse.json({ error: "Order not found" }, { status: 404 });
        }

        const body = await req.json();

        // Delivery rider rules: only their own assigned order, only Delivered / Closed
        if (user.role === "DELIVERY") {
            if (Number(existing.delivery_person_id) !== Number(user.id)) {
                return NextResponse.json(
                    { error: "Forbidden: order not assigned to you." },
                    { status: 403 }
                );
            }

            const candidateStatus = String(body.status ?? "");
            if (candidateStatus !== "Delivered" && candidateStatus !== "Closed") {
                return NextResponse.json(
                    { error: "Delivery riders can only mark orders as Delivered or Closed." },
                    { status: 403 }
                );
            }

            if (candidateStatus === "Closed") {
                const payRes = await pool.query(
                    `SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS paid_total
           FROM payments
           WHERE order_id = $1`,
                    [orderId]
                );
                const paidTotal = Number(payRes.rows[0]?.paid_total ?? 0);
                const balanceDue = Math.max(Number(existing.final_total) - paidTotal, 0);
                if (balanceDue > 0) {
                    return NextResponse.json(
                        { error: "Cannot close order while balance is still remaining." },
                        { status: 400 }
                    );
                }
            }

            const updatedRiderOrder = await pool.query(
                `UPDATE orders
         SET status = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING *`,
                [candidateStatus, orderId]
            );

            return NextResponse.json({ order: updatedRiderOrder.rows[0] });
        }

        if (user.role !== "ADMIN" && user.role !== "STAFF") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        // Staff cannot modify delivery charges / final total
        if (body.delivery_charge !== undefined && user.role !== "ADMIN") {
            return NextResponse.json(
                { error: "Only Admin can update delivery charges." },
                { status: 403 }
            );
        }

        let nextStatus = existing.status as string;
        if (body.status !== undefined) {
            const candidate = String(body.status);
            if (!ALLOWED_STATUSES.has(candidate)) {
                return NextResponse.json(
                    { error: "Invalid order status" },
                    { status: 400 }
                );
            }
            nextStatus = candidate;
        }

        const nextDeliveryCharge =
            body.delivery_charge !== undefined && user.role === "ADMIN"
                ? Math.max(0, Number(body.delivery_charge) || 0)
                : Number(existing.delivery_charge);

        const subtotal = Number(existing.subtotal);
        const nextFinalTotal = Number((subtotal + nextDeliveryCharge).toFixed(2));

        const nextDeliveryDate =
            body.delivery_date !== undefined
                ? body.delivery_date || null
                : existing.delivery_date;

        const nextDeliveryPersonId =
            body.delivery_person_id !== undefined
                ? body.delivery_person_id
                    ? Number(body.delivery_person_id)
                    : null
                : existing.delivery_person_id;

        const updatedRes = await pool.query(
            `UPDATE orders
       SET status = $1,
           delivery_charge = $2,
           final_total = $3,
           delivery_date = $4,
           delivery_person_id = $5,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $6
       RETURNING *`,
            [
                nextStatus,
                nextDeliveryCharge,
                nextFinalTotal,
                nextDeliveryDate,
                nextDeliveryPersonId,
                orderId,
            ]
        );

        return NextResponse.json({ order: updatedRes.rows[0] });
    } catch (error) {
        console.error("PATCH /api/orders/[id] error:", error);
        return NextResponse.json(
            { error: "Failed to update order" },
            { status: 500 }
        );
    }
}