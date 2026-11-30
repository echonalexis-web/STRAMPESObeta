require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User");

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB Connected");
  } catch (error) {
    console.log(error);
    process.exit(1);
  }
};

const createUser = async () => {
  await connectDB();

  try {
    const name = process.argv[2];
    const email = process.argv[3];
    const role = process.argv[4] || "jobseeker"; // Default to 'jobseeker'
    // The password comes from an env var, not argv, so it never lands in
    // shell history or the process list.
    const password = process.env.CREATE_USER_PASSWORD;

    if (!name || !email || !password) {
      console.log(
        "Please provide name and email as arguments and the password in CREATE_USER_PASSWORD."
      );
      console.log(
        "Usage: CREATE_USER_PASSWORD='<password>' node createUser.js <name> <email> [role]"
      );
      return;
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      console.log("A user with this email already exists.");
      // Optionally, you could update the existing user here
      // For now, we'll just exit.
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role,
    });

    // Only the id and role: the full document includes the password hash.
    console.log(`User with role '${role}' created successfully: ${user._id}`);
  } catch (error) {
    console.error("Error creating user:", error.message);
  } finally {
    mongoose.disconnect();
    console.log("MongoDB Disconnected");
  }
};

createUser();
