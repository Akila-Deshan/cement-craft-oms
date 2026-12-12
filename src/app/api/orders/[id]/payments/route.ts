import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function POST(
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

        const body = await req.json();
        const amount = Number(body.amount);
        const paymentMethod = String(body.payment_method ?? "").toUpperCase();
        const referenceNote = body.reference_note
            ? String(body.reference_note).trim()
            : null;

        if (!Number.isFinite(amount) || amount <= 0) {
            return NextResponse.json(
                { error: "Payment amount must be greater than zero." },
                { status: 400 }
            );
        }

        if (paymentMethod !== "CASH" && paymentMethod !== "BANK_TRANSFER") {
            return NextResponse.json(
                { error: "Payment method must be CASH or BANK_TRANSFER." },
                { status: 400 }
            );
        }

        const orderRes = await pool.query(
            `SELECT id, final_total FROM orders WHERE id = $1`,
            [orderId]
        );
        if (orderRes.rows.length === 0) {
            return NextResponse.json({ error: "Order not found." }, { status: 404 });
        }

        await pool.query(
            `INSERT INTO payments (order_id, amount, payment_method, reference_note, recorded_by)
       VALUES ($1, $2, $3, $4, $5)`,
            [orderId, amount, paymentMethod, referenceNote, user.id]
        );

        const totalsRes = await pool.query(
            `SELECT
         o.final_total,
         COALESCE(SUM(p.amount), 0)::numeric(12,2) AS paid_amount,
         GREATEST(o.final_total - COALESCE(SUM(p.amount), 0), 0)::numeric(12,2) AS balance_due
       FROM orders o
       LEFT JOIN payments p ON p.order_id = o.id
       WHERE o.id = $1
       GROUP BY o.id, o.final_total`,
            [orderId]
        );

        return NextResponse.json(
            {
                totals: totalsRes.rows[0],
            },
            { status: 201 }
        );
    } catch (error) {
        console.error("POST /api/orders/[id]/payments error:", error);
        return NextResponse.json(
            { error: "Failed to record payment" },
            { status: 500 }
        );
    }
}