const express = require('express');
const dotenv = require('dotenv');
const connectDB = require('./src/config/database');
const { authenticateUser } = require('./src/middlewares/auth');
const { registerValidation, loginValidation } = require('./src/utils/validation');
const { validationResult } = require('express-validator');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('./src/models/user');
const axios = require('axios');
const cookieParser = require('cookie-parser');
const { loginAdmin } = require('./src/controllers/adminController'); 
const Cart = require('./src/models/Cart');
const Product = require('./src/models/Product'); 
const Order = require('./src/models/Order');
dotenv.config();
const app = express();
const PORT =process.env.PORT || 8080;


connectDB();

const cors = require('cors');
app.use(cors({
  origin: '*',
  credentials: true
}));

app.use(express.json());
app.use(cookieParser());

let products = []; 

// Register Route
app.post('/register', registerValidation, async (req, res) => {
  const { username, email, password } = req.body;
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await User.create({ username, email, password: hashedPassword });
    res.status(201).json(newUser);
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.email) {
      return res.status(409).json({ message: 'Email already registered. Please login or use a different email.' });
    }

    res.status(400).json({ message: error.message });
  }
});
// Login Route
app.post('/login', loginValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { email, password } = req.body;
  const user = await User.findOne({ email });

  if (!user) return res.status(404).json({ message: 'User not found' });

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) return res.status(400).json({ message: 'Invalid ' });
  const token = jwt.sign({ id: user._id, role: user.role, username: user.username  }, process.env.JWT_SECRET, { expiresIn: '4h' });

  const now = new Date();
  if (!user.lastLogin || user.lastLogin.toDateString() !== now.toDateString()) {
    user.credits += 10;
  }

  if (!user.profileComplete) {
    user.credits += 50;
    user.profileComplete = true;
  }

  user.lastLogin = now;
  await user.save();

  res.json({
    token,
    role: user.role,
  });
});

// Product Save Route
app.post('/products/save', (req, res) => {
  const incoming = req.body;

  if (!Array.isArray(incoming)) {
    return res.status(400).json({ message: 'Invalid data format. Expected an array.' });
  }

  // Save only if products array is empty
  if (products.length === 0) {
    products = [...incoming];
    return res.status(200).json({ message: 'Products saved to backend.', count: products.length });
  } else {
    return res.status(200).json({ message: 'Products already exist. Skipped saving.' });
  }
});

// POST /cart/sync
app.post('/cart/sync', authenticateUser(), async (req, res) => {
  const userId = req.user.id;
  const { items } = req.body;

  try {
    let cart = await Cart.findOne({ user: userId });
    if (!cart) {
      cart = await Cart.create({ user: userId, items });
    } else {
      cart.items = items;
      await cart.save();
    }

    res.status(200).json({ message: 'Cart synced' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Cart sync failed' });
  }
});

// POST /cart/clear
app.post('/cart/clear', authenticateUser(), async (req, res) => {
  try {
    const cart = await Cart.findOne({ user: req.user.id });
    if (cart) {
      cart.items = [];
      await cart.save();
    }
    res.json({ message: 'Cart cleared' });
  } catch {
    res.status(500).json({ message: 'Failed to clear cart' });
  }
});

// POST /cart/update
app.put('/cart/update', authenticateUser(), async (req, res) => {
  const userId = req.user.id;
  const { productId, change } = req.body;

  try {
    const cart = await Cart.findOne({ user: userId });
    if (!cart) return res.status(404).json({ message: 'Cart not found' });

    const item = cart.items.find(i => i.productId === productId);
    if (!item) return res.status(404).json({ message: 'Item not in cart' });

    item.quantity += change;

    if (item.quantity <= 0) {
      cart.items = cart.items.filter(i => i.productId !== productId);
    }

    await cart.save();
    res.json({ message: 'Cart updated', cart });
  } catch (err) {
    console.error('Cart quantity update failed:', err);
    res.status(500).json({ message: 'Error updating item quantity' });
  }
});


// GET /cart
app.get('/cart', authenticateUser(), async (req, res) => {
  try {
    const cart = await Cart.findOne({ user: req.user.id });
    res.json(cart ? cart.items : []);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch cart' });
  }
});

//  POST Add to cart  
app.post('/cart', authenticateUser(), async (req, res) => {
  const userId = req.user.id;
  const { productId, name, price, image, quantity } = req.body;

  try {
    let cart = await Cart.findOne({ user: userId });

    if (!cart) {
      cart = await Cart.create({
        user: userId,
        items: [{ productId, name, price, image, quantity }],
      });
    } else {
      const itemIndex = cart.items.findIndex(item => item.productId === productId);
      if (itemIndex > -1) {
        cart.items[itemIndex].quantity += quantity;
      } else {
        cart.items.push({ productId, name, price, image, quantity });
      }
      await cart.save();
    }

    res.status(200).json({ message: 'Cart updated', cart });
  } catch (err) {
    console.error('Cart update failed:', err);
    res.status(500).json({ message: 'Error updating cart' });
  }
});
// GET /orders/history
app.get('/orders/history', authenticateUser(), async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user.id }).sort({ placedAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch orders' });
  }
});

