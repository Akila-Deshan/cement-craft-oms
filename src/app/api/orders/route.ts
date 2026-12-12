import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { calculateLineSubtotal, resolveUnitPrice } from "@/lib/pricing";

interface IncomingItem {
    variantId: number;
    selectedSize?: string | null;
    selectedColour?: string | null;
    selectedDesign?: string | null;
    quantity: number;
}

export async function POST(req: NextRequest) {
    const client = await pool.connect();

    try {
        const body = await req.json();
        const customerName = String(body.customerName ?? "").trim();
        const whatsappNumber = String(body.whatsappNumber ?? "").trim();
        const deliveryAddress = String(body.deliveryAddress ?? "").trim();
        const locationId =
            body.locationId !== null && body.locationId !== undefined
                ? Number(body.locationId)
                : null;
        const notes = body.notes ? String(body.notes).trim() : null;
        const items: IncomingItem[] = Array.isArray(body.items) ? body.items : [];

        if (!customerName || !whatsappNumber || !deliveryAddress) {
            return NextResponse.json(
                { error: "Name, WhatsApp number, and delivery address are required." },
                { status: 400 }
            );
        }

        if (items.length === 0) {
            return NextResponse.json(
                { error: "Please select at least one item to place an order." },
                { status: 400 }
            );
        }

        await client.query("BEGIN");

        const variantIds = [
            ...new Set(items.map((i) => Number(i.variantId)).filter(Boolean)),
        ];

        const variantsRes = await client.query(
            `SELECT pv.id, pv.size, pv.colour, pv.design, pv.base_price, p.name AS product_name
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = ANY($1::int[]) AND p.is_active = TRUE`,
            [variantIds]
        );

        const variantMap = new Map(variantsRes.rows.map((row) => [row.id, row]));

        const rulesRes = await client.query(
            `SELECT id, product_variant_id, location_id, min_qty, max_qty, unit_price
       FROM pricing_rules
       WHERE product_variant_id = ANY($1::int[])`,
            [variantIds]
        );

        const rulesByVariant = new Map<number, typeof rulesRes.rows>();
        for (const r of rulesRes.rows) {
            const list = rulesByVariant.get(r.product_variant_id) ?? [];
            list.push(r);
            rulesByVariant.set(r.product_variant_id, list);
        }

        let subtotal = 0;
        const snapshotItems: Array<{
            productName: string;
            selectedSize: string | null;
            selectedColour: string | null;
            selectedDesign: string | null;
            quantity: number;
            unitPriceSnapshot: number;
            lineTotal: number;
        }> = [];

        for (const item of items) {
            const variant = variantMap.get(Number(item.variantId));
            if (!variant) {
                await client.query("ROLLBACK");
                return NextResponse.json(
                    { error: `Invalid product variant selected: ${item.variantId}` },
                    { status: 400 }
                );
            }

            const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
            const unitPrice = resolveUnitPrice({
                basePrice: variant.base_price,
                locationId,
                quantity: qty,
                rules: rulesByVariant.get(variant.id) ?? [],
            });
            const lineTotal = calculateLineSubtotal(unitPrice, qty);
            subtotal = Number((subtotal + lineTotal).toFixed(2));

            snapshotItems.push({
                productName: variant.product_name,
                selectedSize: item.selectedSize ?? variant.size ?? null,
                selectedColour: item.selectedColour ?? variant.colour ?? null,
                selectedDesign: item.selectedDesign ?? variant.design ?? null,
                quantity: qty,
                unitPriceSnapshot: unitPrice,
                lineTotal,
            });
        }

        // Delivery charge is added later manually by Admin during review;
        // before that, final_total equals subtotal.
        const deliveryCharge = 0;
        const finalTotal = subtotal;

        // Generate a readable unique order number like CC-20261211-4821
        const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
        const randomPart = Math.floor(1000 + Math.random() * 9000);
        const orderNumber = `CC-${datePart}-${randomPart}`;

        const orderRes = await client.query(
            `INSERT INTO orders (
         order_number, customer_name, whatsapp_number, delivery_address,
         location_id, subtotal, delivery_charge, final_total, status, notes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'New', $9)
       RETURNING id, order_number, subtotal, delivery_charge, final_total, status, created_at`,
            [
                orderNumber,
                customerName,
                whatsappNumber,
                deliveryAddress,
                locationId,
                subtotal,
                deliveryCharge,
                finalTotal,
                notes,
            ]
        );

        const createdOrder = orderRes.rows[0];

        for (const snap of snapshotItems) {
            await client.query(
                `INSERT INTO order_items (
           order_id, product_name, selected_size, selected_colour,
           selected_design, quantity, unit_price_snapshot, line_total
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [
                    createdOrder.id,
                    snap.productName,
                    snap.selectedSize,
                    snap.selectedColour,
                    snap.selectedDesign,
                    snap.quantity,
                    snap.unitPriceSnapshot,
                    snap.lineTotal,
                ]
            );
        }

        await client.query("COMMIT");

        return NextResponse.json(
            {
                order: createdOrder,
                items: snapshotItems,
            },
            { status: 201 }
        );
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("POST /api/orders error:", error);
        return NextResponse.json(
            { error: "Failed to place order" },
            { status: 500 }
        );
    } finally {
        client.release();
    }
}