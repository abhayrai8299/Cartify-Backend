const mongoose = require('mongoose');
const User = require('../models/user');
const bcrypt = require('bcryptjs');
const Product = require('../models/Product');

const axios = require('axios');

const fetchAndSeedProducts = async () => {
  try {
    const count = await Product.countDocuments();
    if (count > 0) {
      console.log('ℹ️ Products already exist in DB. Skipping fetch.');
      return;
    }

    console.log('🌐 Fetching products from FakeStore API...');
    const response = await axios.get('https://fakestoreapi.com/products');
    const products = response.data;

    await Product.insertMany(products);
    console.log(`✅ Seeded ${products.length} products to DB.`);
  } catch (err) {
    console.error('❌ Error seeding products:', err.message);
  }
};

const createAdmin = async () => {
  try {
    const existingAdmin = await User.findOne({ role: 'admin' });

    if (existingAdmin) {
      return; 
    }
    const hashedPassword = await bcrypt.hash('test@12345', 10);
    await User.create({
      username: 'admin',
      email: 'admin@gmail.com',
      password: hashedPassword,
      role: 'admin',
    });
    console.log('Default admin created: admin@gmail.com / test@12345');
  } catch (error) {
    console.error('Error while creating admin:', error.message);
  }
};

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('Database connected');

    await createAdmin(); 
    await  fetchAndSeedProducts();
  } catch (error) {
    console.error('Database connection failed:', error.message);
    process.exit(1);
  }
};

module.exports = connectDB;