// POST /orders
app.post('/orders', authenticateUser(), async (req, res) => {
  const userId = req.user.id;
  const { items, totalAmount, shippingFee, placedAt,deliveryDate } = req.body;

  try {
    const order = await Order.create({
      user: userId,
      items,
      totalAmount,
      shippingFee,
      placedAt,
      deliveryDate,
      orderId: Date.now(),
    });

    res.status(201).json({ message: 'Order placed successfully', orderId: order.orderId });
  } catch (err) {
    console.error('Order save failed:', err);
    res.status(500).json({ message: 'Failed to place order' });
  }
});



// Dashboard
app.get('/dashboard', authenticateUser(), async (req, res) => {
  const user = await User.findById(req.user.id).select('-password');
  res.json(user);
});

// Admin Routes
app.get('/admin/users', authenticateUser(['admin']), async (req, res) => {
  const users = await User.find();
  res.json(users);
});

// Admin Login Route
app.post('/admin/login', loginAdmin,loginValidation, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { email, password } = req.body;
  const admin = await User.findOne({ email });

  if (!admin) return res.status(404).json({ message: 'Admin not found' });

  if (admin.role !== 'admin') {
    return res.status(403).json({ message: 'Not authorized as admin' });
  }

  const isMatch = await bcrypt.compare(password, "test@12345");
  if (!isMatch) return res.status(400).json({ message: 'Invalid ' });

  const token = jwt.sign({ id: admin._id, role: admin.role, username: admin.username  }, process.env.JWT_SECRET, { expiresIn: '4h' });

  res.json({ token });
});



app.post('/products/save', async (req, res) => {
  try {
    const existingCount = await Product.countDocuments();
    if (existingCount > 0) {
      return res.status(200).json({ message: 'Products already exist in DB.' });
    }

    // ✅ Fetch from FakeStore API
    const response = await axios.get('https://fakestoreapi.com/products');
    const fakeProducts = response.data;

    // ✅ Save to MongoDB
    await Product.insertMany(fakeProducts);

    res.status(201).json({ message: 'Products saved from FakeStore API.', count: fakeProducts.length });
  } catch (err) {
    console.error('Error saving products from API:', err);
    res.status(500).json({ message: 'Failed to fetch/save products' });
  }
});

app.get('/products', async (req, res) => {
  try {
    const products = await Product.find();
    res.json(products);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch products' });
  }
});

app.get('/admin/products', authenticateUser(['admin']), async (req, res) => {
  try {
    const products = await Product.find();
    res.json(products);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch products' });
  }
});

// ✅ Delete a product
app.delete('/admin/products/:id', authenticateUser(['admin']), async (req, res) => {
  try {
    await Product.findByIdAndDelete(req.params.id);
    res.json({ message: 'Product deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete product' });
  }
});

// ✅ Update a product
app.put('/admin/products/:id', authenticateUser(['admin']), async (req, res) => {
  try {
    const updated = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: 'Failed to update product' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
