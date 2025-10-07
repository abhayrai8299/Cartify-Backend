const mongoose = require('mongoose');

const cartSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true },
  items: [
    {
      productId: Number,
      name: String,
      price: Number,
      image: String,
      quantity: Number,
    }
  ]
});

module.exports = mongoose.model('Cart', cartSchema);