import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
    try {
        const user = await getCurrentUser();
        if (!user || (user.role !== "ADMIN" && user.role !== "STAFF")) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const search = (req.nextUrl.searchParams.get("search") ?? "")
            .trim()
            .toLowerCase();

        const ordersRes = await pool.query(
            `SELECT
         o.id,
         o.order_number,
         o.customer_name,
         o.whatsapp_number,
         o.delivery_address,
         o.location_id,
         l.district,
         l.area,
         o.subtotal,
         o.delivery_charge,
         o.final_total,
         o.status,
         o.delivery_date,
         o.delivery_person_id,
         u.name AS delivery_person_name,
         o.notes,
         o.created_at,
         COALESCE(p.paid_total, 0)::numeric(12,2) AS paid_amount,
         GREATEST(o.final_total - COALESCE(p.paid_total, 0), 0)::numeric(12,2) AS balance_due
       FROM orders o
       LEFT JOIN locations l ON l.id = o.location_id
       LEFT JOIN users u ON u.id = o.delivery_person_id
       LEFT JOIN (
         SELECT order_id, SUM(amount)::numeric(12,2) AS paid_total
         FROM payments
         GROUP BY order_id
       ) p ON p.order_id = o.id
       ORDER BY o.created_at DESC`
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

        const enrichedOrders = ordersRes.rows
            .map((row) => ({
                ...row,
                subtotal: Number(row.subtotal),
                delivery_charge: Number(row.delivery_charge),
                final_total: Number(row.final_total),
                paid_amount: Number(row.paid_amount),
                balance_due: Number(row.balance_due),
                items: itemsByOrder.get(Number(row.id)) ?? [],
                payments: paymentsByOrder.get(Number(row.id)) ?? [],
            }))
            .filter((row) => {
                if (!search) return true;
                const areaText = `${row.district ?? ""} ${row.area ?? ""}`.toLowerCase();
                return (
                    row.order_number.toLowerCase().includes(search) ||
                    row.customer_name.toLowerCase().includes(search) ||
                    row.whatsapp_number.toLowerCase().includes(search) ||
                    areaText.includes(search)
                );
            });

        // Daily summary metrics (based on server local date)
        const todayPrefix = new Date().toISOString().slice(0, 10);
        const todaysOrders = ordersRes.rows.filter((o) =>
            String(o.created_at).slice(0, 10) === todayPrefix
        );

        const todayPaymentsRes = await pool.query(
            `SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS collected_today
       FROM payments
       WHERE paid_at::date = CURRENT_DATE`
        );

        const summary = {
            todayOrdersCount: todaysOrders.length,
            todayOrdersValue: Number(
                todaysOrders
                    .reduce((sum, o) => sum + Number(o.final_total || 0), 0)
                    .toFixed(2)
            ),
            todayPaymentsCollected: Number(
                todayPaymentsRes.rows[0]?.collected_today ?? 0
            ),
            completedOrdersCount: ordersRes.rows.filter(
                (o) => o.status === "Delivered" || o.status === "Closed"
            ).length,
            totalRemainingBalance: Number(
                ordersRes.rows
                    .filter((o) => o.status !== "Cancelled")
                    .reduce((sum, o) => sum + Number(o.balance_due || 0), 0)
                    .toFixed(2)
            ),
        };

        const ridersRes = await pool.query(
            `SELECT id, name, phone
       FROM users
       WHERE role = 'DELIVERY' AND is_active = TRUE
       ORDER BY name ASC`
        );

        return NextResponse.json({
            user,
            summary,
            orders: enrichedOrders,
            deliveryRiders: ridersRes.rows,
        });
    } catch (error) {
        console.error("GET /api/orders/manage error:", error);
        return NextResponse.json(
            { error: "Failed to load orders" },
            { status: 500 }
        );
    }
}