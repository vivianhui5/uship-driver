// firebase.js
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { setLogLevel } from 'firebase/app';
import { ref } from 'firebase/storage';

// Enable verbose logging
// setLogLevel('debug');

const firebaseConfig = {
  apiKey: "AIzaSyDZOSWQ-hiIccwcqywwBoBXw7NOEr5CPHo",
  authDomain: "uship-4a210.firebaseapp.com",
  projectId: "uship-4a210",
  storageBucket: "uship-4a210.appspot.com",
  messagingSenderId: "820223089947",
  appId: "1:820223089947:web:5539f68c73d2d3b43007be",
  measurementId: "G-FSBSRP71T5"
};

console.log('Starting Firebase initialization with config:', firebaseConfig);

// Initialize Firebase app
let app;
try {
  if (getApps().length === 0) {
    console.log('Initializing new Firebase app...');
    app = initializeApp(firebaseConfig);
    console.log('Firebase app initialized successfully');
  } else {
    console.log('Using existing Firebase app...');
    app = getApp();
  }
} catch (error) {
  console.error('Firebase app initialization error:', error);
  throw error;
}

// Initialize services
let db, storage;

try {
  console.log('Initializing Firestore...');
  db = getFirestore(app);
  console.log('Firestore initialized:', !!db);
} catch (error) {
  console.error('Firestore initialization error:', error);
  throw error;
}

try {
  console.log('Initializing Firebase Storage...');
  
  // Initialize storage with explicit settings
  storage = getStorage(app);
  
  // Verify storage initialization
  if (!storage) {
    throw new Error('Storage not initialized');
  }
  
  // Log storage details for debugging
  const storageDetails = {
    bucket: storage.bucket,
    app: storage.app.name,
    config: storage.app.options,
    storageBucket: storage.app.options.storageBucket
  };
  
  console.log('Firebase Storage initialized with details:', JSON.stringify(storageDetails, null, 2));

  // Verify bucket configuration
  if (!storage.app.options.storageBucket) {
    throw new Error('Storage bucket not configured. Check your firebase config.');
  }

  // Test bucket access
  const testRef = ref(storage, '.test');
  console.log('Testing storage access with ref:', testRef.fullPath);
  
} catch (error) {
  console.error('Firebase Storage initialization error:', {
    code: error.code,
    message: error.message,
    name: error.name,
    stack: error.stack,
    storageConfig: storage?.app?.options
  });
  throw error;
}

console.log('Firebase initialization complete');

export { db, storage, app };
