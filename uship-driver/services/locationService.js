import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { db } from '../config/firebase';
import { doc, updateDoc, onSnapshot, collection, addDoc } from 'firebase/firestore';
import { Platform } from 'react-native';

const LOCATION_TASK_NAME = 'background-location-task';
let locationSubscription = null;
let isPaused = false;

// Store active location subscriptions
const activeSubscriptions = {};

// Define the background task for location tracking
TaskManager.defineTask(LOCATION_TASK_NAME, ({ data, error }) => {
  if (error) {
    console.error('Location task error:', error);
    return;
  }
  if (data) {
    const { locations } = data;
    // Handle location updates in background
    console.log('Background location update:', locations);
  }
});

export const requestLocationPermissions = async () => {
  try {
    console.log('Requesting location permissions...');
    
    // Request foreground permissions first
    const { status: foregroundStatus } = await Location.requestForegroundPermissionsAsync();
    console.log('Foreground permission status:', foregroundStatus);
    
    if (foregroundStatus !== 'granted') {
      throw new Error('Location permission is required for live tracking. Please enable location access in your device settings.');
    }

    // Request background permissions for continuous tracking (optional)
    let backgroundStatus = 'denied';
    try {
      const backgroundResult = await Location.requestBackgroundPermissionsAsync();
      backgroundStatus = backgroundResult.status;
      console.log('Background permission status:', backgroundStatus);
    } catch (backgroundError) {
      console.warn('Background location permission request failed:', backgroundError.message);
      // Continue without background permissions
    }

    return {
      foreground: foregroundStatus === 'granted',
      background: backgroundStatus === 'granted'
    };
  } catch (error) {
    console.error('Error requesting location permissions:', error);
    throw new Error(`Location permission error: ${error.message}`);
  }
};

/**
 * Start sharing the driver's live location for a specific order
 * @param {string} orderId - The ID of the order
 * @param {string} driverId - The ID of the driver
 */
export const startLiveLocationSharing = async (orderId, driverId) => {
  try {
    // Request location permissions
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Location permission not granted');
    }
    
    // Get initial location
    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High
    });

    console.log('Initial location coordinates:', {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      timestamp: new Date().toISOString()
    });

    // Update order with initial location
    await updateDoc(doc(db, 'orders', orderId), {
      driverLocation: {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        timestamp: new Date().toISOString()
      }
    });

    // Start watching location
    const subscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 10000, // Update every 10 seconds
        distanceInterval: 10 // Update if moved 10 meters
      },
      async (newLocation) => {
        try {
          console.log('Location update:', {
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude,
            accuracy: newLocation.coords.accuracy,
            speed: newLocation.coords.speed,
            heading: newLocation.coords.heading,
            timestamp: new Date().toISOString()
          });

          await updateDoc(doc(db, 'orders', orderId), {
            driverLocation: {
              latitude: newLocation.coords.latitude,
              longitude: newLocation.coords.longitude,
              timestamp: new Date().toISOString()
            }
          });
        } catch (error) {
          console.error('Error updating driver location:', error);
        }
      }
    );

    // Store subscription for cleanup
    activeSubscriptions[orderId] = subscription;

    return true;
  } catch (error) {
    console.error('Error starting location sharing:', error);
    throw error;
  }
};

/**
 * Stop sharing the driver's live location for a specific order
 * @param {string} orderId - The ID of the order
 */
export const stopLiveLocationSharing = async (orderId) => {
  try {
    // Remove location from order
    await updateDoc(doc(db, 'orders', orderId), {
      driverLocation: null
    });
    
    // Stop location subscription
    if (activeSubscriptions[orderId]) {
      await activeSubscriptions[orderId].remove();
      delete activeSubscriptions[orderId];
    }

    return true;
  } catch (error) {
    console.error('Error stopping location sharing:', error);
    throw error;
  }
};

/**
 * Pause location sharing for a specific order
 * @param {string} orderId - The ID of the order
 */
export const pauseLiveLocationSharing = async (orderId) => {
  try {
    if (activeSubscriptions[orderId]) {
      await activeSubscriptions[orderId].remove();
      delete activeSubscriptions[orderId];
    }

    // Store pause state in Firestore
    await updateDoc(doc(db, 'orders', orderId), {
      locationSharingPaused: true
    });

    return true;
  } catch (error) {
    console.error('Error pausing location sharing:', error);
    throw error;
  }
};

/**
 * Resume location sharing for a specific order
 * @param {string} orderId - The ID of the order
 * @param {string} driverId - The ID of the driver
 */
export const resumeLiveLocationSharing = async (orderId, driverId) => {
  try {
    // Update pause state in Firestore
    await updateDoc(doc(db, 'orders', orderId), {
      locationSharingPaused: false
    });

    // Start a new location subscription
    return await startLiveLocationSharing(orderId, driverId);
  } catch (error) {
    console.error('Error resuming location sharing:', error);
    throw error;
  }
};

/**
 * Get the current driver location for an order
 * @param {string} orderId - The ID of the order
 * @returns {Promise<Object>} The current location object
 */
export const getCurrentDriverLocation = async (orderId) => {
  try {
    const orderDoc = await doc(db, 'orders', orderId).get();
    const orderData = orderDoc.data();
    return orderData.driverLocation || null;
  } catch (error) {
    console.error('Error getting driver location:', error);
    throw error;
  }
};

/**
 * Subscribe to driver location updates for an order
 * @param {string} orderId - The ID of the order
 * @param {Function} callback - Function to call with location updates
 * @returns {Function} Unsubscribe function
 */
export const subscribeToDriverLocation = (orderId, callback) => {
  const unsubscribe = onSnapshot(doc(db, 'orders', orderId), (doc) => {
    const orderData = doc.data();
    if (orderData && orderData.driverLocation) {
      callback(orderData.driverLocation);
    }
  });

  return unsubscribe;
};

export const getCurrentLocation = async () => {
  try {
    const permissions = await requestLocationPermissions();
    if (!permissions.foreground) {
      throw new Error('Location permission not granted');
    }

    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.BestForNavigation,
    });

    console.log('Current location:', {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      speed: location.coords.speed,
      heading: location.coords.heading,
      timestamp: new Date().toISOString()
    });

    return {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      timestamp: new Date()
    };
  } catch (error) {
    console.error('Error getting current location:', error);
    throw error;
  }
};

export const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371; // Radius of the Earth in kilometers
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  const distance = R * c; // Distance in kilometers
  return distance;
};

export const getEstimatedArrivalTime = (driverLocation, destinationCoords, averageSpeed = 50) => {
  if (!driverLocation || !destinationCoords) {
    return null;
  }
  
  const distance = calculateDistance(
    driverLocation.latitude,
    driverLocation.longitude,
    destinationCoords.latitude,
    destinationCoords.longitude
  );
  
  // Calculate ETA based on distance and average speed (km/h)
  const timeInHours = distance / averageSpeed;
  const timeInMinutes = Math.round(timeInHours * 60);
  
  const eta = new Date();
  eta.setMinutes(eta.getMinutes() + timeInMinutes);
  
  const result = {
    distance: distance,
    estimatedMinutes: timeInMinutes,
    estimatedArrival: eta
  };
  
  return result;
}; 