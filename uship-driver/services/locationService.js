import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { db, app } from '../config/firebase';
import { doc, updateDoc, onSnapshot, collection, addDoc, getDoc } from 'firebase/firestore';
import { Platform } from 'react-native';
import { getFunctions, httpsCallable } from 'firebase/functions';

// Initialize Firebase Functions
const functions = getFunctions(app);

const LOCATION_TASK_NAME = 'background-location-task';
let locationSubscription = null;
let isPaused = false;
let backgroundTaskStarted = false;

// Store active location subscriptions
const activeSubscriptions = {};

// Define the background task for location tracking
TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  console.log('🔄 Background location task triggered:', { 
    hasData: !!data, 
    hasError: !!error,
    timestamp: new Date().toISOString()
  });
  
  if (error) {
    console.error('❌ Background location task error:', error);
    return;
  }
  
  if (data) {
    const { locations } = data;
    const location = locations[0];
    
    if (location) {
      console.log('📍 Background location update received:', {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        accuracy: location.coords.accuracy,
        timestamp: new Date().toISOString()
      });
      
      // Update all active orders with new location
      try {
        const activeOrders = Object.keys(activeSubscriptions);
        console.log('📦 Active orders for background update:', activeOrders);
        
        if (activeOrders.length === 0) {
          console.warn('⚠️ No active orders found for background location update');
          return;
        }
        
        for (const orderId of activeOrders) {
          if (activeSubscriptions[orderId] && !activeSubscriptions[orderId].paused) {
            console.log(`🔄 Updating order ${orderId} with background location...`);
            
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
              
              console.log(`✅ Background location successfully updated for order: ${orderId}`);
            } catch (firebaseError) {
              console.error(`❌ Firebase update failed for order ${orderId}:`, firebaseError);
              
              // Try to get more details about the error
              if (firebaseError.code) {
                console.error(`Firebase error code: ${firebaseError.code}`);
              }
              if (firebaseError.message) {
                console.error(`Firebase error message: ${firebaseError.message}`);
              }
            }
          } else {
            console.log(`⏸️ Skipping order ${orderId} - paused or inactive`);
          }
        }
      } catch (updateError) {
        console.error('❌ Critical error in background location update:', updateError);
        console.error('Error details:', {
          message: updateError.message,
          stack: updateError.stack,
          name: updateError.name
        });
      }
    } else {
      console.warn('⚠️ Background location data received but no location coordinates found');
    }
  } else {
    console.warn('⚠️ Background location task triggered but no data received');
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
// Debug function to test Firebase connectivity
export const testFirebaseConnection = async (orderId) => {
  try {
    console.log('🧪 Testing Firebase connection for order:', orderId);
    
    // Test if we can read the order
    const orderRef = doc(db, 'orders', orderId);
    const orderDoc = await getDoc(orderRef);
    
    if (orderDoc.exists()) {
      console.log('✅ Can read order from Firebase');
      
      // Test if we can write to the order
      await updateDoc(orderRef, {
        lastTestUpdate: new Date().toISOString()
      });
      console.log('✅ Can write to Firebase');
      
      return { success: true, canRead: true, canWrite: true };
    } else {
      console.error('❌ Order document does not exist:', orderId);
      return { success: false, error: 'Order not found' };
    }
  } catch (error) {
    console.error('❌ Firebase connection test failed:', error);
    return { success: false, error: error.message };
  }
};

export const startLiveLocationSharing = async (orderId, driverId) => {
  try {
    console.log('🚀 Starting location sharing for order:', orderId);
    console.log('🧪 DEBUG: Driver ID:', driverId);
    console.log('🧪 DEBUG: Platform:', Platform.OS);
    
    // Test Firebase connection first
    console.log('🧪 Testing Firebase connection...');
    const firebaseTest = await testFirebaseConnection(orderId);
    if (!firebaseTest.success) {
      throw new Error(`Firebase connection failed: ${firebaseTest.error}`);
    }
    console.log('🧪 DEBUG: Device info:', {
      platform: Platform.OS,
      version: Platform.Version,
      isSimulator: Platform.OS === 'ios' && Platform.isPad === false && Platform.isTVOS === false
    });
    
    // First, clear any existing location data for this order
    console.log('🧹 Clearing existing location data for order:', orderId);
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
    
    console.log('📍 Getting initial location with high accuracy...');
    console.log('🧪 DEBUG: Location request options:', {
      accuracy: Platform.OS === 'ios' ? 'BestForNavigation' : 'Highest',
      timeout: 20000,
      maximumAge: 0 // Force fresh location, no cache
    });
    
    // Get initial location with improved options and timeout
    const location = await Location.getCurrentPositionAsync({
      accuracy: Platform.OS === 'ios' ? Location.Accuracy.BestForNavigation : Location.Accuracy.Highest,
      timeout: 20000, // 20 second timeout
      maximumAge: 0, // Force fresh location, no cached data
    });

    console.log('✅ RAW location data from device GPS:', {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      altitude: location.coords.altitude,
      speed: location.coords.speed,
      heading: location.coords.heading,
      timestamp: new Date().toISOString(),
      platform: Platform.OS,
      coords: location.coords // Full coords object for debugging
    });

    // Enhanced San Francisco detection with specific coordinates
    const lat = location.coords.latitude;
    const lon = location.coords.longitude;
    
    console.log('🔍 LOCATION ANALYSIS:');
    console.log('📍 Coordinates:', `${lat}, ${lon}`);
    console.log('📍 Accuracy:', `±${location.coords.accuracy}m`);
    
    // Check for various San Francisco area coordinates
    const sfChecks = [
      { name: 'Apple Park (Simulator default)', lat: 37.334886, lon: -122.008988 },
      { name: 'SF Downtown', lat: 37.7749, lon: -122.4194 },
      { name: 'SF Financial District', lat: 37.7946, lon: -122.3999 },
      { name: 'Current received coords', lat: lat, lon: lon }
    ];
    
    sfChecks.forEach(check => {
      const distance = Math.sqrt(Math.pow(lat - check.lat, 2) + Math.pow(lon - check.lon, 2)) * 111000; // rough meters
      console.log(`📍 Distance to ${check.name}: ${Math.round(distance)}m`);
    });
    
    if ((Math.abs(lat - 37.7749) < 0.1 && Math.abs(lon - (-122.4194)) < 0.1) ||
        (Math.abs(lat - 37.334886) < 0.1 && Math.abs(lon - (-122.008988)) < 0.1) ||
        (lat >= 37.3 && lat <= 37.9 && lon >= -122.5 && lon <= -122.0)) {
      console.warn('⚠️ WARNING: Location appears to be in San Francisco Bay Area');
      console.warn('📱 DEBUGGING TIPS:');
      console.warn('   • If testing on iOS Simulator: Use a real device for accurate GPS');
      console.warn('   • If using real device: Check Settings > Privacy & Security > Location Services');
      console.warn('   • Verify you are not using a VPN that might affect location');
      console.warn('   • Check if any location spoofing/mocking apps are running');
    }

    // Validate location accuracy
    if (location.coords.accuracy > 100) {
      console.warn('⚠️ Location accuracy is poor:', location.coords.accuracy, 'meters');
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

    console.log('💾 Saving initial location data to Firebase:', driverLocationData);

    // Update order with initial location
    try {
      const orderRef = doc(db, 'orders', orderId);
      await updateDoc(orderRef, {
        driverLocation: driverLocationData,
        lastLocationUpdate: new Date().toISOString()
      });
      console.log('✅ Initial location successfully saved to Firebase for order:', orderId);
    } catch (firebaseError) {
      console.error('❌ Failed to save initial location to Firebase:', firebaseError);
      throw new Error(`Failed to save location to Firebase: ${firebaseError.message}`);
    }

    console.log('🔄 Starting location watching with high accuracy...');
    
    // Start watching location with improved settings
    const subscription = await Location.watchPositionAsync(
      {
        accuracy: Platform.OS === 'ios' ? Location.Accuracy.BestForNavigation : Location.Accuracy.Highest,
        timeInterval: 5000, // Update every 5 seconds for better tracking
        distanceInterval: 5 // Update if moved 5 meters
      },
      async (newLocation) => {
        try {
          console.log('📍 Location update from GPS:', {
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude,
            accuracy: newLocation.coords.accuracy,
            speed: newLocation.coords.speed,
            heading: newLocation.coords.heading,
            timestamp: new Date().toISOString(),
            platform: Platform.OS
          });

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

          try {
            const orderRef = doc(db, 'orders', orderId);
            await updateDoc(orderRef, {
              driverLocation: locationData,
              lastLocationUpdate: new Date().toISOString()
            });
            console.log('✅ Location successfully updated in Firebase for order:', orderId);
          } catch (firebaseError) {
            console.error('❌ Failed to update location in Firebase:', firebaseError);
            console.error('Firebase error details:', {
              code: firebaseError.code,
              message: firebaseError.message,
              orderId: orderId
            });
          }
        } catch (updateError) {
          console.error('❌ Error updating location in Firebase:', updateError);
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
      console.warn('⚠️ No subscription created for order:', orderId);
      throw new Error('Failed to create location subscription');
    }

    // Also start background location updates for persistent tracking
    console.log('🌙 Starting background location updates for persistent tracking...');
    const backgroundStarted = await startBackgroundLocationUpdates(orderId, driverId);
    
    if (backgroundStarted) {
      console.log('✅ Background location tracking enabled - location will continue even when app is closed');
    } else {
      console.log('⚠️ Background location tracking not available - location will stop when app is closed');
    }

    console.log('✅ Location sharing started successfully for order:', orderId);
    return true;
  } catch (error) {
    console.error('❌ Error starting location sharing:', error);
    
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
    console.log('🛑 Stopping location sharing for order:', orderId);
    
    // Remove location from order
    await updateDoc(doc(db, 'orders', orderId), {
      driverLocation: null
    });
    
    // Stop location subscription
    if (activeSubscriptions[orderId] && activeSubscriptions[orderId].subscription) {
      try {
        await activeSubscriptions[orderId].subscription.remove();
        console.log('✅ Subscription removed successfully for order:', orderId);
      } catch (removeError) {
        console.warn('⚠️ Error removing subscription (may already be removed):', removeError);
      }
      delete activeSubscriptions[orderId];
    } else if (activeSubscriptions[orderId]) {
      // Subscription object exists but subscription is undefined/null
      console.warn('⚠️ Subscription object found but subscription is null/undefined for order:', orderId);
      delete activeSubscriptions[orderId];
    } else {
      console.log('ℹ️ No subscription found for order:', orderId);
    }

    return true;
  } catch (error) {
    console.error('❌ Error stopping location sharing:', error);
    throw error;
  }
};

/**
 * Pause location sharing for a specific order
 * @param {string} orderId - The ID of the order
 */
export const pauseLiveLocationSharing = async (orderId) => {
  try {
    console.log('⏸️ Pausing location sharing for order:', orderId);
    
    if (activeSubscriptions[orderId] && activeSubscriptions[orderId].subscription) {
      activeSubscriptions[orderId].paused = true;
      console.log('✅ Location sharing paused for order:', orderId);
      
      // Update Firebase to show location sharing is paused
      await updateDoc(doc(db, 'orders', orderId), {
        locationSharingPaused: true,
        lastLocationUpdate: new Date().toISOString()
      });
    } else {
      console.warn('⚠️ No valid subscription found for order:', orderId);
    }
  } catch (error) {
    console.error('❌ Error pausing location sharing:', error);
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
    console.log('▶️ Resuming location sharing for order:', orderId);
    
    if (activeSubscriptions[orderId] && activeSubscriptions[orderId].subscription) {
      activeSubscriptions[orderId].paused = false;
      console.log('✅ Location sharing resumed for order:', orderId);
      
      // Update Firebase to show location sharing is active
      await updateDoc(doc(db, 'orders', orderId), {
        locationSharingPaused: false,
        lastLocationUpdate: new Date().toISOString()
      });
    } else {
      console.warn('⚠️ No valid subscription found for order:', orderId);
    }
  } catch (error) {
    console.error('❌ Error resuming location sharing:', error);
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

// Diagnostic function to check location sharing status
export const debugLocationSharing = async (orderId) => {
  try {
    console.log('🔍 DEBUG: Checking location sharing status for order:', orderId);
    
    // Check if subscription exists
    const subscription = activeSubscriptions[orderId];
    console.log('🔍 DEBUG: Active subscription:', {
      exists: !!subscription,
      paused: subscription?.paused,
      startedAt: subscription?.startedAt,
      driverId: subscription?.driverId
    });
    
    // Check Firebase order document
    const orderRef = doc(db, 'orders', orderId);
    const orderDoc = await getDoc(orderRef);
    
    if (orderDoc.exists()) {
      const orderData = orderDoc.data();
      console.log('🔍 DEBUG: Order data in Firebase:', {
        hasDriverLocation: !!orderData.driverLocation,
        lastLocationUpdate: orderData.lastLocationUpdate,
        driverLocation: orderData.driverLocation
      });
    } else {
      console.log('🔍 DEBUG: Order document does not exist in Firebase');
    }
    
    // Check location permissions
    const permissions = await Location.getForegroundPermissionsAsync();
    console.log('🔍 DEBUG: Location permissions:', permissions);
    
    // Check location services
    const isEnabled = await Location.hasServicesEnabledAsync();
    console.log('🔍 DEBUG: Location services enabled:', isEnabled);
    
    return {
      subscriptionExists: !!subscription,
      subscriptionPaused: subscription?.paused,
      orderExists: orderDoc.exists(),
      hasDriverLocation: orderDoc.exists() ? !!orderDoc.data().driverLocation : false,
      permissionGranted: permissions.granted,
      locationServicesEnabled: isEnabled
    };
  } catch (error) {
    console.error('🔍 DEBUG: Error in diagnostic:', error);
    return { error: error.message };
  }
};

export const getCurrentLocation = async () => {
  try {
    console.log('🚀 Getting current location with high accuracy...');
    
    const permissions = await requestLocationPermissions();
    if (!permissions.foreground) {
      throw new Error('Location permission not granted. Please enable location access in Settings.');
    }

    // Check if location services are enabled
    const isLocationEnabled = await Location.hasServicesEnabledAsync();
    if (!isLocationEnabled) {
      throw new Error('Location services are disabled. Please enable location services in your device settings.');
    }

    console.log('📍 Requesting location with extended timeout...');

    const location = await Location.getCurrentPositionAsync({
      accuracy: Platform.OS === 'ios' ? Location.Accuracy.BestForNavigation : Location.Accuracy.Highest,
      timeout: 20000, // 20 second timeout
      maximumAge: 5000, // Accept cached location up to 5 seconds old
    });

    console.log('✅ Current location received:', {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      altitude: location.coords.altitude,
      speed: location.coords.speed,
      heading: location.coords.heading,
      timestamp: new Date().toISOString()
    });

    // Validate location accuracy
    if (location.coords.accuracy > 100) {
      console.warn('⚠️ Location accuracy is poor:', location.coords.accuracy, 'meters');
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
    console.error('❌ Error getting current location:', error);
    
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
 * Get accurate driving distance using Google Maps API with fallback to straight-line distance
 * @param {number} lat1 - Starting latitude
 * @param {number} lon1 - Starting longitude  
 * @param {number} lat2 - Destination latitude
 * @param {number} lon2 - Destination longitude
 * @param {string} units - 'metric' or 'imperial' (default: 'imperial')
 * @returns {Promise<Object>} Object with distance in specified units and source
 */
export const getAccurateDistance = async (lat1, lon1, lat2, lon2, units = 'imperial') => {
  try {
    console.log('🚗 Getting accurate driving distance from Google Maps...');
    
    const origin = `${lat1},${lon1}`;
    const destination = `${lat2},${lon2}`;
    
    console.log('📡 Calling Google Maps Distance Matrix API via Cloud Function...');
    // Use secure Cloud Function instead of direct API call
    const calculateDistance = httpsCallable(functions, 'calculateDistance');
    const result = await calculateDistance({ origins: origin, destinations: destination, units });
    const data = result.data;
    
    if (data.status === 'OK' && data.rows && data.rows[0] && data.rows[0].elements && data.rows[0].elements[0]) {
      const element = data.rows[0].elements[0];
      
      if (element.status === 'OK') {
        const distanceValue = units === 'imperial' 
          ? element.distance.value / 1609.34 // Convert meters to miles
          : element.distance.value / 1000;    // Convert meters to kilometers
        
        const result = {
          distance: distanceValue,
          distanceText: element.distance.text,
          units: units === 'imperial' ? 'miles' : 'km',
          source: 'google_maps_api'
        };
        
        console.log('✅ Google Maps distance result:', {
          distance: `${distanceValue.toFixed(2)} ${result.units}`,
          text: element.distance.text
        });
        
        return result;
      }
    }
    
    console.warn('⚠️ Google Maps distance API failed, falling back to straight-line calculation');
    throw new Error('Google Maps distance API failed');
    
  } catch (error) {
    console.error('❌ Error getting Google Maps distance:', error);
    
    // Fallback to straight-line distance
    const straightLineDistance = calculateDistance(lat1, lon1, lat2, lon2); // Returns km
    const distance = units === 'imperial' ? straightLineDistance * 0.621371 : straightLineDistance;
    
    const result = {
      distance: distance,
      distanceText: `${distance.toFixed(1)} ${units === 'imperial' ? 'mi' : 'km'} (straight-line)`,
      units: units === 'imperial' ? 'miles' : 'km',
      source: 'straight_line_fallback'
    };
    
    console.log('⚠️ Using straight-line distance fallback:', {
      distance: `${distance.toFixed(2)} ${result.units}`,
      note: 'This is straight-line distance, not driving distance'
    });
    
    return result;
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

export const getEstimatedArrivalTime = async (driverLocation, destinationCoords) => {
  if (!driverLocation || !destinationCoords) {
    return null;
  }
  
  try {
    console.log('🚗 Getting accurate ETA and distance from Google Maps...');
    
    // Use Google Maps Distance Matrix API for accurate driving time AND distance
    const origin = `${driverLocation.latitude},${driverLocation.longitude}`;
    const destination = `${destinationCoords.latitude || destinationCoords.lat},${destinationCoords.longitude || destinationCoords.lon}`;
    
    console.log('📡 Calling Google Maps Distance Matrix API via Cloud Function...');
    // Use secure Cloud Function instead of direct API call
    const calculateDistance = httpsCallable(getFunctions(app), 'calculateDistance');
    const result = await calculateDistance({ origins: origin, destinations: destination, units: 'imperial' });
    const data = result.data;
    
    if (data.status === 'OK' && data.rows && data.rows[0] && data.rows[0].elements && data.rows[0].elements[0]) {
      const element = data.rows[0].elements[0];
      
      if (element.status === 'OK') {
        const durationInSeconds = element.duration_in_traffic ? element.duration_in_traffic.value : element.duration.value;
        const durationInMinutes = Math.round(durationInSeconds / 60);
        const distanceInMiles = element.distance.value / 1609.34; // Convert meters to miles
        
        const eta = new Date();
        eta.setMinutes(eta.getMinutes() + durationInMinutes);
        
        const result = {
          distance: distanceInMiles,
          estimatedMinutes: durationInMinutes,
          estimatedArrival: eta,
          durationText: element.duration_in_traffic ? element.duration_in_traffic.text : element.duration.text,
          distanceText: element.distance.text,
          source: 'google_maps_api'
        };
        
        console.log('✅ Google Maps ETA + Distance result:', {
          distance: `${distanceInMiles.toFixed(1)} miles (${element.distance.text})`,
          duration: `${durationInMinutes} minutes (${result.durationText})`,
          eta: eta.toLocaleTimeString(),
          source: 'Google Maps with traffic'
        });
        
        return result;
      }
    }
    
    console.warn('⚠️ Google Maps API failed, falling back to simple calculation');
    throw new Error('Google Maps API failed');
    
  } catch (error) {
    console.error('❌ Error getting Google Maps ETA:', error);
    
    // Fallback to straight-line distance calculation
    const distance = calculateDistance(
      driverLocation.latitude,
      driverLocation.longitude,
      destinationCoords.latitude || destinationCoords.lat,
      destinationCoords.longitude || destinationCoords.lon
    );
    
    // More realistic speed estimates based on distance
    let averageSpeed;
    if (distance < 10) {
      averageSpeed = 25; // City driving: 25 km/h average
    } else if (distance < 50) {
      averageSpeed = 40; // Mixed city/suburban: 40 km/h average  
    } else {
      averageSpeed = 60; // Highway driving: 60 km/h average
    }
    
    const timeInHours = distance / averageSpeed;
    const timeInMinutes = Math.round(timeInHours * 60);
    
    const eta = new Date();
    eta.setMinutes(eta.getMinutes() + timeInMinutes);
    
    const distanceInMiles = distance * 0.621371; // Convert km to miles
    
    const result = {
      distance: distanceInMiles,
      estimatedMinutes: timeInMinutes,
      estimatedArrival: eta,
      distanceText: `${distanceInMiles.toFixed(1)} mi (straight-line)`,
      durationText: `${timeInMinutes} min (estimated)`,
      source: 'fallback_calculation'
    };
    
    console.log('⚠️ Using fallback ETA calculation:', {
      distance: `${distanceInMiles.toFixed(1)} miles (straight-line)`,
      speed: `${averageSpeed} km/h average`,
      duration: `${timeInMinutes} minutes`,
      eta: eta.toLocaleTimeString(),
      source: 'Fallback estimation'
    });
    
    return result;
  }
}; 

/**
 * Start background location updates that continue even when app is closed
 * @param {string} orderId - The ID of the order
 * @param {string} driverId - The ID of the driver
 */
export const startBackgroundLocationUpdates = async (orderId, driverId) => {
  try {
    console.log('🌙 Starting background location updates for order:', orderId);
    
    // Check if background location is already running
    if (backgroundTaskStarted) {
      console.log('✅ Background location already running');
      return true;
    }
    
    // Check if background location permissions are granted
    let backgroundStatus = 'denied';
    try {
      const backgroundResult = await Location.getBackgroundPermissionsAsync();
      backgroundStatus = backgroundResult.status;
      console.log('📱 Background permission status:', backgroundStatus);
    } catch (permissionError) {
      console.warn('⚠️ Could not check background permissions:', permissionError.message);
    }
    
    if (backgroundStatus !== 'granted') {
      console.warn('⚠️ Background location permission not granted. Location will stop when app is closed.');
      
      // Try to request background permissions again
      try {
        console.log('🔄 Requesting background location permissions...');
        const requestResult = await Location.requestBackgroundPermissionsAsync();
        backgroundStatus = requestResult.status;
        console.log('📱 Background permission request result:', backgroundStatus);
        
        if (backgroundStatus !== 'granted') {
          console.warn('⚠️ Background location permission denied. Location will stop when app is closed.');
          return false;
        }
      } catch (requestError) {
        console.warn('⚠️ Background permission request failed:', requestError.message);
        return false;
      }
    }
    
    // Start background location updates
    try {
      console.log('🚀 Attempting to start background location updates...');
      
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
      
      console.log('📱 startLocationUpdatesAsync result:', result);
      
      // Some platforms don't return a result, so we'll assume success if no error was thrown
      if (result === true || result === undefined || result === null) {
        backgroundTaskStarted = true;
        console.log('✅ Background location updates started successfully');
        
        // Store this order as active for background updates
        activeSubscriptions[orderId] = {
          driverId,
          paused: false,
          startedAt: new Date().toISOString()
        };
        
        // Verify the task is actually running by checking TaskManager
        try {
          const isTaskDefined = await TaskManager.isTaskRegisteredAsync(LOCATION_TASK_NAME);
          console.log('🔍 TaskManager verification - task registered:', isTaskDefined);
          
          if (!isTaskDefined) {
            console.warn('⚠️ Task registered but TaskManager shows it as not defined');
          }
        } catch (taskCheckError) {
          console.warn('⚠️ Could not verify task registration:', taskCheckError.message);
        }
        
        return true;
      } else {
        console.error('❌ Failed to start background location updates - unexpected result:', result);
        return false;
      }
    } catch (startError) {
      console.error('❌ Error starting background location updates:', startError);
      
      // Check if it's a permission issue
      if (startError.message.includes('permission') || startError.message.includes('denied')) {
        console.warn('🔒 Permission issue detected. Trying to request permissions again...');
        try {
          const retryResult = await Location.requestBackgroundPermissionsAsync();
          if (retryResult.status === 'granted') {
            console.log('✅ Background permissions granted on retry. Trying to start again...');
            // Could implement retry logic here if needed
          }
        } catch (retryError) {
          console.error('❌ Retry permission request failed:', retryError.message);
        }
      }
      
      return false;
    }
  } catch (error) {
    console.error('❌ Unexpected error starting background location updates:', error);
    return false;
  }
};

/**
 * Stop background location updates
 */
export const stopBackgroundLocationUpdates = async () => {
  try {
    console.log('🛑 Stopping background location updates...');
    
    if (backgroundTaskStarted) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
      backgroundTaskStarted = false;
      
      // Clear all active subscriptions
      Object.keys(activeSubscriptions).forEach(orderId => {
        delete activeSubscriptions[orderId];
      });
      
      console.log('✅ Background location updates stopped');
    }
  } catch (error) {
    console.error('❌ Error stopping background location updates:', error);
  }
}; 

/**
 * Check if background location updates are currently running
 */
export const isBackgroundLocationRunning = () => {
  return backgroundTaskStarted;
};

/**
 * Get the current status of location sharing for an order
 */
export const getLocationSharingStatus = (orderId) => {
  if (!activeSubscriptions[orderId]) {
    return { active: false, paused: false, background: false };
  }
  
  return {
    active: true,
    paused: activeSubscriptions[orderId].paused,
    background: backgroundTaskStarted,
    startedAt: activeSubscriptions[orderId].startedAt
  };
};

/**
 * Get all active location subscriptions
 */
export const getActiveLocationSubscriptions = () => {
  return Object.keys(activeSubscriptions).map(orderId => ({
    orderId,
    ...activeSubscriptions[orderId]
  }));
}; 

/**
 * Test function to check background location status and permissions
 * Use this to debug background location issues
 */
export const testBackgroundLocationStatus = async () => {
  try {
    console.log('🧪 Testing background location status...');
    
    // Check foreground permissions
    const foregroundStatus = await Location.getForegroundPermissionsAsync();
    console.log('📱 Foreground permission status:', foregroundStatus.status);
    
    // Check background permissions
    let backgroundStatus = 'unknown';
    try {
      const backgroundResult = await Location.getBackgroundPermissionsAsync();
      backgroundStatus = backgroundResult.status;
      console.log('🌙 Background permission status:', backgroundStatus);
    } catch (error) {
      console.warn('⚠️ Could not check background permissions:', error.message);
    }
    
    // Check if background task is running
    const taskRunning = backgroundTaskStarted;
    console.log('🔄 Background task running:', taskRunning);
    
    // Check active subscriptions
    const activeOrders = Object.keys(activeSubscriptions);
    console.log('📦 Active location subscriptions:', activeOrders.length);
    
    // Try to start a test background update
    console.log('🧪 Attempting to start test background location...');
    const testResult = await startBackgroundLocationUpdates('test-order', 'test-driver');
    console.log('🧪 Test background location result:', testResult);
    
    return {
      foreground: foregroundStatus.status,
      background: backgroundStatus,
      taskRunning,
      activeSubscriptions: activeOrders.length,
      testResult
    };
  } catch (error) {
    console.error('❌ Error testing background location:', error);
    return {
      error: error.message,
      foreground: 'unknown',
      background: 'unknown',
      taskRunning: false,
      activeSubscriptions: 0,
      testResult: false
    };
  }
}; 

/**
 * Check if background location is actually working by monitoring for updates
 */
export const checkBackgroundLocationHealth = async () => {
  try {
    console.log('🏥 Checking background location health...');
    
    const health = {
      taskRegistered: false,
      permissions: {
        foreground: 'unknown',
        background: 'unknown'
      },
      taskRunning: backgroundTaskStarted,
      activeSubscriptions: Object.keys(activeSubscriptions).length,
      lastUpdate: null
    };
    
    // Check if task is registered
    try {
      health.taskRegistered = await TaskManager.isTaskRegisteredAsync(LOCATION_TASK_NAME);
      console.log('🔍 Task registered:', health.taskRegistered);
    } catch (error) {
      console.warn('⚠️ Could not check task registration:', error.message);
    }
    
    // Check permissions
    try {
      const foregroundResult = await Location.getForegroundPermissionsAsync();
      health.permissions.foreground = foregroundResult.status;
      
      const backgroundResult = await Location.getBackgroundPermissionsAsync();
      health.permissions.background = backgroundResult.status;
      
      console.log('📱 Permissions - Foreground:', health.permissions.foreground, 'Background:', health.permissions.background);
    } catch (error) {
      console.warn('⚠️ Could not check permissions:', error.message);
    }
    
    // Check for recent location updates
    if (Object.keys(activeSubscriptions).length > 0) {
      const orderId = Object.keys(activeSubscriptions)[0];
      try {
        const orderRef = doc(db, 'orders', orderId);
        const orderDoc = await getDoc(orderRef);
        if (orderDoc.exists()) {
          const orderData = orderDoc.data();
          health.lastUpdate = orderData.lastLocationUpdate || 'Never';
          console.log('📍 Last location update:', health.lastUpdate);
        }
      } catch (error) {
        console.warn('⚠️ Could not check last update:', error.message);
      }
    }
    
    console.log('🏥 Background location health check complete:', health);
    return health;
    
  } catch (error) {
    console.error('❌ Error checking background location health:', error);
    return {
      error: error.message,
      taskRegistered: false,
      permissions: { foreground: 'unknown', background: 'unknown' },
      taskRunning: false,
      activeSubscriptions: 0,
      lastUpdate: null
    };
  }
}; 

/**
 * Test function to manually start background location for debugging
 */
export const testStartBackgroundLocation = async () => {
  try {
    console.log('🧪 Manually testing background location start...');
    
    // Check if already running
    if (backgroundTaskStarted) {
      console.log('✅ Background location already running');
      return { success: true, message: 'Already running' };
    }
    
    // Try to start with a test order
    const testOrderId = `test-${Date.now()}`;
    const testDriverId = 'test-driver';
    
    const result = await startBackgroundLocationUpdates(testOrderId, testDriverId);
    
    if (result) {
      console.log('✅ Test background location started successfully');
      return { 
        success: true, 
        message: 'Test background location started',
        orderId: testOrderId,
        driverId: testDriverId
      };
    } else {
      console.log('❌ Test background location failed to start');
      return { 
        success: false, 
        message: 'Failed to start test background location' 
      };
    }
  } catch (error) {
    console.error('❌ Error in test background location:', error);
    return { 
      success: false, 
      message: `Error: ${error.message}` 
    };
  }
}; 

/**
 * Check if background location is actually receiving and processing updates
 */
export const checkBackgroundLocationActivity = async () => {
  try {
    console.log('🔍 Checking background location activity...');
    
    const activity = {
      taskRegistered: false,
      taskRunning: backgroundTaskStarted,
      activeSubscriptions: Object.keys(activeSubscriptions).length,
      lastBackgroundUpdate: null,
      subscriptionDetails: {}
    };
    
    // Check if task is registered
    try {
      activity.taskRegistered = await TaskManager.isTaskRegisteredAsync(LOCATION_TASK_NAME);
      console.log('🔍 Task registered:', activity.taskRegistered);
    } catch (error) {
      console.warn('⚠️ Could not check task registration:', error.message);
    }
    
    // Check subscription details
    for (const [orderId, subscription] of Object.entries(activeSubscriptions)) {
      activity.subscriptionDetails[orderId] = {
        driverId: subscription.driverId,
        paused: subscription.paused,
        startedAt: subscription.startedAt,
        lastUpdate: null
      };
      
      // Try to get last update from Firebase
      try {
        const orderRef = doc(db, 'orders', orderId);
        const orderDoc = await getDoc(orderRef);
        if (orderDoc.exists()) {
          const orderData = orderDoc.data();
          activity.subscriptionDetails[orderId].lastUpdate = orderData.lastLocationUpdate || 'Never';
          activity.subscriptionDetails[orderId].hasLocation = !!orderData.driverLocation;
          
          if (orderData.driverLocation) {
            activity.subscriptionDetails[orderId].locationSource = orderData.driverLocation.source;
            activity.subscriptionDetails[orderId].locationAge = orderData.driverLocation.timestamp;
          }
        }
      } catch (error) {
        console.warn(`⚠️ Could not check order ${orderId} details:`, error.message);
      }
    }
    
    console.log('🔍 Background location activity check complete:', activity);
    return activity;
    
  } catch (error) {
    console.error('❌ Error checking background location activity:', error);
    return {
      error: error.message,
      taskRegistered: false,
      taskRunning: false,
      activeSubscriptions: 0,
      lastBackgroundUpdate: null,
      subscriptionDetails: {}
    };
  }
}; 