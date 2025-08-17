import { db, functions } from '../config/firebase';
import { 
  doc, 
  setDoc, 
  getDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs
} from 'firebase/firestore';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut,
  getAuth
} from 'firebase/auth';
import { auth } from '../config/firebase';
import { httpsCallable } from 'firebase/functions';

export const createDriverAccount = async (email, password, userData) => {
  try {
    let driverId;
    
    if (password) {
      // If password is provided, create new Firebase Auth user
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      driverId = userCredential.user.uid;
    } else {
      // If no password, use current user's UID
      driverId = auth.currentUser?.uid;
      if (!driverId) {
        throw new Error('No authenticated user found');
      }
    }

    // Step 1: Create initial customer document first (required by the function)
    console.log('🔐 ===== CREATING INITIAL CUSTOMER DOCUMENT =====');
    console.log('🔐 Creating customer document before calling Stripe function...');
    
    const initialCustomerData = {
      id: driverId,
      email: email,
      fullName: userData.fullName || userData.username,
      phoneNumber: userData.phoneNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      // Customer-specific fields (will be updated by Stripe function)
      stripeCustomerId: null, // Will be set by Stripe function
      defaultAddresses: [],
      paymentMethods: [],
      // Link to driver profile
      driverProfileComplete: false, // Will be set to true after driver profile is created
      userType: 'driver'
    };
    
    console.log('🔐 Initial customer data:', JSON.stringify(initialCustomerData, null, 2));
    
    try {
      await setDoc(doc(db, 'customers', driverId), initialCustomerData);
      console.log('🔐 Initial customer document created successfully');
    } catch (customerDocError) {
      console.error('🔐 Failed to create initial customer document:', customerDocError);
      throw customerDocError;
    }
    
    // Step 2: Create Stripe Customer via Firebase Function
    console.log('🔐 ===== STRIPE CUSTOMER CREATION START =====');
    console.log('🔐 Driver ID:', driverId);
    console.log('🔐 Email:', email);
    console.log('🔐 User data:', JSON.stringify(userData, null, 2));
    console.log('🔐 Functions object type:', typeof functions);
    console.log('🔐 Functions object:', functions);
    console.log('🔐 Functions region:', functions.region);
    console.log('🔐 Functions app:', functions.app);
    console.log('🔐 Available functions:', Object.keys(functions));
    
    // Check if function exists before calling
    console.log('🔐 Checking if createStripeCustomer function exists...');
    
    let stripeCustomerId; // Declare variable outside try block
    
    try {
      console.log('🔐 Creating function reference...');
      const createStripeCustomerAsDriver = httpsCallable(functions, 'createStripeCustomerAsDriver');
      console.log('🔐 Function reference created successfully:', typeof createStripeCustomerAsDriver);
      console.log('🔐 Function reference:', createStripeCustomerAsDriver);
      
      // Prepare the data being sent - new function handles httpsCallable wrapper correctly
      const functionData = {
        customerData: {
          email: email,
          username: userData.username,
          metadata: {
            firebaseUid: driverId,
            userType: 'driver'
          }
        }
      };
      
      console.log('🔐 Data being sent to function:', JSON.stringify(functionData, null, 2));
      console.log('🔐 Calling createStripeCustomerAsDriver function...');
      
      const stripeResult = await createStripeCustomerAsDriver(functionData);
      
      console.log('🔐 Function call completed successfully!');
      console.log('🔐 Stripe result type:', typeof stripeResult);
      console.log('🔐 Stripe result:', JSON.stringify(stripeResult, null, 2));
      console.log('🔐 Stripe result.data:', stripeResult.data);
      console.log('🔐 Stripe result.data.customer:', stripeResult.data?.customer);
      
      if (!stripeResult.data?.customer) {
        throw new Error('Stripe result missing customer data');
      }
      
      const stripeCustomer = stripeResult.data.customer;
      stripeCustomerId = stripeCustomer.id; // Assign to the outer variable
      
      console.log('🔐 Stripe customer extracted successfully');
      console.log('🔐 Customer ID:', stripeCustomerId);
      console.log('🔐 Customer object:', JSON.stringify(stripeCustomer, null, 2));
      console.log('🔐 ===== STRIPE CUSTOMER CREATION SUCCESS =====');
      
    } catch (stripeError) {
      console.error('🔐 ===== STRIPE CUSTOMER CREATION FAILED =====');
      console.error('🔐 Error type:', typeof stripeError);
      console.error('🔐 Error constructor:', stripeError.constructor.name);
      console.error('🔐 Error code:', stripeError.code);
      console.error('🔐 Error message:', stripeError.message);
      console.error('🔐 Error details:', stripeError.details);
      console.error('🔐 Full error object:', JSON.stringify(stripeError, null, 2));
      
      // Check if it's a Firebase Functions error
      if (stripeError.code && stripeError.code.startsWith('functions/')) {
        console.error('🔐 This is a Firebase Functions error');
        console.error('🔐 Function error code:', stripeError.code);
        console.error('🔐 Function error message:', stripeError.message);
      }
      
      // Check if it's a network/HTTP error
      if (stripeError.message && stripeError.message.includes('network')) {
        console.error('🔐 This appears to be a network error');
      }
      
      console.error('🔐 ===== END ERROR DETAILS =====');
      throw stripeError;
    }

    // Step 3: Create driver document with Stripe customer reference
    console.log('🔐 ===== CREATING DRIVER PROFILE =====');
    console.log('🔐 Stripe Customer ID for driver profile:', stripeCustomerId);
    
    const driverData = {
      id: driverId,
      email: email,
      username: userData.username,
      fullName: userData.fullName || userData.username,
      phoneNumber: userData.phoneNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isAvailable: true,
      currentOrderId: null,
      role: "",
      stripeAccountStatus: "pending",
      stripeConnectAccountId: "",
      // Link to customer profile
      stripeCustomerId: stripeCustomerId,
      customerProfileComplete: true
    };
    
    console.log('🔐 Driver data prepared:', JSON.stringify(driverData, null, 2));

    // Step 4: Create customer document with Stripe customer ID
    console.log('🔐 ===== CREATING CUSTOMER PROFILE =====');
    console.log('🔐 Stripe Customer ID for customer profile:', stripeCustomerId);
    
    const customerData = {
      id: driverId,
      email: email,
      fullName: userData.fullName || userData.username,
      phoneNumber: userData.phoneNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      // Customer-specific fields with Stripe integration
      stripeCustomerId: stripeCustomerId,
      defaultAddresses: [],
      paymentMethods: [],
      // Link to driver profile
      driverProfileComplete: true,
      userType: 'driver'
    };
    
    console.log('🔐 Customer data prepared:', JSON.stringify(customerData, null, 2));

    // Create both profiles simultaneously
    console.log('🔐 ===== SAVING PROFILES TO FIRESTORE =====');
    console.log('🔐 About to save driver profile to: drivers/', driverId);
    console.log('🔐 About to save customer profile to: customers/', driverId);
    
    try {
      await Promise.all([
        setDoc(doc(db, 'drivers', driverId), driverData),
        setDoc(doc(db, 'customers', driverId), customerData)
      ]);
      
      console.log('🔐 Both profiles saved successfully to Firestore');
      console.log('✅ Created both driver and customer profiles with Stripe customer for user:', driverId);
      console.log('✅ Stripe Customer ID:', stripeCustomerId);
      console.log('🔐 ===== PROFILE CREATION COMPLETE =====');
      
      // Verify profile was actually created
      console.log('🔐 Verifying profile was created...');
      const createdProfile = await getDriverProfile(driverId);
      if (createdProfile) {
        console.log('🔐 Profile verification successful:', createdProfile.id);
        console.log('🔐 Profile data:', {
          id: createdProfile.id,
          email: createdProfile.email,
          username: createdProfile.username,
          stripeCustomerId: createdProfile.stripeCustomerId
        });
      } else {
        console.error('🔐 Profile verification failed - profile not found after creation');
        console.error('🔐 Expected driver ID:', driverId);
        throw new Error('Profile verification failed - profile not found after creation');
      }
      
    } catch (firestoreError) {
      console.error('🔐 ===== FIRESTORE SAVE FAILED =====');
      console.error('🔐 Error saving profiles:', firestoreError);
      console.error('🔐 Firestore error code:', firestoreError.code);
      console.error('🔐 Firestore error message:', firestoreError.message);
      throw firestoreError;
    }

    return driverData;
  } catch (error) {
    // Don't log email-already-in-use errors since they're handled by the modal
    if (error.code !== 'auth/email-already-in-use') {
      console.error('Error creating driver account:', error);
      
      // Add specific error details for debugging
      if (error.code === 'functions/invalid-argument') {
        console.error('🔐 Invalid argument error details:', {
          error: error.message,
          details: error.details,
          code: error.code
        });
      }
    }
    throw error;
  }
};

