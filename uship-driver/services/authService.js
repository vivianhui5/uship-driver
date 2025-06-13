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

export const createDriverAccount = async (email, password, userData) => {
  try {
    // Create a unique ID for the driver
    const driverId = `driver_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // Create driver document
    const driverData = {
      id: driverId,
      email: email,
      password: password, // Note: In a real app, this should be hashed
      username: userData.username,
      phoneNumber: userData.phoneNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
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
    // Query for driver with matching email
    const driversRef = collection(db, 'drivers');
    const q = query(driversRef, where('email', '==', email));
    const querySnapshot = await getDocs(q);

    if (querySnapshot.empty) {
      throw new Error('Driver account not found');
    }

    const driverDoc = querySnapshot.docs[0];
    const driverData = driverDoc.data();

    // Check password (in a real app, this should use proper password hashing)
    if (driverData.password !== password) {
      throw new Error('Invalid password');
    }

    return driverData;
  } catch (error) {
    console.error('Error logging in driver:', error);
    throw error;
  }
};

export const logoutDriver = async () => {
  // Since we're not using Firebase Auth, this is just a placeholder
  return true;
};

export const getDriverProfile = async (driverId) => {
  try {
    const driverDoc = await getDoc(doc(db, 'drivers', driverId));
    
    if (!driverDoc.exists()) {
      throw new Error('Driver not found');
    }

    return driverDoc.data();
  } catch (error) {
    console.error('Error getting driver profile:', error);
    throw error;
  }
};

export const updateDriverProfile = async (driverId, updateData) => {
  try {
    const driverRef = doc(db, 'drivers', driverId);
    
    await updateDoc(driverRef, {
      ...updateData,
      updatedAt: new Date().toISOString()
    });

    const updatedDoc = await getDoc(driverRef);
    return updatedDoc.data();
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