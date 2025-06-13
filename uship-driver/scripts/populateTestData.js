const { initializeApp } = require('firebase/app');
const { getFirestore, collection, addDoc, doc, setDoc, Timestamp } = require('firebase/firestore');

// Firebase config - using the same config as the main app
const firebaseConfig = {
  apiKey: "AIzaSyDZOSWQ-hiIccwcqywwBoBXw7NOEr5CPHo",
  authDomain: "uship-4a210.firebaseapp.com",
  projectId: "uship-4a210",
  storageBucket: "uship-4a210.appspot.com",
  messagingSenderId: "820223089947",
  appId: "1:820223089947:web:5539f68c73d2d3b43007be",
  measurementId: "G-FSBSRP71T5"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// Test data
const testCustomers = [
  {
    id: 'customer_1',
    email: 'john.doe@example.com',
    username: 'John Doe',
    phoneNumber: '+1234567890',
    address: {
      street: '123 Main St',
      city: 'New York',
      state: 'NY',
      zipCode: '10001',
      coordinates: {
        latitude: 40.7128,
        longitude: -74.0060
      }
    },
    createdAt: Timestamp.fromDate(new Date('2024-01-01T00:00:00Z')),
    updatedAt: Timestamp.fromDate(new Date('2024-01-01T00:00:00Z'))
  },
  {
    id: 'customer_2',
    email: 'jane.smith@example.com',
    username: 'Jane Smith',
    phoneNumber: '+1987654321',
    address: {
      street: '456 Park Ave',
      city: 'Los Angeles',
      state: 'CA',
      zipCode: '90001',
      coordinates: {
        latitude: 34.0522,
        longitude: -118.2437
      }
    },
    createdAt: Timestamp.fromDate(new Date('2024-01-02T00:00:00Z')),
    updatedAt: Timestamp.fromDate(new Date('2024-01-02T00:00:00Z'))
  }
];

// Test Orders
const testOrders = [
  {
    id: 'order_1',
    userId: 'customer_1',
    userName: 'John Doe',
    userEmail: 'john@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 45.00,
    pickupAddress: '123 Main St, San Francisco, CA 94105',
    pickupCoords: {
      lat: 37.7749,
      lon: -122.4194
    },
    destinationAddress: '456 Market St, San Francisco, CA 94103',
    destinationCoords: {
      lat: 37.7879,
      lon: -122.4075
    },
    length: 24,
    width: 18,
    height: 12,
    weight: 25,
    notes: 'Handle with care - fragile items',
    deadline: Timestamp.fromDate(new Date('2024-03-20T15:00:00Z')),  // Fixed deadline
    createdAt: Timestamp.fromDate(new Date('2024-03-19T10:00:00Z'))  // Fixed creation date
  },
  {
    id: 'order_2',
    userId: 'customer_2',
    userName: 'Jane Smith',
    userEmail: 'jane@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 35.00,
    pickupAddress: '789 Mission St, San Francisco, CA 94103',
    pickupCoords: {
      lat: 37.7833,
      lon: -122.4167
    },
    destinationAddress: '321 Howard St, San Francisco, CA 94105',
    destinationCoords: {
      lat: 37.7885,
      lon: -122.3977
    },
    length: 36,
    width: 24,
    height: 18,
    weight: 45,
    notes: 'Large furniture item - requires two people',
    deadline: Timestamp.fromDate(new Date('2026-03-21T18:00:00Z')),  // Fixed deadline
    createdAt: Timestamp.fromDate(new Date('2024-03-19T11:00:00Z'))  // Fixed creation date
  }
];



async function populateTestData() {
  try {
    console.log('Starting to populate test data...');

    // Add customers
    console.log('\nAdding customers...');
    for (const customer of testCustomers) {
      await setDoc(doc(db, 'customers', customer.id), customer);
      console.log(`Added customer: ${customer.username}`);
    }

    // Add orders
    console.log('\nAdding orders...');
    for (const order of testOrders) {
      await setDoc(doc(db, 'orders', order.id), order);
      console.log(`Added order: ${order.id}`);
    }


    console.log('\nTest data population completed successfully!');
  } catch (error) {
    console.error('Error populating test data:', error);
  }
}

// Run the population script
populateTestData();