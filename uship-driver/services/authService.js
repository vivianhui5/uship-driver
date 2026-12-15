import { db } from '../config/firebase';
import { 
  doc, 
  getDoc
} from 'firebase/firestore';

export const getDriverProfile = async (driverId) => {
  try {
    const driverRef = doc(db, 'drivers', driverId);
    
    const driverSnap = await getDoc(driverRef);
    
    if (driverSnap.exists()) {
      const profileData = { id: driverSnap.id, ...driverSnap.data() };
      return profileData;
    } else {
      console.warn('Driver profile does not exist for ID:', driverId);
      return null;
    }
  } catch (error) {
    console.error('Error getting driver profile:', error);
    throw error;
  }
};

