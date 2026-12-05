const config = require('../config');
const { Cart } = require('../models');
const { money } = require('../utils/helpers');

const deliveryFor = (subtotal) => (subtotal > 0 && subtotal < config.delivery.freeOver ? config.delivery.fee : 0);

// Builds the cart answer the frontend shows (live price and stock from the products collection).
async function cartView(userId) {
  const cart = await Cart.findOne({ userId }).populate('items.product');
  const items = (cart?.items || []).filter((i) => i.product).map((i) => {
    const p = i.product;
    const available = p.isActive && p.stockQuantity >= i.quantity;
    return {
      productId: p.seq, name: p.name, image: p.image, price: p.price, quantity: i.quantity,
      subtotal: money(p.price * i.quantity), stockQuantity: p.stockQuantity, available, requiresPrescription: p.requiresPrescription
    };
  });
  const subtotal = money(items.reduce((s, i) => s + i.subtotal, 0));
  const deliveryFee = deliveryFor(subtotal);
  return {
    items, itemCount: items.reduce((n, i) => n + i.quantity, 0), subtotal, deliveryFee, total: money(subtotal + deliveryFee),
    requiresPrescription: items.some((i) => i.requiresPrescription)
  };
}
module.exports = { cartView, deliveryFor };