export const loginDriver = async (email, password) => {
  try {
    // Use Firebase Auth to sign in
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;

    // Get driver data from Firestore
    const driverData = await getDriverProfile(user.uid);
    
    if (!driverData) {
      throw new Error('Driver profile not found');
    }

    return driverData;
  } catch (error) {
    console.error('Error logging in driver:', error);
    throw error;
  }
};

export const logoutDriver = async () => {
  try {
    await signOut(auth);
    return true;
  } catch (error) {
    console.error('Error logging out driver:', error);
    throw error;
  }
};

export const getDriverProfile = async (driverId) => {
  try {
    console.log('🔐 getDriverProfile called for ID:', driverId);
    const driverRef = doc(db, 'drivers', driverId);
    console.log('🔐 Driver reference created for collection: drivers, document:', driverId);
    
    const driverSnap = await getDoc(driverRef);
    console.log('🔐 Driver snapshot exists:', driverSnap.exists());
    
    if (driverSnap.exists()) {
      const profileData = { id: driverSnap.id, ...driverSnap.data() };
      console.log('🔐 Driver profile found:', profileData.id);
      return profileData;
    } else {
      console.warn('🔐 Driver profile does not exist for ID:', driverId);
      return null;
    }
  } catch (error) {
    console.error('🔐 Error getting driver profile:', error);
    throw error;
  }
};

