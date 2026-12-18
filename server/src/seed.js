import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "./config/db.js";
import User from "./models/User.js";
import Inventory from "./models/Inventory.js";
import BloodRequest from "./models/BloodRequest.js";
import Appointment from "./models/Appointment.js";
import { BLOOD_GROUPS } from "./utils/blood.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cities = JSON.parse(fs.readFileSync(path.join(__dirname, "data/cities.json"), "utf8"));

const FIRST_NAMES_M = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Reyansh", "Kabir", "Rohan", "Siddharth", "Karan",
  "Dev", "Pranav", "Nikhil", "Rahul", "Saurabh", "Harsh", "Aryan", "Dhruv", "Ishaan", "Kunal",
  "Manish", "Nitin", "Omkar", "Parth", "Rajesh", "Rishabh", "Sachin", "Tanmay", "Uday", "Varun",
  "Yash", "Abhishek", "Akash", "Aniket", "Ashish", "Bhavesh", "Chetan", "Darshan", "Deepak", "Gaurav",
  "Hemant", "Jayesh", "Kartik", "Lakshay", "Mayank", "Mohit", "Naveen", "Pankaj", "Piyush", "Prashant",
  "Raghav", "Rajat", "Rakesh", "Ritesh", "Rohit", "Sagar", "Sandeep", "Sanjay", "Shubham", "Sumit",
  "Suraj", "Tarun", "Tushar", "Vaibhav", "Vikram", "Vinay", "Vishal", "Vivek", "Yogesh", "Zaid"
];
const FIRST_NAMES_F = [
  "Priya", "Ananya", "Sneha", "Kavya", "Diya", "Isha", "Meera", "Neha", "Pooja", "Riya",
  "Shruti", "Tanvi", "Aarti", "Nandini", "Divya", "Aditi", "Aishwarya", "Akanksha", "Amrita", "Anjali",
  "Aparna", "Archana", "Bhavna", "Chaitali", "Deepika", "Esha", "Gauri", "Harshita", "Jhanvi", "Jyoti",
  "Kajal", "Kanika", "Kiran", "Komal", "Kriti", "Lavanya", "Madhuri", "Mansi", "Meenakshi", "Monika",
  "Namrata", "Navya", "Nikita", "Nisha", "Pallavi", "Payal", "Prachi", "Pragati", "Radhika", "Rashmi",
  "Rekha", "Ritu", "Roshni", "Sakshi", "Saloni", "Sana", "Sanika", "Seema", "Shalini", "Shikha",
  "Shivani", "Shreya", "Simran", "Sonali", "Srishti", "Swati", "Tejaswini", "Trisha", "Vaishnavi", "Vidya"
];
const LAST_NAMES = [
  "Sharma", "Verma", "Patel", "Deshmukh", "Kulkarni", "Nair", "Reddy", "Iyer", "Gupta", "Malhotra",
  "Singh", "Joshi", "Rao", "Chauhan", "Mehta", "Banerjee", "Agarwal", "Bhat", "Bhattacharya", "Chatterjee",
  "Choudhary", "Das", "Desai", "Dutta", "Gandhi", "Garg", "Ghoshal", "Gowda", "Hegde", "Jain",
  "Kamble", "Kapoor", "Kashyap", "Kaur", "Khan", "Khanna", "Kohli", "Krishnan", "Kumar", "Mahajan",
  "Menon", "Mishra", "Mukherjee", "Naidu", "Nambiar", "Nayak", "Pandey", "Pawar", "Pillai", "Prasad",
  "Rajan", "Rajput", "Rathore", "Saxena", "Sen", "Sethi", "Shah", "Shetty", "Shinde", "Shukla",
  "Sinha", "Srivastava", "Subramanian", "Tiwari", "Tripathi", "Yadav"
];
const HOSPITAL_PREFIXES = [
  "LifeCare", "City", "Apex", "Metro", "Civil", "RedCross", "Sankalp", "Sanjeevani",
  "Apollo", "CareWell", "Sahyadri", "Medanta", "Fortis", "Lifeline", "Navjeevan", "Arogya"
];

