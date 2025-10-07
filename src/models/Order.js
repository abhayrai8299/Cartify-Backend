const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  items: [
    {
      productId: Number,
      name: String,
      price: Number,
      image: String,
      quantity: Number,
      discountedPrice: Number,
    },
  ],
  totalAmount: Number,
  shippingFee: Number,
  placedAt: {
    type: Date,
    default: Date.now,
  },
  deliveryDate: {
    type: Date,
    required: true,
  },
  orderId: Number,
});

module.exports = mongoose.model('Order', orderSchema);
