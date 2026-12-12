import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

export async function GET() {
    try {
        const [locationsRes, productsRes, variantsRes, rulesRes] =
            await Promise.all([
                pool.query(
                    `SELECT id, district, area
           FROM locations
           WHERE is_active = TRUE
           ORDER BY district ASC, area ASC`
                ),
                pool.query(
                    `SELECT id, name, category, description, image_url
           FROM products
           WHERE is_active = TRUE
           ORDER BY category ASC, name ASC`
                ),
                pool.query(
                    `SELECT id, product_id, size, colour, design, base_price
           FROM product_variants
           ORDER BY id ASC`
                ),
                pool.query(
                    `SELECT id, product_variant_id, location_id, min_qty, max_qty, unit_price
           FROM pricing_rules
           ORDER BY min_qty ASC`
                ),
            ]);

        const variantsByProduct = new Map<number, typeof variantsRes.rows>();
        for (const v of variantsRes.rows) {
            const list = variantsByProduct.get(v.product_id) ?? [];
            list.push(v);
            variantsByProduct.set(v.product_id, list);
        }

        const rulesByVariant = new Map<number, typeof rulesRes.rows>();
        for (const r of rulesRes.rows) {
            const list = rulesByVariant.get(r.product_variant_id) ?? [];
            list.push(r);
            rulesByVariant.set(r.product_variant_id, list);
        }

        const products = productsRes.rows.map((p) => {
            const pVariants = (variantsByProduct.get(p.id) ?? []).map((v) => ({
                ...v,
                pricing_rules: rulesByVariant.get(v.id) ?? [],
            }));
            return {
                ...p,
                variants: pVariants,
            };
        });

        return NextResponse.json({
            locations: locationsRes.rows,
            products,
        });
    } catch (error) {
        console.error("GET /api/catalogue error:", error);
        return NextResponse.json(
            { error: "Failed to load catalogue" },
            { status: 500 }
        );
    }
}