import mongoose from "mongoose";
import Appointment from "../models/Appointment.js";
import AppointmentChallenge from "../models/AppointmentChallenge.js";
import AdminSettings from "../models/AdminSettings.js";
import BlogPost from "../models/BlogPost.js";
import CaseCategory from "../models/CaseCategory.js";
import CatalogSeedState from "../models/CatalogSeedState.js";
import ClinicalCase from "../models/ClinicalCase.js";
import ClinicLocation from "../models/ClinicLocation.js";
import DailyTokenCounter from "../models/DailyTokenCounter.js";
import DoctorProfile from "../models/DoctorProfile.js";
import Treatment from "../models/Treatment.js";
import TreatmentCategory from "../models/TreatmentCategory.js";
import { seedCatalog } from "./seedCatalog.js";

const connectionCacheKey = Symbol.for("sun-dental-house.mongodb.connection");
const connectionCache = globalThis[connectionCacheKey] ??= { promise: undefined };

export async function connectToDatabase() {
  if (connectionCache.promise) return connectionCache.promise;
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured.");
  }

  const connectionPromise = mongoose
    .connect(process.env.MONGODB_URI, {
      dbName: process.env.MONGODB_DATABASE || "sun_dental_house",
      bufferCommands: false,
      serverSelectionTimeoutMS: 5000,
    })
    .then(async () => {
      await Promise.all([
        Appointment.init(),
        AppointmentChallenge.init(),
        AdminSettings.init(),
        BlogPost.init(),
        CaseCategory.init(),
        CatalogSeedState.init(),
        ClinicalCase.init(),
        ClinicLocation.init(),
        DailyTokenCounter.init(),
        DoctorProfile.init(),
        Treatment.init(),
        TreatmentCategory.init(),
      ]);
      await seedCatalog();
      return mongoose.connection;
    })
    .catch((error) => {
      if (connectionCache.promise === connectionPromise) {
        connectionCache.promise = undefined;
      }
      throw error;
    });
  connectionCache.promise = connectionPromise;
  return connectionPromise;
}

export async function disconnectFromDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  connectionCache.promise = undefined;
}
