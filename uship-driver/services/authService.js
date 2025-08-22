import { db } from '../config/firebase';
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


// This function is now simplified to just create basic documents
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

    console.log('🔐 ===== CREATING BASIC DRIVER AND CUSTOMER PROFILES =====');
    console.log('🔐 Driver ID:', driverId);
    console.log('🔐 Email:', email);
    console.log('🔐 User data:', JSON.stringify(userData, null, 2));
    
    // Create basic driver and customer documents (no Stripe yet)
    const driverData = {
      id: driverId,
      email: email,
      fullName: userData.fullName,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isAvailable: true,
      currentOrderId: null,
      stripeAccountStatus: "pending",
      stripeConnectAccountId: "",
      stripeCustomerId: null, // Will be set later
      customerProfileComplete: false
    };
    
    const customerData = {
      id: driverId,
      email: email,
      fullName: userData.fullName,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      stripeCustomerId: null, // Will be set later
      defaultAddresses: [],
      paymentMethods: [],
      driverProfileComplete: false,
      userType: 'driver'
    };
    
    // Create both documents in Firestore
    await Promise.all([
      setDoc(doc(db, 'drivers', driverId), driverData),
      setDoc(doc(db, 'customers', driverId), customerData)
    ]);
    
    console.log('🔐 Basic driver and customer documents created successfully');
    console.log('🔐 ===== BASIC PROFILE CREATION COMPLETE =====');
    console.log('🔐 Note: Stripe customer setup will be done separately when needed');

    return driverData;
  } catch (error) {
    console.error('Error creating driver account:', error);
    throw error;
  }
};

// New function to create Stripe customer (can be called later when needed)
export const createStripeCustomerForDriver = async (driverId, email, fullName) => {
  try {
    console.log('🔐 ===== CREATING STRIPE CUSTOMER FOR EXISTING DRIVER =====');
    console.log('🔐 Driver ID:', driverId);
    console.log('🔐 Email:', email);
    console.log('🔐 Full Name:', fullName);
    
    // Create fresh functions instance (same pattern as ProfileScreen)
    const functions = getFunctions(app);
    
    // Create Stripe Customer via Firebase Function
    const createStripeCustomerAsDriver = httpsCallable(functions, 'createStripeCustomerAsDriver');
    
    const functionData = {
      customerData: {
        email: email,
        fullName: fullName,
        metadata: {
          firebaseUid: driverId,
          userType: 'driver'
        }
      }
    };
    
    console.log('🔐 Calling createStripeCustomerAsDriver function...');
    const stripeResult = await createStripeCustomerAsDriver(functionData);
    
    if (!stripeResult.data?.customer) {
      throw new Error('Stripe result missing customer data');
    }
    
    const stripeCustomer = stripeResult.data.customer;
    const stripeCustomerId = stripeCustomer.id;
    
    console.log('🔐 Stripe customer created successfully:', stripeCustomerId);
    
    // Update both documents with Stripe customer ID
    await Promise.all([
      updateDoc(doc(db, 'drivers', driverId), {
        stripeCustomerId: stripeCustomerId,
        customerProfileComplete: true,
        updatedAt: new Date().toISOString()
      }),
      updateDoc(doc(db, 'customers', driverId), {
        stripeCustomerId: stripeCustomerId,
        driverProfileComplete: true,
        updatedAt: new Date().toISOString()
      })
    ]);
    
    console.log('🔐 Both documents updated with Stripe customer ID');
    console.log('🔐 ===== STRIPE CUSTOMER CREATION COMPLETE =====');
    
    return stripeCustomer;
    
  } catch (error) {
    console.error('🔐 Error creating Stripe customer for driver:', error);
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