import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { db } from '../config/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { Platform } from 'react-native';

const LOCATION_TASK_NAME = 'background-location-task';
let backgroundTaskStarted = false;

// Store active location subscriptions
const activeSubscriptions = {};

// Define the background task for location tracking
TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  
  if (error) {
    console.error('Background location task error:', error);
    return;
  }
  
  if (data) {
    const { locations } = data;
    const location = locations[0];
    
    if (location) {
      
      // Update all active orders with new location
      try {
        const activeOrders = Object.keys(activeSubscriptions);
        
        if (activeOrders.length === 0) {
          console.warn('No active orders found for background location update');
          return;
        }
        
        for (const orderId of activeOrders) {
          if (activeSubscriptions[orderId] && !activeSubscriptions[orderId].paused) {
            
            const locationData = {
              latitude: location.coords.latitude,
              longitude: location.coords.longitude,
              accuracy: location.coords.accuracy,
              altitude: location.coords.altitude,
              speed: location.coords.speed,
              heading: location.coords.heading,
              timestamp: new Date().toISOString(),
              source: 'background-gps',
              platform: Platform.OS
            };
            
            try {
              await updateDoc(doc(db, 'orders', orderId), {
                driverLocation: locationData,
                lastLocationUpdate: new Date().toISOString()
              });
              
            } catch (firebaseError) {
              console.error(`Firebase update failed for order ${orderId}:`, firebaseError);
              
              // Try to get more details about the error
              if (firebaseError.code) {
                console.error(`Firebase error code: ${firebaseError.code}`);
              }
              if (firebaseError.message) {
                console.error(`Firebase error message: ${firebaseError.message}`);
              }
            }
          }
        }
      } catch (updateError) {
        console.error('Critical error in background location update:', updateError);
      }
    } else {
      console.warn('Background location data received but no location coordinates found');
    }
  } else {
    console.warn('Background location task triggered but no data received');
  }
});

