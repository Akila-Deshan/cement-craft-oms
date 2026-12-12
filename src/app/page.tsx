"use client";

import React, { useEffect, useMemo, useState } from "react";
import { resolveUnitPrice, calculateLineSubtotal, PricingRuleInput } from "@/lib/pricing";

interface LocationItem {
  id: number;
  district: string;
  area: string;
}

interface VariantItem {
  id: number;
  product_id: number;
  size: string | null;
  colour: string | null;
  design: string | null;
  base_price: string | number;
  pricing_rules: PricingRuleInput[];
}

interface ProductItem {
  id: number;
  name: string;
  category: string;
  description: string | null;
  image_url: string | null;
  variants: VariantItem[];
}

interface CartEntry {
  key: string;
  productId: number;
  productName: string;
  variantId: number;
  selectedSize: string;
  selectedColour: string;
  selectedDesign: string;
  quantity: number;
  basePrice: number;
  rules: PricingRuleInput[];
}

export default function CustomerOrderPage() {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Per-product selection state before adding to cart
  const [chosenVariantByProduct, setChosenVariantByProduct] = useState<Record<number, number>>({});
  const [chosenSizeByProduct, setChosenSizeByProduct] = useState<Record<number, string>>({});
  const [chosenColourByProduct, setChosenColourByProduct] = useState<Record<number, string>>({});
  const [chosenDesignByProduct, setChosenDesignByProduct] = useState<Record<number, string>>({});
  const [chosenQtyByProduct, setChosenQtyByProduct] = useState<Record<number, number>>({});

  // Cart items
  const [cart, setCart] = useState<CartEntry[]>([]);

  // Customer checkout fields
  const [customerName, setCustomerName] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [placedOrderNumber, setPlacedOrderNumber] = useState<string | null>(null);
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const res = await fetch("/api/catalogue");
        if (!res.ok) throw new Error("Failed to load catalogue");
        const data = await res.json();

        const locs: LocationItem[] = data.locations ?? [];
        const prods: ProductItem[] = data.products ?? [];
        setLocations(locs);
        setProducts(prods);

        const defaultVars: Record<number, number> = {};
        const defaultSizes: Record<number, string> = {};
        const defaultColours: Record<number, string> = {};
        const defaultDesigns: Record<number, string> = {};
        const defaultQtys: Record<number, number> = {};

        for (const p of prods) {
          const firstVar = p.variants[0];
          if (firstVar) {
            defaultVars[p.id] = firstVar.id;
            defaultSizes[p.id] = firstVar.size ?? "Standard";
            defaultColours[p.id] = firstVar.colour ?? "Natural";
            defaultDesigns[p.id] = firstVar.design ?? "Classic";
          }
          defaultQtys[p.id] = 1;
        }

        setChosenVariantByProduct(defaultVars);
        setChosenSizeByProduct(defaultSizes);
        setChosenColourByProduct(defaultColours);
        setChosenDesignByProduct(defaultDesigns);
        setChosenQtyByProduct(defaultQtys);
      } catch (err: unknown) {
        setLoadError(err instanceof Error ? err.message : "Could not load catalogue");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const selectedLocation = useMemo(
      () => locations.find((l) => l.id === selectedLocationId) ?? null,
      [locations, selectedLocationId]
  );

  // Recalculate cart unit prices & subtotals whenever location or cart changes
  const cartWithPrices = useMemo(() => {
    return cart.map((entry) => {
      const unitPrice = resolveUnitPrice({
        basePrice: entry.basePrice,
        locationId: selectedLocationId,
        quantity: entry.quantity,
        rules: entry.rules,
      });
      const lineTotal = calculateLineSubtotal(unitPrice, entry.quantity);
      return { ...entry, unitPrice, lineTotal };
    });
  }, [cart, selectedLocationId]);

  const itemSubtotal = useMemo(() => {
    return Number(
        cartWithPrices.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2)
    );
  }, [cartWithPrices]);

  function handleAddToCart(product: ProductItem) {
    if (!selectedLocationId) {
      alert("Please select your District / Area first.");
      return;
    }

    const variantId = chosenVariantByProduct[product.id] ?? product.variants[0]?.id;
    const variant = product.variants.find((v) => v.id === variantId);
    if (!variant) return;

    const size = (chosenSizeByProduct[product.id] ?? variant.size ?? "Standard").trim();
    const colour = (chosenColourByProduct[product.id] ?? variant.colour ?? "Natural").trim();
    const design = (chosenDesignByProduct[product.id] ?? variant.design ?? "Classic").trim();
    const qty = Math.max(1, Math.floor(Number(chosenQtyByProduct[product.id]) || 1));

    const key = `${variant.id}|${size}|${colour}|${design}`;

    setCart((prev) => {
      const existingIndex = prev.findIndex((item) => item.key === key);
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + qty,
        };
        return updated;
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          selectedSize: size,
          selectedColour: colour,
          selectedDesign: design,
          quantity: qty,
          basePrice: Number(variant.base_price),
          rules: variant.pricing_rules ?? [],
        },
      ];
    });
  }

  function updateCartQty(key: string, newQty: number) {
    if (newQty <= 0) {
      setCart((prev) => prev.filter((item) => item.key !== key));
      return;
    }
    setCart((prev) =>
        prev.map((item) => (item.key === key ? { ...item, quantity: newQty } : item))
    );
  }

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    if (!selectedLocationId) {
      setSubmitError("Please select your District / Area first.");
      return;
    }
    if (cartWithPrices.length === 0) {
      setSubmitError("Your order list is empty. Add at least one item.");
      return;
    }
    if (!customerName.trim() || !whatsappNumber.trim() || !deliveryAddress.trim()) {
      setSubmitError("Please fill in your Name, WhatsApp number, and Delivery Address.");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationId: selectedLocationId,
          customerName: customerName.trim(),
          whatsappNumber: whatsappNumber.trim(),
          deliveryAddress: deliveryAddress.trim(),
          notes: notes.trim() || null,
          items: cartWithPrices.map((c) => ({
            variantId: c.variantId,
            selectedSize: c.selectedSize,
            selectedColour: c.selectedColour,
            selectedDesign: c.selectedDesign,
            quantity: c.quantity,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not place order");
      }

      const orderNum: string = data.order.order_number;
      setPlacedOrderNumber(orderNum);

      const businessPhone = (
          process.env.NEXT_PUBLIC_BUSINESS_WHATSAPP || ""
      ).replace(/\D/g, "");
      const businessName =
          process.env.NEXT_PUBLIC_BUSINESS_NAME || "Cement Craft";

      const linesText = cartWithPrices
          .map(
              (item) =>
                  `- ${item.productName} (${item.selectedSize}, ${item.selectedColour}, ${item.selectedDesign}) x${item.quantity} = Rs. ${item.lineTotal.toFixed(2)}`
          )
          .join("\n");

      const locLabel = selectedLocation
          ? `${selectedLocation.district} - ${selectedLocation.area}`
          : "Not specified";

      const message = [
        `*${businessName} - New Order*`,
        `Order No: *${orderNum}*`,
        `Customer: ${customerName.trim()}`,
        `WhatsApp: ${whatsappNumber.trim()}`,
        `Location: ${locLabel}`,
        `Address: ${deliveryAddress.trim()}`,
        ``,
        `*Items:*`,
        linesText,
        ``,
        `*Item Subtotal:* Rs. ${Number(data.order.subtotal).toFixed(2)}`,
        `_(Delivery charge will be confirmed after review)_`,
      ].join("\n");

      const waLink = businessPhone
          ? `https://wa.me/${businessPhone}?text=${encodeURIComponent(message)}`
          : `https://wa.me/?text=${encodeURIComponent(message)}`;

      setWhatsappUrl(waLink);
      setCart([]);

      // Open WhatsApp chat so customer can tap Send; order is already saved in DB
      window.open(waLink, "_blank", "noopener,noreferrer");
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Order submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
      <main className="min-h-screen bg-stone-100 text-stone-900 pb-16">
        {/* Header */}
        <header className="bg-stone-900 text-white px-4 py-5 shadow">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                {process.env.NEXT_PUBLIC_BUSINESS_NAME || "Cement Craft"}
              </h1>
              <p className="text-xs text-stone-300">
                Select your area, choose items, and send your order via WhatsApp
              </p>
            </div>
            <div className="flex items-center gap-2.5">
            <span className="text-xs bg-stone-800 px-3 py-1 rounded-full text-amber-300">
              No Login Required
            </span>
              <a
                  href="/login"
                  className="text-xs bg-stone-700 hover:bg-stone-600 text-white font-medium px-3 py-1 rounded-full transition"
              >
                Team Login
              </a>
            </div>
          </div>
        </header>

        <div className="max-w-5xl mx-auto px-4 mt-6 space-y-6">
          {/* Step 1: District / Area Selector */}
          <section className="bg-white rounded-xl p-4 sm:p-5 shadow-sm border border-stone-200">
            <h2 className="text-base font-semibold mb-1">
              1. Select Your District / Area
            </h2>
            <p className="text-xs text-stone-500 mb-3">
              Item prices are calculated based on your selected area and quantity.
            </p>

            {loading ? (
                <p className="text-sm text-stone-500">Loading locations...</p>
            ) : loadError ? (
                <p className="text-sm text-red-600">{loadError}</p>
            ) : (
                <select
                    value={selectedLocationId ?? ""}
                    onChange={(e) =>
                        setSelectedLocationId(e.target.value ? Number(e.target.value) : null)
                    }
                    className="w-full sm:w-96 rounded-lg border border-stone-300 px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-stone-800"
                >
                  <option value="">-- Choose District / Area --</option>
                  {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.district} — {loc.area}
                      </option>
                  ))}
                </select>
            )}
          </section>

          {/* Order Saved Confirmation Banner */}
          {placedOrderNumber && (
              <section className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 sm:p-5">
                <h3 className="font-semibold text-emerald-900">
                  Order Saved! Order Number: {placedOrderNumber}
                </h3>
                <p className="text-sm text-emerald-800 mt-1">
                  Your order is recorded in our dashboard even if you haven&apos;t sent
                  the WhatsApp message yet.
                </p>
                {whatsappUrl && (
                    <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block mt-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-2 rounded-lg"
                    >
                      Open WhatsApp to Send Order Details
                    </a>
                )}
              </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Step 2: Product Catalogue */}
            <section className="lg:col-span-2 space-y-4">
              <h2 className="text-base font-semibold">2. Browse Products &amp; Options</h2>

              {!loading && products.length === 0 && (
                  <div className="bg-white rounded-xl p-6 text-sm text-stone-500 border border-stone-200">
                    No active products found yet. Add products and variants in the database
                    or Admin dashboard.
                  </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {products.map((product) => {
                  const activeVarId =
                      chosenVariantByProduct[product.id] ?? product.variants[0]?.id;
                  const activeVar =
                      product.variants.find((v) => v.id === activeVarId) ??
                      product.variants[0];
                  const qty = Math.max(1, chosenQtyByProduct[product.id] ?? 1);
                  const unitPrice = activeVar
                      ? resolveUnitPrice({
                        basePrice: activeVar.base_price,
                        locationId: selectedLocationId,
                        quantity: qty,
                        rules: activeVar.pricing_rules ?? [],
                      })
                      : 0;

                  return (
                      <div
                          key={product.id}
                          className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-sm flex flex-col justify-between"
                      >
                        <div>
                          {product.image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                  src={product.image_url}
                                  alt={product.name}
                                  className="w-full h-40 object-cover bg-stone-200"
                              />
                          ) : (
                              <div className="w-full h-32 bg-stone-200 flex items-center justify-center text-xs text-stone-500">
                                {product.category}
                              </div>
                          )}

                          <div className="p-4 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                            <span className="text-[11px] uppercase tracking-wider text-stone-500">
                              {product.category}
                            </span>
                                <h3 className="font-semibold text-base">{product.name}</h3>
                              </div>
                              <div className="text-right">
                            <span className="text-sm font-bold text-stone-900">
                              Rs. {unitPrice.toFixed(2)}
                            </span>
                                <span className="block text-[11px] text-stone-500">
                              per unit
                            </span>
                              </div>
                            </div>

                            {product.description && (
                                <p className="text-xs text-stone-600">{product.description}</p>
                            )}

                            {product.variants.length > 1 && (
                                <div>
                                  <label className="block text-xs text-stone-600 mb-1">
                                    Option Preset
                                  </label>
                                  <select
                                      value={activeVar?.id ?? ""}
                                      onChange={(e) => {
                                        const vId = Number(e.target.value);
                                        const found = product.variants.find((x) => x.id === vId);
                                        setChosenVariantByProduct((prev) => ({
                                          ...prev,
                                          [product.id]: vId,
                                        }));
                                        if (found) {
                                          setChosenSizeByProduct((prev) => ({
                                            ...prev,
                                            [product.id]: found.size ?? "Standard",
                                          }));
                                          setChosenColourByProduct((prev) => ({
                                            ...prev,
                                            [product.id]: found.colour ?? "Natural",
                                          }));
                                          setChosenDesignByProduct((prev) => ({
                                            ...prev,
                                            [product.id]: found.design ?? "Classic",
                                          }));
                                        }
                                      }}
                                      className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
                                  >
                                    {product.variants.map((v) => (
                                        <option key={v.id} value={v.id}>
                                          {[v.size, v.colour, v.design]
                                              .filter(Boolean)
                                              .join(" / ") || `Option #${v.id}`}
                                        </option>
                                    ))}
                                  </select>
                                </div>
                            )}

                            <div className="grid grid-cols-3 gap-2 text-xs">
                              <div>
                                <label className="block text-stone-600 mb-1">Size</label>
                                <input
                                    type="text"
                                    value={chosenSizeByProduct[product.id] ?? ""}
                                    onChange={(e) =>
                                        setChosenSizeByProduct((prev) => ({
                                          ...prev,
                                          [product.id]: e.target.value,
                                        }))
                                    }
                                    className="w-full rounded border border-stone-300 px-2 py-1"
                                />
                              </div>
                              <div>
                                <label className="block text-stone-600 mb-1">Colour</label>
                                <input
                                    type="text"
                                    value={chosenColourByProduct[product.id] ?? ""}
                                    onChange={(e) =>
                                        setChosenColourByProduct((prev) => ({
                                          ...prev,
                                          [product.id]: e.target.value,
                                        }))
                                    }
                                    className="w-full rounded border border-stone-300 px-2 py-1"
                                />
                              </div>
                              <div>
                                <label className="block text-stone-600 mb-1">Design</label>
                                <input
                                    type="text"
                                    value={chosenDesignByProduct[product.id] ?? ""}
                                    onChange={(e) =>
                                        setChosenDesignByProduct((prev) => ({
                                          ...prev,
                                          [product.id]: e.target.value,
                                        }))
                                    }
                                    className="w-full rounded border border-stone-300 px-2 py-1"
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <label className="text-xs text-stone-600 flex items-center gap-2">
                                Qty:
                                <input
                                    type="number"
                                    min={1}
                                    value={qty}
                                    onChange={(e) =>
                                        setChosenQtyByProduct((prev) => ({
                                          ...prev,
                                          [product.id]: Math.max(1, Number(e.target.value) || 1),
                                        }))
                                    }
                                    className="w-20 rounded border border-stone-300 px-2 py-1 text-xs"
                                />
                              </label>
                              <span className="text-xs font-medium text-stone-700">
                            Line: Rs. {calculateLineSubtotal(unitPrice, qty).toFixed(2)}
                          </span>
                            </div>
                          </div>
                        </div>

                        <div className="px-4 pb-4">
                          <button
                              type="button"
                              onClick={() => handleAddToCart(product)}
                              className="w-full bg-stone-900 hover:bg-stone-800 text-white text-sm font-medium py-2 rounded-lg transition"
                          >
                            Add to Order
                          </button>
                        </div>
                      </div>
                  );
                })}
              </div>
            </section>

            {/* Step 3: Order Summary & Checkout Form */}
            <aside className="bg-white rounded-xl border border-stone-200 p-4 sm:p-5 shadow-sm h-fit space-y-4">
              <h2 className="text-base font-semibold">3. Your Order &amp; Details</h2>

              {cartWithPrices.length === 0 ? (
                  <p className="text-xs text-stone-500">No items added yet.</p>
              ) : (
                  <div className="space-y-3 border-b border-stone-200 pb-4">
                    {cartWithPrices.map((item) => (
                        <div key={item.key} className="text-xs space-y-1">
                          <div className="flex justify-between font-medium">
                            <span>{item.productName}</span>
                            <span>Rs. {item.lineTotal.toFixed(2)}</span>
                          </div>
                          <div className="text-stone-500">
                            {item.selectedSize} • {item.selectedColour} • {item.selectedDesign}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => updateCartQty(item.key, item.quantity - 1)}
                                className="px-2 py-0.5 rounded bg-stone-200 font-bold"
                            >
                              -
                            </button>
                            <span>Qty: {item.quantity}</span>
                            <button
                                type="button"
                                onClick={() => updateCartQty(item.key, item.quantity + 1)}
                                className="px-2 py-0.5 rounded bg-stone-200 font-bold"
                            >
                              +
                            </button>
                          </div>
                        </div>
                    ))}
                  </div>
              )}

              <div className="space-y-1 text-sm">
                <div className="flex justify-between font-semibold">
                  <span>Item Subtotal</span>
                  <span>Rs. {itemSubtotal.toFixed(2)}</span>
                </div>
                <p className="text-[11px] text-stone-500">
                  Delivery charge is added by Admin during order review. Until then,
                  only the item subtotal is shown.
                </p>
              </div>

              <form onSubmit={handlePlaceOrder} className="space-y-3 pt-2">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Your Name *
                  </label>
                  <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Full name"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    WhatsApp Number *
                  </label>
                  <input
                      type="tel"
                      required
                      value={whatsappNumber}
                      onChange={(e) => setWhatsappNumber(e.target.value)}
                      placeholder="e.g. 0771234567"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Delivery Address *
                  </label>
                  <textarea
                      required
                      rows={3}
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Street, town, landmarks"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Notes (Optional)
                  </label>
                  <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Any special instructions"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>

                {submitError && (
                    <p className="text-xs text-red-600 font-medium">{submitError}</p>
                )}

                <button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-400 text-white font-semibold py-2.5 rounded-lg text-sm transition"
                >
                  {submitting ? "Saving Order..." : "Place Order & Open WhatsApp"}
                </button>
              </form>
            </aside>
          </div>
        </div>
      </main>
  );
}