export const getCustomerProfile = async (customerId) => {
  try {
    const customerRef = doc(db, 'customers', customerId);
    const customerSnap = await getDoc(customerRef);
    
    if (customerSnap.exists()) {
      return { id: customerSnap.id, ...customerSnap.data() };
    } else {
      return null;
    }
  } catch (error) {
    console.error('Error getting customer profile:', error);
    throw error;
  }
};



export const updateDriverProfile = async (driverId, updates) => {
  try {
    const driverRef = doc(db, 'drivers', driverId);
    await updateDoc(driverRef, {
      ...updates,
      updatedAt: new Date().toISOString()
    });
    return true;
  } catch (error) {
    console.error('Error updating driver profile:', error);
    throw error;
  }
};

export const updateDriverAvailability = async (driverId, isAvailable) => {
  try {
    const driverRef = doc(db, 'drivers', driverId);
    
    await updateDoc(driverRef, {
      isAvailable,
      updatedAt: new Date().toISOString()
    });

    return true;
  } catch (error) {
    console.error('Error updating driver availability:', error);
    throw error;
  }
};

export const updateDriverLocation = async (driverId, location) => {
  try {
    const driverRef = doc(db, 'drivers', driverId);
    
    await updateDoc(driverRef, {
      currentLocation: location,
      updatedAt: new Date().toISOString()
    });

    return true;
  } catch (error) {
    console.error('Error updating driver location:', error);
    throw error;
  }
};

export const getDriverOrders = async (driverId) => {
  try {
    const ordersRef = collection(db, 'orders');
    const q = query(
      ordersRef,
      where('driverId', '==', driverId)
    );
    
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  } catch (error) {
    console.error('Error getting driver orders:', error);
    throw error;
  }
};

export const getDriverWithCustomerProfile = async (driverId) => {
  try {
    const [driverDoc, customerDoc] = await Promise.all([
      getDoc(doc(db, 'drivers', driverId)),
      getDoc(doc(db, 'customers', driverId))
    ]);

    const driverData = driverDoc.exists() ? { id: driverDoc.id, ...driverDoc.data() } : null;
    const customerData = customerDoc.exists() ? { id: customerDoc.id, ...customerDoc.data() } : null;

    return {
      driver: driverData,
      customer: customerData,
      hasBothProfiles: !!(driverData && customerData)
    };
  } catch (error) {
    console.error('Error getting driver with customer profile:', error);
    throw error;
  }
}; 