export const requestLocationPermissions = async () => {
  try {
    
    // Request foreground permissions first
    const { status: foregroundStatus } = await Location.requestForegroundPermissionsAsync();
    
    if (foregroundStatus !== 'granted') {
      throw new Error('Location permission is required for live tracking. Please enable location access in your device settings.');
    }

    // Request background permissions for continuous tracking (optional)
    let backgroundStatus = 'denied';
    try {
      const backgroundResult = await Location.requestBackgroundPermissionsAsync();
      backgroundStatus = backgroundResult.status;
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
    
    // First, clear any existing location data for this order
    await updateDoc(doc(db, 'orders', orderId), {
      driverLocation: null
    });
    
    // Request location permissions with better error handling
    const permissions = await requestLocationPermissions();
    if (!permissions.foreground) {
      throw new Error('Location permission not granted. Please enable location access in Settings.');
    }
    
    // Check if location services are enabled
    const isLocationEnabled = await Location.hasServicesEnabledAsync();
    if (!isLocationEnabled) {
      throw new Error('Location services are disabled. Please enable location services in your device settings.');
    }

    // Get initial location with improved options and timeout
    const location = await Location.getCurrentPositionAsync({
      accuracy: Platform.OS === 'ios' ? Location.Accuracy.BestForNavigation : Location.Accuracy.Highest,
      timeout: 20000, // 20 second timeout
      maximumAge: 0, // Force fresh location, no cached data
    });

    // Validate location accuracy
    if (location.coords.accuracy > 100) {
      console.warn('Location accuracy is poor:', location.coords.accuracy, 'meters');
      // Still proceed but log the warning
    }

    const driverLocationData = {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      altitude: location.coords.altitude,
      speed: location.coords.speed,
      heading: location.coords.heading,
      timestamp: new Date().toISOString(),
      source: 'device-gps',
      platform: Platform.OS
    };

    // Update order with initial location
    await updateDoc(doc(db, 'orders', orderId), {
      driverLocation: driverLocationData
    });

    // Start watching location with improved settings
    const subscription = await Location.watchPositionAsync(
      {
        accuracy: Platform.OS === 'ios' ? Location.Accuracy.BestForNavigation : Location.Accuracy.Highest,
        timeInterval: 5000, // Update every 5 seconds for better tracking
        distanceInterval: 5 // Update if moved 5 meters
      },
      async (newLocation) => {
        try {

          // Update order with new location
          const locationData = {
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude,
            accuracy: newLocation.coords.accuracy,
            altitude: newLocation.coords.altitude,
            speed: newLocation.coords.speed,
            heading: newLocation.coords.heading,
            timestamp: new Date().toISOString(),
            source: 'foreground-gps',
            platform: Platform.OS
          };

          await updateDoc(doc(db, 'orders', orderId), {
            driverLocation: locationData,
            lastLocationUpdate: new Date().toISOString()
          });

        } catch (updateError) {
          console.error('Error updating location in Firebase:', updateError);
        }
      }
    );

    // Store subscription for this order
    if (subscription) {
      activeSubscriptions[orderId] = {
        subscription,
        driverId,
        paused: false,
        startedAt: new Date().toISOString()
      };
    } else {
      console.warn('No subscription created for order:', orderId);
      throw new Error('Failed to create location subscription');
    }

    // Also start background location updates for persistent tracking
    await startBackgroundLocationUpdates(orderId, driverId);

    return true;
  } catch (error) {
    console.error('Error starting location sharing:', error);
    
    // Provide more helpful error messages
    if (error.message.includes('Location request failed')) {
      throw new Error('Unable to get your current location. Please ensure location services are enabled and try again.');
    } else if (error.message.includes('timeout')) {
      throw new Error('Location request timed out. Please try again or move to an area with better GPS signal.');
    } else if (error.message.includes('permission')) {
      throw new Error('Location permission is required. Please enable location access in your device settings and try again.');
    }
    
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
    if (activeSubscriptions[orderId] && activeSubscriptions[orderId].subscription) {
      try {
        await activeSubscriptions[orderId].subscription.remove();
      } catch (removeError) {
        console.warn('Error removing subscription (may already be removed):', removeError);
      }
      delete activeSubscriptions[orderId];
    } else if (activeSubscriptions[orderId]) {
      // Subscription object exists but subscription is undefined/null
      console.warn('Subscription object found but subscription is null/undefined for order:', orderId);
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
    
    if (activeSubscriptions[orderId] && activeSubscriptions[orderId].subscription) {
      activeSubscriptions[orderId].paused = true;
      
      // Update Firebase to show location sharing is paused
      await updateDoc(doc(db, 'orders', orderId), {
        locationSharingPaused: true,
        lastLocationUpdate: new Date().toISOString()
      });
    } else {
      console.warn('No valid subscription found for order:', orderId);
    }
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
    
    if (activeSubscriptions[orderId] && activeSubscriptions[orderId].subscription) {
      activeSubscriptions[orderId].paused = false;
      
      // Update Firebase to show location sharing is active
      await updateDoc(doc(db, 'orders', orderId), {
        locationSharingPaused: false,
        lastLocationUpdate: new Date().toISOString()
      });
    } else {
      console.warn('No valid subscription found for order:', orderId);
    }
  } catch (error) {
    console.error('Error resuming location sharing:', error);
    throw error;
  }
};

export const getCurrentLocation = async () => {
  try {
    
    const permissions = await requestLocationPermissions();
    if (!permissions.foreground) {
      throw new Error('Location permission not granted. Please enable location access in Settings.');
    }

    // Check if location services are enabled
    const isLocationEnabled = await Location.hasServicesEnabledAsync();
    if (!isLocationEnabled) {
      throw new Error('Location services are disabled. Please enable location services in your device settings.');
    }

    const location = await Location.getCurrentPositionAsync({
      accuracy: Platform.OS === 'ios' ? Location.Accuracy.BestForNavigation : Location.Accuracy.Highest,
      timeout: 20000, // 20 second timeout
      maximumAge: 5000, // Accept cached location up to 5 seconds old
    });

    // Validate location accuracy
    if (location.coords.accuracy > 100) {
      console.warn('Location accuracy is poor:', location.coords.accuracy, 'meters');
    }

    return {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      altitude: location.coords.altitude,
      speed: location.coords.speed,
      heading: location.coords.heading,
      timestamp: new Date()
    };
  } catch (error) {
    console.error('Error getting current location:', error);
    
    // Provide more helpful error messages
    if (error.message.includes('Location request failed')) {
      throw new Error('Unable to get your current location. Please ensure location services are enabled and try again.');
    } else if (error.message.includes('timeout')) {
      throw new Error('Location request timed out. Please try again or move to an area with better GPS signal.');
    } else if (error.message.includes('permission')) {
      throw new Error('Location permission is required. Please enable location access in your device settings and try again.');
    }
    
    throw error;
  }
};

/**
 * Start background location updates that continue even when app is closed
 * @param {string} orderId - The ID of the order
 * @param {string} driverId - The ID of the driver
 */
export const startBackgroundLocationUpdates = async (orderId, driverId) => {
  try {
    
    // Check if background location is already running
    if (backgroundTaskStarted) {
      return true;
    }
    
    // Check if background location permissions are granted
    let backgroundStatus = 'denied';
    try {
      const backgroundResult = await Location.getBackgroundPermissionsAsync();
      backgroundStatus = backgroundResult.status;
    } catch (permissionError) {
      console.warn('Could not check background permissions:', permissionError.message);
    }
    
    if (backgroundStatus !== 'granted') {
      console.warn('Background location permission not granted. Location will stop when app is closed.');
      
      // Try to request background permissions again
      try {
        const requestResult = await Location.requestBackgroundPermissionsAsync();
        backgroundStatus = requestResult.status;
        
        if (backgroundStatus !== 'granted') {
          console.warn('Background location permission denied. Location will stop when app is closed.');
          return false;
        }
      } catch (requestError) {
        console.warn('Background permission request failed:', requestError.message);
        return false;
      }
    }
    
    // Start background location updates
    try {
      
      const result = await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 10000, // Update every 10 seconds (10000ms)
        // Alternative frequencies:
        // timeInterval: 30000, // Every 30 seconds (more battery efficient)
        // timeInterval: 60000, // Every 1 minute (most battery efficient)
        distanceInterval: 10, // Update if moved 10 meters
        // Alternative distances:
        // distanceInterval: 25, // Every 25 meters (more battery efficient)
        // distanceInterval: 50, // Every 50 meters (most battery efficient)
        foregroundService: {
          notificationTitle: 'BoxRides Driver',
          notificationBody: 'Tracking your location for live delivery updates',
          notificationColor: '#434fa8'
        },
        // Android specific options
        ...(Platform.OS === 'android' && {
          startForeground: true,
          notificationTitle: 'BoxRides Driver',
          notificationBody: 'Tracking your location for live delivery updates',
          notificationColor: '#434fa8'
        })
      });

      // Some platforms don't return a result, so we'll assume success if no error was thrown
      if (result === true || result === undefined || result === null) {
        backgroundTaskStarted = true;
        
        // Store this order as active for background updates
        activeSubscriptions[orderId] = {
          driverId,
          paused: false,
          startedAt: new Date().toISOString()
        };
        
        // Verify the task is actually running by checking TaskManager
        try {
          const isTaskDefined = await TaskManager.isTaskRegisteredAsync(LOCATION_TASK_NAME);
          
          if (!isTaskDefined) {
            console.warn('Task registered but TaskManager shows it as not defined');
          }
        } catch (taskCheckError) {
          console.warn('Could not verify task registration:', taskCheckError.message);
        }
        
        return true;
      } else {
        console.error('Failed to start background location updates - unexpected result:', result);
        return false;
      }
    } catch (startError) {
      console.error('Error starting background location updates:', startError);
      
      // Check if it's a permission issue
      if (startError.message.includes('permission') || startError.message.includes('denied')) {
        console.warn('Permission issue detected. Trying to request permissions again...');
        try {
          const retryResult = await Location.requestBackgroundPermissionsAsync();
          if (retryResult.status === 'granted') {
            // Could implement retry logic here if needed
          }
        } catch (retryError) {
          console.error('Retry permission request failed:', retryError.message);
        }
      }
      
      return false;
    }
  } catch (error) {
    console.error('Unexpected error starting background location updates:', error);
    return false;
  }
};

/**
 * Check if background location updates are currently running
 */
export const isBackgroundLocationRunning = () => {
  return backgroundTaskStarted;
};

/**
 * Check background location permission status and provide detailed info
 */
export const checkBackgroundLocationStatus = async () => {
  try {
    
    // Check foreground permissions
    const foregroundStatus = await Location.getForegroundPermissionsAsync();
    
    // Check background permissions
    const backgroundStatus = await Location.getBackgroundPermissionsAsync();
    
    // Check if task is registered
    const isTaskRegistered = await TaskManager.isTaskRegisteredAsync(LOCATION_TASK_NAME);
    
    // Check if background task is currently running
    const isRunning = backgroundTaskStarted;
    
    const status = {
      foregroundPermission: foregroundStatus.status,
      backgroundPermission: backgroundStatus.status,
      taskRegistered: isTaskRegistered,
      isRunning: isRunning,
      canRequestBackground: foregroundStatus.canAskAgain !== false,
      activeSubscriptions: Object.keys(activeSubscriptions).length
    };
    
    return status;
  } catch (error) {
    console.error('Error checking background location status:', error);
    return { error: error.message };
  }
};

