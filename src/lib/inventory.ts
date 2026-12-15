export function availableStock(item: { quantity_on_hand: number; quantity_reserved: number }) {
  return Math.round((item.quantity_on_hand - item.quantity_reserved) * 100) / 100;
}

export function needsRestock(item: Parameters<typeof availableStock>[0] & { active: boolean; low_stock_threshold: number }) {
  return item.active && availableStock(item) <= Number(item.low_stock_threshold);
}
