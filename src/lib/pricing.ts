export interface PricingRuleInput {
    id: number;
    product_variant_id: number;
    location_id: number | null;
    min_qty: number;
    max_qty: number | null;
    unit_price: number | string;
}

export interface ResolveUnitPriceParams {
    basePrice: number | string;
    locationId: number | null;
    quantity: number;
    rules: PricingRuleInput[];
}

/**
 * Resolves the unit price for a variant based on selected location and quantity.
 * Falls back to basePrice when no pricing rule matches.
 */
export function resolveUnitPrice({
                                     basePrice,
                                     locationId,
                                     quantity,
                                     rules,
                                 }: ResolveUnitPriceParams): number {
    const safeQty = Math.max(1, Math.floor(Number(quantity) || 1));
    const fallbackPrice = Number(basePrice);

    const matchingRules = rules.filter((rule) => {
        const locationMatches =
            rule.location_id === null ||
            (locationId !== null && Number(rule.location_id) === Number(locationId));
        const minMatches = safeQty >= Number(rule.min_qty);
        const maxMatches =
            rule.max_qty === null || safeQty <= Number(rule.max_qty);

        return locationMatches && minMatches && maxMatches;
    });

    if (matchingRules.length === 0) {
        return fallbackPrice;
    }

    // Prefer rules tied to the customer's specific location over global rules,
    // then prefer the highest minimum quantity tier that applies.
    matchingRules.sort((a, b) => {
        const aSpecificLocation = a.location_id !== null ? 1 : 0;
        const bSpecificLocation = b.location_id !== null ? 1 : 0;
        if (bSpecificLocation !== aSpecificLocation) {
            return bSpecificLocation - aSpecificLocation;
        }
        return Number(b.min_qty) - Number(a.min_qty);
    });

    return Number(matchingRules[0].unit_price);
}

export function calculateLineSubtotal(unitPrice: number, quantity: number): number {
    const safeQty = Math.max(1, Math.floor(Number(quantity) || 1));
    return Number((Number(unitPrice) * safeQty).toFixed(2));
}