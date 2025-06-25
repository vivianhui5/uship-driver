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
      lat: 37.7922,
      lon: -122.3964
    },
    destinationAddress: '456 Market St, San Francisco, CA 94103',
    destinationCoords: {
      lat: 37.7909,
      lon: -122.3997
    },
    length: 24,
    width: 18,
    height: 12,
    weight: 25,
    notes: 'Handle with care - fragile items',
    deadline: Timestamp.fromDate(new Date('2024-03-20T15:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-19T10:00:00Z'))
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
      lat: 37.7850,
      lon: -122.4033
    },
    destinationAddress: '321 Howard St, San Francisco, CA 94105',
    destinationCoords: {
      lat: 37.7891,
      lon: -122.3952
    },
    length: 36,
    width: 24,
    height: 18,
    weight: 45,
    notes: 'Large furniture item - requires two people',
    deadline: Timestamp.fromDate(new Date('2024-03-20T16:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-19T11:00:00Z'))
  },
  {
    id: 'order_3',
    userId: 'customer_1',
    userName: 'John Doe',
    userEmail: 'john@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 150.00,
    pickupAddress: '1600 Pennsylvania Ave NW, Washington, DC 20500',
    pickupCoords: {
      lat: 38.8977,
      lon: -77.0365
    },
    destinationAddress: '350 5th Ave, New York, NY 10118',
    destinationCoords: {
      lat: 40.7484,
      lon: -73.9857
    },
    length: 48,
    width: 36,
    height: 24,
    weight: 75,
    notes: 'Office equipment - multiple boxes',
    deadline: Timestamp.fromDate(new Date('2024-03-25T17:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-20T09:00:00Z'))
  },
  {
    id: 'order_4',
    userId: 'customer_2',
    userName: 'Jane Smith',
    userEmail: 'jane@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 120.00,
    pickupAddress: '1 World Trade Center, New York, NY 10007',
    pickupCoords: {
      lat: 40.7127,
      lon: -74.0134
    },
    destinationAddress: '1 Faneuil Hall Sq, Boston, MA 02109',
    destinationCoords: {
      lat: 42.3600,
      lon: -71.0545
    },
    length: 42,
    width: 30,
    height: 20,
    weight: 60,
    notes: 'Art pieces - temperature controlled',
    deadline: Timestamp.fromDate(new Date('2024-03-26T14:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-20T10:00:00Z'))
  },
  {
    id: 'order_5',
    userId: 'customer_1',
    userName: 'John Doe',
    userEmail: 'john@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 180.00,
    pickupAddress: '1400 University Ave, Charlottesville, VA 22903',
    pickupCoords: {
      lat: 38.0336,
      lon: -78.5070
    },
    destinationAddress: '1 Faneuil Hall Sq, Boston, MA 02109',
    destinationCoords: {
      lat: 42.3600,
      lon: -71.0545
    },
    length: 60,
    width: 48,
    height: 36,
    weight: 120,
    notes: 'University research equipment - fragile',
    deadline: Timestamp.fromDate(new Date('2024-03-27T16:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-20T11:00:00Z'))
  },
  {
    id: 'order_6',
    userId: 'customer_2',
    userName: 'Jane Smith',
    userEmail: 'jane@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 90.00,
    pickupAddress: '350 5th Ave, New York, NY 10118',
    pickupCoords: {
      lat: 40.7484,
      lon: -73.9857
    },
    destinationAddress: '1600 Pennsylvania Ave NW, Washington, DC 20500',
    destinationCoords: {
      lat: 38.8977,
      lon: -77.0365
    },
    length: 36,
    width: 24,
    height: 18,
    weight: 45,
    notes: 'Document boxes - confidential',
    deadline: Timestamp.fromDate(new Date('2024-03-28T15:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-20T12:00:00Z'))
  },
  {
    id: 'order_8',
    userId: 'customer_1',
    userName: 'John Doe',
    userEmail: 'john@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 85.00,
    pickupAddress: '1515 University Ave, Charlottesville, VA 22903',
    pickupCoords: {
      lat: 38.0336,
      lon: -78.5070
    },
    destinationAddress: '2 Faneuil Hall Sq, Boston, MA 02109',
    destinationCoords: {
      lat: 42.3600,
      lon: -71.0545
    },
    length: 30,
    width: 20,
    height: 15,
    weight: 35,
    notes: 'University supplies - stackable',
    deadline: Timestamp.fromDate(new Date('2024-03-28T16:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-20T12:30:00Z'))
  },
  // New SF local cluster orders
  {
    id: 'order_9',
    userId: 'customer_2',
    userName: 'Jane Smith',
    userEmail: 'jane@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 40.00,
    pickupAddress: '750 Howard St, San Francisco, CA 94103',
    pickupCoords: {
      lat: 37.7841,
      lon: -122.4008
    },
    destinationAddress: '500 Howard St, San Francisco, CA 94105',
    destinationCoords: {
      lat: 37.7879,
      lon: -122.3947
    },
    length: 20,
    width: 15,
    height: 10,
    weight: 20,
    notes: 'Conference materials - time sensitive',
    deadline: Timestamp.fromDate(new Date('2024-03-20T17:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-19T12:00:00Z'))
  },
  {
    id: 'order_10',
    userId: 'customer_1',
    userName: 'John Doe',
    userEmail: 'john@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 55.00,
    pickupAddress: '747 Howard St, San Francisco, CA 94103',
    pickupCoords: {
      lat: 37.7841,
      lon: -122.4008
    },
    destinationAddress: '505 Howard St, San Francisco, CA 94105',
    destinationCoords: {
      lat: 37.7879,
      lon: -122.3947
    },
    length: 24,
    width: 18,
    height: 12,
    weight: 30,
    notes: 'Event equipment - same day delivery',
    deadline: Timestamp.fromDate(new Date('2024-03-20T17:30:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-19T12:30:00Z'))
  },
  // New NYC-DC cluster orders
  {
    id: 'order_11',
    userId: 'customer_2',
    userName: 'Jane Smith',
    userEmail: 'jane@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 110.00,
    pickupAddress: '285 Fulton St, New York, NY 10007',
    pickupCoords: {
      lat: 40.7127,
      lon: -74.0134
    },
    destinationAddress: '2 Lincoln Memorial Cir NW, Washington, DC 20037',
    destinationCoords: {
      lat: 38.8893,
      lon: -77.0502
    },
    length: 30,
    width: 20,
    height: 15,
    weight: 40,
    notes: 'Museum artifacts - handle with care',
    deadline: Timestamp.fromDate(new Date('2024-03-25T18:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-20T13:00:00Z'))
  },
  {
    id: 'order_12',
    userId: 'customer_1',
    userName: 'John Doe',
    userEmail: 'john@example.com',
    status: 'pending',
    accepted: '',
    bidPrice: 95.00,
    pickupAddress: '200 Vesey St, New York, NY 10281',
    pickupCoords: {
      lat: 40.7146,
      lon: -74.0153
    },
    destinationAddress: '2 Independence Ave SW, Washington, DC 20024',
    destinationCoords: {
      lat: 38.8874,
      lon: -77.0374
    },
    length: 28,
    width: 22,
    height: 16,
    weight: 35,
    notes: 'Financial documents - secure transport',
    deadline: Timestamp.fromDate(new Date('2024-03-25T19:00:00Z')),
    createdAt: Timestamp.fromDate(new Date('2024-03-20T13:30:00Z'))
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