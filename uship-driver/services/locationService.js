import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { db, app } from '../config/firebase';
import { doc, updateDoc, onSnapshot, collection, addDoc } from 'firebase/firestore';
import { Platform } from 'react-native';
import { getFunctions, httpsCallable } from 'firebase/functions';

// Initialize Firebase Functions
const functions = getFunctions(app);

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
    console.log('🚀 Starting location sharing for order:', orderId);
    console.log('🧪 DEBUG: Driver ID:', driverId);
    console.log('🧪 DEBUG: Platform:', Platform.OS);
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

    console.log('💾 Saving location data to Firebase:', driverLocationData);

    // Update order with initial location
    await updateDoc(doc(db, 'orders', orderId), {
      driverLocation: driverLocationData
    });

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

          // Only update if location is reasonably accurate
          if (newLocation.coords.accuracy <= 200) {
            const updateData = {
              latitude: newLocation.coords.latitude,
              longitude: newLocation.coords.longitude,
              accuracy: newLocation.coords.accuracy,
              altitude: newLocation.coords.altitude,
              speed: newLocation.coords.speed,
              heading: newLocation.coords.heading,
              timestamp: new Date().toISOString(),
              source: 'device-gps-update',
              platform: Platform.OS
            };

            console.log('💾 Updating Firebase with new location:', updateData);
            
            await updateDoc(doc(db, 'orders', orderId), {
              driverLocation: updateData
            });
          } else {
            console.warn('⚠️ Skipping location update due to poor accuracy:', newLocation.coords.accuracy, 'meters');
          }
        } catch (error) {
          console.error('❌ Error updating driver location:', error);
        }
      }
    );

    // Store subscription for cleanup
    activeSubscriptions[orderId] = subscription;
    console.log('✅ Location sharing started successfully');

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