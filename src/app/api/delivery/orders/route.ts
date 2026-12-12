import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
    try {
        const user = await getCurrentUser();
        if (!user || user.role !== "DELIVERY") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const ordersRes = await pool.query(
            `SELECT
         o.id,
         o.order_number,
         o.customer_name,
         o.whatsapp_number,
         o.delivery_address,
         l.district,
         l.area,
         o.subtotal,
         o.delivery_charge,
         o.final_total,
         o.status,
         o.delivery_date,
         o.notes,
         o.created_at,
         COALESCE(p.paid_total, 0)::numeric(12,2) AS paid_amount,
         GREATEST(o.final_total - COALESCE(p.paid_total, 0), 0)::numeric(12,2) AS balance_due
       FROM orders o
       LEFT JOIN locations l ON l.id = o.location_id
       LEFT JOIN (
         SELECT order_id, SUM(amount)::numeric(12,2) AS paid_total
         FROM payments
         GROUP BY order_id
       ) p ON p.order_id = o.id
       WHERE o.delivery_person_id = $1
         AND o.status <> 'Cancelled'
       ORDER BY o.delivery_date ASC NULLS LAST, o.created_at DESC`,
            [user.id]
        );

        const orderIds = ordersRes.rows.map((r) => Number(r.id));
        let itemsByOrder = new Map<number, unknown[]>();
        let paymentsByOrder = new Map<number, unknown[]>();

        if (orderIds.length > 0) {
            const [itemsRes, paymentsRes] = await Promise.all([
                pool.query(
                    `SELECT id, order_id, product_name, selected_size, selected_colour,
                  selected_design, quantity, unit_price_snapshot, line_total
           FROM order_items
           WHERE order_id = ANY($1::int[])
           ORDER BY id ASC`,
                    [orderIds]
                ),
                pool.query(
                    `SELECT id, order_id, amount, payment_method, reference_note, paid_at
           FROM payments
           WHERE order_id = ANY($1::int[])
           ORDER BY paid_at DESC`,
                    [orderIds]
                ),
            ]);

            itemsByOrder = new Map();
            for (const item of itemsRes.rows) {
                const list = itemsByOrder.get(Number(item.order_id)) ?? [];
                list.push(item);
                itemsByOrder.set(Number(item.order_id), list);
            }

            paymentsByOrder = new Map();
            for (const pay of paymentsRes.rows) {
                const list = paymentsByOrder.get(Number(pay.order_id)) ?? [];
                list.push(pay);
                paymentsByOrder.set(Number(pay.order_id), list);
            }
        }

        const orders = ordersRes.rows.map((row) => ({
            ...row,
            subtotal: Number(row.subtotal),
            delivery_charge: Number(row.delivery_charge),
            final_total: Number(row.final_total),
            paid_amount: Number(row.paid_amount),
            balance_due: Number(row.balance_due),
            items: itemsByOrder.get(Number(row.id)) ?? [],
            payments: paymentsByOrder.get(Number(row.id)) ?? [],
        }));

        return NextResponse.json({ user, orders });
    } catch (error) {
        console.error("GET /api/delivery/orders error:", error);
        return NextResponse.json(
            { error: "Failed to load assigned deliveries" },
            { status: 500 }
        );
    }
}