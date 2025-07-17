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

    // Create driver document with the same structure as before
    const driverData = {
      id: driverId,
      email: email,
      username: userData.username,
      phoneNumber: userData.phoneNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isAvailable: true,
      currentOrderId: null,
      role: "",
      stripeAccountStatus: "pending",
      stripeConnectAccountId: ""
    };

    await setDoc(doc(db, 'drivers', driverId), driverData);

    return driverData;
  } catch (error) {
    console.error('Error creating driver account:', error);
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
    const driverRef = doc(db, 'drivers', driverId);
    const driverSnap = await getDoc(driverRef);
    
    if (driverSnap.exists()) {
      return { id: driverSnap.id, ...driverSnap.data() };
    } else {
      return null;
    }
  } catch (error) {
    console.error('Error getting driver profile:', error);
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