export async function seedDatabase({ disconnectWhenDone = false } = {}) {
  console.log(`Seeding LifeFlow database across ${cities.length} cities (State -> District -> Taluka)...`);
  const passwordHash = await bcrypt.hash("LifeFlow#2026!", 10);

  const coreAccounts = [
    {
      name: "Dr. Meera Nair",
      email: "admin@lifeflow.org",
      role: "admin",
      phone: "+91 98200 10001",
      address: "Central Blood Command, Mumbai",
      state: "Maharashtra",
      district: "Mumbai",
      taluka: "Mumbai City",
      city: "Mumbai",
      pincode: "400001",
      bloodGroup: "O+",
      verified: true,
      emailVerified: true
    },
    {
      name: "Apollo City Blood Bank",
      hospitalName: "Apollo City Blood Bank",
      hospitalLicenseNo: "BB-MH-2024-001",
      hospitalApprovalStatus: "approved",
      email: "hospital@lifeflow.org",
      role: "hospital",
      phone: "+91 98200 20002",
      address: "14 Marine Lines, South Mumbai",
      state: "Maharashtra",
      district: "Mumbai",
      taluka: "Marine Lines",
      city: "Mumbai",
      pincode: "400020",
      location: { lat: 18.9438, lng: 72.8235 },
      verified: true,
      emailVerified: true
    },
    {
      name: "Sahyadri Trauma Center",
      hospitalName: "Sahyadri Trauma Center",
      hospitalLicenseNo: "BB-MH-2024-002",
      hospitalApprovalStatus: "approved",
      email: "sahyadri@lifeflow.org",
      role: "hospital",
      phone: "+91 98200 20003",
      address: "82 Deccan Gymkhana, Pune",
      state: "Maharashtra",
      district: "Pune",
      taluka: "Pune City",
      city: "Pune",
      pincode: "411004",
      location: { lat: 18.5167, lng: 73.8415 },
      verified: true,
      emailVerified: true
    },
    {
      name: "Metro RedCross Blood Center",
      hospitalName: "Metro RedCross Blood Center",
      hospitalLicenseNo: "BB-DL-2026-089",
      hospitalApprovalStatus: "pending",
      email: "pending.hospital@lifeflow.org",
      role: "hospital",
      phone: "+91 98110 55009",
      address: "Sector 14, Dwarka, New Delhi",
      state: "Delhi",
      district: "South West Delhi",
      taluka: "Dwarka",
      city: "New Delhi",
      pincode: "110075",
      verified: false,
      emailVerified: true
    },
    {
      name: "Aarav Sharma",
      email: "donor@lifeflow.org",
      role: "donor",
      gender: "male",
      phone: "+91 98200 30001",
      address: "Bandra West, Mumbai",
      state: "Maharashtra",
      district: "Mumbai",
      taluka: "Bandra",
      city: "Mumbai",
      pincode: "400050",
      location: { lat: 19.0596, lng: 72.8295 },
      bloodGroup: "O-",
      weightKg: 72,
      available: true,
      verified: true,
      emailVerified: true,
      medicalHistory: {
        allergies: "None",
        medications: "None",
        chronicConditions: "None",
        recentSurgeryOrTattoo: false,
        lastUpdatedAt: new Date()
      }
    },
    {
      name: "Rohan Verma",
      email: "seeker@lifeflow.org",
      role: "seeker",
      phone: "+91 98200 40001",
      address: "Andheri East, Mumbai",
      state: "Maharashtra",
      district: "Mumbai",
      taluka: "Andheri",
      city: "Mumbai",
      pincode: "400069",
      bloodGroup: "B+",
      verified: true,
      emailVerified: true
    }
  ];

  await User.bulkWrite(
    coreAccounts.map(({ state, district, taluka, city, pincode, ...rest }) => ({
      updateOne: {
        filter: { email: rest.email },
        update: {
          $set: { state, district, taluka, city, pincode },
          $setOnInsert: { ...rest, passwordHash }
        },
        upsert: true
      }
    })),
    { ordered: false }
  );

  // Bulk seed 1,450 non-repetitive donors + 363 partner hospitals with real State -> District -> Taluka -> Pincode
  const bulkUsers = [];
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    const isFemale = i % 2 === 1;
    const pool = isFemale ? FIRST_NAMES_F : FIRST_NAMES_M;
    const first = pool[(i * 7 + 3) % pool.length];
    const last = LAST_NAMES[(i * 11 + 5) % LAST_NAMES.length];
    const middleInitial = String.fromCharCode(65 + ((i * 13) % 26));
    const fullName = `${first} ${middleInitial}. ${last}`;

    const bloodGroup = BLOOD_GROUPS[i % BLOOD_GROUPS.length];
    const pin = c.pincode || "400001";
    const phoneSuffix = String(100000 + i * 7).slice(-6);
    const state = c.state || "Maharashtra";
    const district = c.district || c.name;
    const taluka = c.taluka || c.name;

    bulkUsers.push({
      updateOne: {
        filter: { email: `donor.city${i + 1}@lifeflow.org` },
        update: {
          $set: {
            name: fullName,
            state,
            district,
            taluka,
            city: c.name,
            pincode: pin,
            address: `${taluka}, ${district}, ${state}`
          },
          $setOnInsert: {
            email: `donor.city${i + 1}@lifeflow.org`,
            passwordHash,
            role: "donor",
            gender: isFemale ? "female" : "male",
            phone: `+91 98${String(10 + (i % 89))}${phoneSuffix}`,
            location: { lat: c.lat, lng: c.lng },
            bloodGroup,
            weightKg: 54 + (i % 28),
            available: i % 5 !== 0,
            verified: i % 3 !== 0,
            emailVerified: true
          }
        },
        upsert: true
      }
    });

    if (i % 4 === 0) {
      const hName = `${HOSPITAL_PREFIXES[(i / 4) % HOSPITAL_PREFIXES.length]} Blood Bank — ${c.name}`;
      bulkUsers.push({
        updateOne: {
          filter: { email: `hospital.city${i + 1}@lifeflow.org` },
          update: {
            $set: {
              name: hName,
              hospitalName: hName,
              state,
              district,
              taluka,
              city: c.name,
              pincode: pin,
              address: `Medical Hub, ${taluka}, ${district}, ${state}`,
              hospitalApprovalStatus: "approved"
            },
            $setOnInsert: {
              email: `hospital.city${i + 1}@lifeflow.org`,
              hospitalLicenseNo: `BB-IN-${String(1000 + i)}`,
              passwordHash,
              role: "hospital",
              phone: `+91 97${String(10 + (i % 89))}${phoneSuffix}`,
              location: {
                lat: Number((c.lat + ((i % 7) - 3) * 0.004).toFixed(4)),
                lng: Number((c.lng + ((i % 5) - 2) * 0.004).toFixed(4))
              },
              verified: true,
              emailVerified: true
            }
          },
          upsert: true
        }
      });
    }
  }

  for (let i = 0; i < bulkUsers.length; i += 500) {
    await User.bulkWrite(bulkUsers.slice(i, i + 500), { ordered: false });
  }

  const hospitals = await User.find({ role: "hospital", hospitalApprovalStatus: "approved" }).select("_id");
  const invOps = [];
  for (let idx = 0; idx < hospitals.length; idx++) {
    const h = hospitals[idx];
    for (let gIdx = 0; gIdx < BLOOD_GROUPS.length; gIdx++) {
      const bloodGroup = BLOOD_GROUPS[gIdx];
      const units = 4 + ((idx * 3 + gIdx * 5) % 28);
      invOps.push({
        updateOne: {
          filter: { hospital: h._id, bloodGroup },
          update: { $setOnInsert: { units } },
          upsert: true
        }
      });
    }
  }
  for (let i = 0; i < invOps.length; i += 800) {
    await Inventory.bulkWrite(invOps.slice(i, i + 800), { ordered: false });
  }

  const [apollo, sahyadri, seeker, aarav] = await Promise.all([
    User.findOne({ email: "hospital@lifeflow.org" }),
    User.findOne({ email: "sahyadri@lifeflow.org" }),
    User.findOne({ email: "seeker@lifeflow.org" }),
    User.findOne({ email: "donor@lifeflow.org" })
  ]);

  if ((await BloodRequest.countDocuments()) === 0 && apollo && sahyadri && seeker && aarav) {
    await BloodRequest.insertMany([
      {
        requester: seeker._id,
        trackingCode: "LF-84920",
        patientName: "Ananya Verma",
        bloodGroup: "O-",
        units: 4,
        unitsRequired: 4,
        unitsPledged: 1,
        unitsFulfilled: 0,
        urgency: "critical",
        hospitalName: "Apollo City Blood Bank",
        address: "14 Marine Lines, South Mumbai",
        contactPhone: "+91 98200 40001",
        normalizedPhone: "919820040001",
        notes: "Emergency trauma surgery — 3 more compatible units needed.",
        status: "partially_matched",
        matchedDonors: [aarav._id],
        pledges: [
          {
            donor: aarav._id,
            donorName: aarav.name,
            donorBloodGroup: aarav.bloodGroup,
            donorPhone: aarav.phone,
            units: 1,
            status: "pledged"
          }
        ]
      },
      {
        requester: apollo._id,
        trackingCode: "LF-51294",
        patientName: "Vikram Joshi",
        bloodGroup: "A+",
        units: 2,
        unitsRequired: 2,
        unitsPledged: 0,
        unitsFulfilled: 0,
        urgency: "urgent",
        hospitalName: "Apollo City Blood Bank",
        address: "14 Marine Lines, South Mumbai",
        contactPhone: "+91 98200 20002",
        normalizedPhone: "919820020002",
        notes: "Scheduled cardiac procedure tomorrow morning.",
        status: "pending"
      },
      {
        requester: seeker._id,
        trackingCode: "LF-30112",
        patientName: "Devika Rao",
        bloodGroup: "B+",
        units: 1,
        unitsRequired: 1,
        unitsPledged: 1,
        unitsFulfilled: 1,
        urgency: "normal",
        hospitalName: "Sahyadri Trauma Center",
        address: "82 Deccan Gymkhana, Pune",
        contactPhone: "+91 98200 40001",
        normalizedPhone: "919820040001",
        status: "fulfilled",
        matchedDonors: [aarav._id],
        pledges: [
          {
            donor: aarav._id,
            donorName: aarav.name,
            donorBloodGroup: aarav.bloodGroup,
            donorPhone: aarav.phone,
            units: 1,
            status: "fulfilled"
          }
        ],
        fulfilledBy: sahyadri._id,
        fulfilledAt: new Date(Date.now() - 86400000)
      }
    ]);
  }

  if ((await Appointment.countDocuments()) === 0 && apollo && aarav) {
    await Appointment.insertMany([
      {
        donor: aarav._id,
        hospital: apollo._id,
        bloodGroup: "O-",
        scheduledFor: new Date(Date.now() + 2 * 86400000),
        status: "scheduled",
        notes: "Morning whole-blood donation slot"
      }
    ]);
  }

  console.log(`Seed complete: ${cities.length} cities, ${hospitals.length} approved hospitals, 1450+ unique donors.`);
  if (disconnectWhenDone) await mongoose.disconnect();
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  connectDB()
    .then(() => seedDatabase({ disconnectWhenDone: true }))
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
