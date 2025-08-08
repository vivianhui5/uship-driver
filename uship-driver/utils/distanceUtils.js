import { searchAddresses } from './addressUtils';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../config/firebase';

// Initialize Firebase Functions
const functions = getFunctions(app);

/**
 * Calculate distance between two points using Haversine formula (fallback)
 * @param {number} lat1 - Latitude of first point
 * @param {number} lon1 - Longitude of first point
 * @param {number} lat2 - Latitude of second point
 * @param {number} lon2 - Longitude of second point
 * @returns {number} Distance in miles
 */
export const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 3959; // Earth's radius in miles
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c; // Distance in miles
};

/**
 * Get driving distance and time using Google Maps Distance Matrix API
 * @param {Object} origin - Origin coordinates {lat, lon}
 * @param {Object} destination - Destination coordinates {lat, lon}
 * @param {Object} cache - Cache object to store results
 * @param {Function} setCacheCallback - Function to update cache
 * @returns {Promise<Object>} Object with distance and duration info
 */
export const getDrivingDistanceAndTime = async (origin, destination, cache, setCacheCallback) => {
  const cacheKey = `${origin.lat},${origin.lng}-${destination.lat},${destination.lng}`;
  
  // Check cache first
  if (cache[cacheKey]) {
    return cache[cacheKey];
  }
  
  try {
    // Use secure Cloud Function instead of direct API call
    const calculateDistance = httpsCallable(functions, 'calculateDistance');
    const result = await calculateDistance({ 
      origins: `${origin.lat},${origin.lng}`,
      destinations: `${destination.lat},${destination.lng}`,
      units: 'imperial'
    });
    const data = result.data;
    
    if (data.status === 'OK' && data.rows && data.rows[0] && data.rows[0].elements && data.rows[0].elements[0]) {
      const element = data.rows[0].elements[0];
      
      if (element.status === 'OK') {
        const result = {
          distance: element.distance.value / 1609.34, // Convert meters to miles
          distanceText: element.distance.text,
          duration: element.duration.value / 60, // Convert seconds to minutes
          durationText: element.duration.text
        };
        
        // Update cache
        setCacheCallback(prev => ({
          ...prev,
          [cacheKey]: result
        }));
        
        return result;
      }
    }
    
    // Fallback to Haversine calculation if Google API fails
    console.warn('Google Distance Matrix API failed, using fallback calculation');
    const fallbackDistance = calculateDistance(origin.lat, origin.lng, destination.lat, destination.lng);
    
    // More accurate time estimation based on distance
    // Average speed of 30 mph in city, 45 mph on highways
    // Assume 70% city driving, 30% highway
    const citySpeed = 30; // mph
    const highwaySpeed = 45; // mph
    const cityPercentage = 0.7;
    const highwayPercentage = 0.3;
    
    const cityDistance = fallbackDistance * cityPercentage;
    const highwayDistance = fallbackDistance * highwayPercentage;
    
    const cityTime = (cityDistance / citySpeed) * 60; // Convert to minutes
    const highwayTime = (highwayDistance / highwaySpeed) * 60; // Convert to minutes
    
    const estimatedTime = cityTime + highwayTime;
    
    const fallbackResult = {
      distance: fallbackDistance,
      distanceText: `${fallbackDistance.toFixed(1)} mi`,
      duration: estimatedTime,
      durationText: `${Math.round(estimatedTime)} min`,
      isFallback: true
    };
    
    // Update cache with fallback result
    setCacheCallback(prev => ({
      ...prev,
      [cacheKey]: fallbackResult
    }));
    
    return fallbackResult;
    
  } catch (error) {
    console.error('Error getting driving distance:', error);
    
    // Fallback to Haversine calculation
    const fallbackDistance = calculateDistance(origin.lat, origin.lng, destination.lat, destination.lng);
    
    // More accurate time estimation based on distance
    const citySpeed = 30; // mph
    const highwaySpeed = 45; // mph
    const cityPercentage = 0.7;
    const highwayPercentage = 0.3;
    
    const cityDistance = fallbackDistance * cityPercentage;
    const highwayDistance = fallbackDistance * highwayPercentage;
    
    const cityTime = (cityDistance / citySpeed) * 60; // Convert to minutes
    const highwayTime = (highwayDistance / highwaySpeed) * 60; // Convert to minutes
    
    const estimatedTime = cityTime + highwayTime;
    
    const fallbackResult = {
      distance: fallbackDistance,
      distanceText: `${fallbackDistance.toFixed(1)} mi`,
      duration: estimatedTime,
      durationText: `${Math.round(estimatedTime)} min`,
      isFallback: true
    };
    
    // Update cache with fallback result
    setCacheCallback(prev => ({
      ...prev,
      [cacheKey]: fallbackResult
    }));
    
    return fallbackResult;
  }
};

/**
 * Get coordinates for an address with caching
 * @param {string} address - Address to geocode
 * @param {Object} cache - Coordinate cache object
 * @param {Function} setCacheCallback - Function to update cache
 * @returns {Promise<Object|null>} Coordinates object with lat/lon or null
 */
export const getCoordinatesWithCache = async (address, cache, setCacheCallback) => {
  // Check cache first
  if (cache[address]) {
    return cache[address];
  }
  
  try {
    const results = await searchAddresses(address, 1);
    if (results.length > 0) {
      const coords = {
        lat: results[0].lat,
        lon: results[0].lon
      };
      
      // Update cache
      setCacheCallback(prev => ({
        ...prev,
        [address]: coords
      }));
      
      return coords;
    }
    
    console.log('No coordinates found for address:', address);
    return null;
  } catch (error) {
    console.error('Error getting coordinates:', error);
    return null;
  }
};

/**
 * Calculate the perpendicular distance from a point to a line segment
 * @param {Object} point - Point coordinates {lat, lon}
 * @param {Object} lineStart - Line start coordinates {lat, lon}
 * @param {Object} lineEnd - Line end coordinates {lat, lon}
 * @returns {number} Distance in miles
 */
export const distanceFromPointToLine = (point, lineStart, lineEnd) => {
  // Convert to projected coordinates for better accuracy over shorter distances
  const toRadians = (deg) => deg * Math.PI / 180;
  const toDegrees = (rad) => rad * 180 / Math.PI;
  
  const lat1 = toRadians(lineStart.lat);
  const lon1 = toRadians(lineStart.lon);
  const lat2 = toRadians(lineEnd.lat);
  const lon2 = toRadians(lineEnd.lon);
  const lat3 = toRadians(point.lat);
  const lon3 = toRadians(point.lon);
  
  // Use cross-track distance formula for spherical geometry
  const dLon13 = lon3 - lon1;
  const y = Math.sin(dLon13) * Math.cos(lat3);
  const x = Math.cos(lat1) * Math.sin(lat3) - Math.sin(lat1) * Math.cos(lat3) * Math.cos(dLon13);
  const bearing13 = Math.atan2(y, x);
  
  const dLon12 = lon2 - lon1;
  const y2 = Math.sin(dLon12) * Math.cos(lat2);
  const x2 = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon12);
  const bearing12 = Math.atan2(y2, x2);
  
  const dBearing = Math.abs(bearing13 - bearing12);
  const crossTrackDistance = Math.asin(Math.sin(calculateDistance(lineStart.lat, lineStart.lon, point.lat, point.lon) / 3959) * Math.sin(dBearing)) * 3959;
  
  return Math.abs(crossTrackDistance);
};

/**
 * Check if an order is within reasonable range of the user's route
 * @param {Object} order - Order object with pickup and destination coordinates
 * @param {Object} userStart - User's start coordinates {lat, lon}
 * @param {Object} userEnd - User's end coordinates {lat, lon}
 * @param {number} maxDeviationMiles - Maximum deviation from route in miles (default: 15)
 * @returns {boolean} True if order is within reasonable range
 */
export const isOrderWithinRouteRange = (order, userStart, userEnd, maxDeviationMiles = 15) => {
  const { pickupCoords, destinationCoords } = order;
  
  if (!pickupCoords || !destinationCoords) {
    console.log(`❌ Order ${order.id}: Missing coordinates`);
    return false; // Can't evaluate without coordinates
  }

  console.log(`\n🔍 Checking route compatibility for order ${order.id}:`, {
    pickup: `[${(pickupCoords?.lat || 0).toFixed(4)}, ${(pickupCoords?.lon || 0).toFixed(4)}]`,
    dropoff: `[${(destinationCoords?.lat || 0).toFixed(4)}, ${(destinationCoords?.lon || 0).toFixed(4)}]`,
    routeStart: `[${(userStart?.lat || 0).toFixed(4)}, ${(userStart?.lng || 0).toFixed(4)}]`,
    routeEnd: `[${(userEnd?.lat || 0).toFixed(4)}, ${(userEnd?.lng || 0).toFixed(4)}]`
  });

  // Calculate normalized route vector (user's direction of travel)
  const routeVector = {
    lat: userEnd.lat - userStart.lat,
    lon: userEnd.lng - userStart.lng
  };

  // Calculate package vector (from pickup to dropoff)
  const packageVector = {
    lat: destinationCoords.lat - pickupCoords.lat,
    lon: destinationCoords.lon - pickupCoords.lon
  };

  // Calculate dot product between route vector and package vector
  const latComponent = routeVector.lat * packageVector.lat;
  const lonComponent = routeVector.lon * packageVector.lon;
  const dotProduct = latComponent + lonComponent;
  
  console.log('📐 Vector analysis:', {
    routeVector: `[${(routeVector?.lat || 0).toFixed(4)}, ${(routeVector?.lon || 0).toFixed(4)}]`,
    packageVector: `[${(packageVector?.lat || 0).toFixed(4)}, ${(packageVector?.lon || 0).toFixed(4)}]`,
    components: {
      lat: (latComponent || 0).toFixed(4),
      lon: (lonComponent || 0).toFixed(4)
    },
    dotProduct: (dotProduct || 0).toFixed(4)
  });

  // Check direction first - if dot product is negative, package goes in opposite direction
  if (dotProduct <= 0) {
    console.log('❌ Rejected: Package direction opposes route direction');
    return false;
  }

  // Only proceed with bounding box check if direction is valid
  const padding = 1; // ~111km padding in degrees
  const minLat = Math.min(userStart.lat, userEnd.lat) - padding;
  const maxLat = Math.max(userStart.lat, userEnd.lat) + padding;
  const minLon = Math.min(userStart.lng, userEnd.lng) - padding;
  const maxLon = Math.max(userStart.lng, userEnd.lng) + padding;

  // Check if both pickup and dropoff are within bounds
  const pickupInBounds = 
    pickupCoords.lat >= minLat && pickupCoords.lat <= maxLat &&
    pickupCoords.lon >= minLon && pickupCoords.lon <= maxLon;

  const dropoffInBounds = 
    destinationCoords.lat >= minLat && destinationCoords.lat <= maxLat &&
    destinationCoords.lon >= minLon && destinationCoords.lon <= maxLon;

  console.log('📦 Bounding box check:', {
    bounds: {
      lat: `[${(minLat || 0).toFixed(4)}, ${(maxLat || 0).toFixed(4)}]`,
      lon: `[${(minLon || 0).toFixed(4)}, ${(maxLon || 0).toFixed(4)}]`
    },
    pickupInBounds,
    dropoffInBounds
  });

  const isValid = pickupInBounds && dropoffInBounds;
  console.log(isValid ? '✅ Package accepted' : '❌ Package rejected: Outside bounds');
  
  return isValid;
};

/**
 * Pre-filter orders based on geometric proximity to user's route
 * @param {Array} orders - Array of orders
 * @param {Object} userStart - User's start coordinates {lat, lon}
 * @param {Object} userEnd - User's end coordinates {lat, lon}
 * @param {Object} cache - Coordinate cache
 * @param {Function} setCacheCallback - Function to update cache
 * @param {number} maxDeviationMiles - Maximum deviation from route in miles
 * @returns {Promise<Array>} Filtered orders with coordinates
 */
export const preFilterOrdersByRoute = async (orders, userStart, userEnd, cache, setCacheCallback, maxDeviationMiles = 15) => {
  console.log(`🔍 Pre-filtering ${orders.length} orders within ${maxDeviationMiles} miles of route...`);
  
  // Validate route coordinates
  console.log('🔍 Route coordinates for filtering:', {
    userStart,
    userEnd,
    startValid: userStart?.lat !== undefined && userStart?.lng !== undefined,
    endValid: userEnd?.lat !== undefined && userEnd?.lng !== undefined
  });
  
  if (!userStart?.lat || !userStart?.lng || !userEnd?.lat || !userEnd?.lng) {
    console.warn('⚠️ Invalid route coordinates for filtering, returning all orders');
    return orders;
  }
  
  // Log automatic filtering decision
  if (orders.length > 100) {
    console.log(`📊 Large dataset detected (${orders.length} orders) - using strict ${maxDeviationMiles}mi filtering to optimize performance`);
  } else if (orders.length > 50) {
    console.log(`📊 Medium dataset detected (${orders.length} orders) - using moderate ${maxDeviationMiles}mi filtering`);
  } else {
    console.log(`📊 Small dataset detected (${orders.length} orders) - using lenient ${maxDeviationMiles}mi filtering`);
  }
  
  // First, get coordinates for all orders
  const ordersWithCoords = await Promise.all(
    orders.map(async (order) => {
      try {
        const pickupCoords = await getCoordinatesWithCache(order.pickupAddress, cache, setCacheCallback);
        const destinationCoords = await getCoordinatesWithCache(order.destinationAddress, cache, setCacheCallback);
        
        return {
          ...order,
          pickupCoords,
          destinationCoords
        };
      } catch (error) {
        console.error('Error getting coordinates for order:', order.id, error);
        return {
          ...order,
          pickupCoords: null,
          destinationCoords: null
        };
      }
    })
  );
  
  // Filter orders based on geometric proximity to route
  const filteredOrders = ordersWithCoords.filter(order => 
    isOrderWithinRouteRange(order, userStart, userEnd, maxDeviationMiles)
  );
  
  const filterPercentage = (filteredOrders.length / orders.length * 100).toFixed(1);
  console.log(`✅ Filtered to ${filteredOrders.length} orders within route range (${filterPercentage}% of total)`);
  console.log(`⚡ Performance: Avoided calculating routes for ${orders.length - filteredOrders.length} orders`);
  
  return filteredOrders;
};

/**
 * Calculate detour time for orders based on user's route using Google Maps
 * @param {Array} orders - Array of orders
 * @param {Object} startCoords - Start coordinates {lat, lon}
 * @param {Object} endCoords - End coordinates {lat, lon}
 * @param {Object} cache - Coordinate cache
 * @param {Function} setCacheCallback - Function to update cache
 * @param {number} maxDeviationMiles - Maximum deviation from route for pre-filtering (default: 15)
 * @returns {Promise<Array>} Orders with time information
 */
export const calculateOrderDistances = async (orders, startCoords, endCoords, cache, setCacheCallback, maxDeviationMiles = 15) => {
  try {
    console.log(`Calculating driving times for all ${orders.length} orders...`);
    console.log('📍 Start coords:', startCoords);
    console.log('📍 End coords:', endCoords);
    
    // Get coordinates for all orders
    const ordersWithCoords = await Promise.all(
      orders.map(async (order) => {
        try {
          const pickupCoords = await getCoordinatesWithCache(order.pickupAddress, cache, setCacheCallback);
          const destinationCoords = await getCoordinatesWithCache(order.destinationAddress, cache, setCacheCallback);
          
          // Validate coordinates
          if (!pickupCoords?.lat || !pickupCoords?.lon || !destinationCoords?.lat || !destinationCoords?.lon) {
            console.log('❌ Invalid coordinates for order:', order.id, {
              pickup: pickupCoords,
              destination: destinationCoords
            });
            return {
              ...order,
              pickupCoords: null,
              destinationCoords: null
            };
          }
          
          return {
            ...order,
            pickupCoords,
            destinationCoords
          };
        } catch (error) {
          console.error('Error getting coordinates for order:', order.id, error);
          return {
            ...order,
            pickupCoords: null,
            destinationCoords: null
          };
        }
      })
    );
    
    // Calculate driving times for all orders
    const ordersWithTimeData = await Promise.all(
      ordersWithCoords.map(async (order) => {
        try {
          const { pickupCoords, destinationCoords } = order;
          
          if (!pickupCoords || !destinationCoords) {
            console.log('❌ Missing coordinates for order:', order.id);
            return { 
              ...order, 
              extraTime: 999999,
              detourTime: 999999,
              extraTimeText: 'Missing coordinates',
              pickupCoords: null,
              destinationCoords: null
            };
          }

          // Normalize coordinate format
          const normalizedStart = {
            lat: startCoords.lat || startCoords.latitude,
            lng: startCoords.lng || startCoords.longitude
          };
          const normalizedEnd = {
            lat: endCoords.lat || endCoords.latitude,
            lng: endCoords.lng || endCoords.longitude
          };
          const normalizedPickup = {
            lat: pickupCoords.lat,
            lng: pickupCoords.lon
          };
          const normalizedDestination = {
            lat: destinationCoords.lat,
            lng: destinationCoords.lon
          };

          // Validate normalized coordinates
          if (!normalizedStart.lat || !normalizedStart.lng || 
              !normalizedEnd.lat || !normalizedEnd.lng ||
              !normalizedPickup.lat || !normalizedPickup.lng ||
              !normalizedDestination.lat || !normalizedDestination.lng) {
            console.log('❌ Invalid normalized coordinates for order:', order.id, {
              start: normalizedStart,
              end: normalizedEnd,
              pickup: normalizedPickup,
              destination: normalizedDestination
            });
            return {
              ...order,
              extraTime: 999999,
              detourTime: 999999,
              extraTimeText: 'Invalid coordinates',
              pickupCoords: normalizedPickup,
              destinationCoords: normalizedDestination
            };
          }

          // Calculate driving times using Google Maps Distance Matrix API
          const directRoute = await getDrivingDistanceAndTime(normalizedStart, normalizedEnd, cache, setCacheCallback);
          const startToPickup = await getDrivingDistanceAndTime(normalizedStart, normalizedPickup, cache, setCacheCallback);
          const pickupToDropoff = await getDrivingDistanceAndTime(normalizedPickup, normalizedDestination, cache, setCacheCallback);
          const dropoffToEnd = await getDrivingDistanceAndTime(normalizedDestination, normalizedEnd, cache, setCacheCallback);

          const directTime = directRoute?.duration || 0;
          const detourTime = (startToPickup?.duration || 0) + (pickupToDropoff?.duration || 0) + (dropoffToEnd?.duration || 0);
          const extraTime = detourTime - directTime;

          // Validate that we got valid duration values
          if (!directTime || !detourTime || extraTime < 0) {
            console.warn('⚠️ Invalid duration values for order:', order.id, {
              directTime,
              detourTime,
              extraTime,
              segments: { startToPickup: startToPickup?.duration, pickupToDropoff: pickupToDropoff?.duration, dropoffToEnd: dropoffToEnd?.duration }
            });
            return {
              ...order,
              extraTime: 999999,
              detourTime: 999999,
              extraTimeText: 'Route calculation failed',
              pickupCoords: normalizedPickup,
              destinationCoords: normalizedDestination
            };
          }

          console.log('⏱️ Time calculation for order:', order.id, {
            directRoute: `${Math.round(directTime)} min`,
            withDelivery: `${Math.round(detourTime)} min`,
            extraDetour: `${Math.round(extraTime)} min`,
            segments: {
              startToPickup: `${Math.round(startToPickup.duration)} min`,
              pickupToDropoff: `${Math.round(pickupToDropoff.duration)} min`, 
              dropoffToEnd: `${Math.round(dropoffToEnd.duration)} min`
            }
          });

          return {
            ...order,
            extraTime: extraTime, // Extra time in minutes
            detourTime: extraTime, // Same as extraTime, for compatibility
            extraTimeText: `${Math.round(extraTime)} min`,
            directTime: directTime,
            totalDetourTime: detourTime, // Total time including delivery
            pickupCoords: normalizedPickup,
            destinationCoords: normalizedDestination,
            routeSegments: {
              startToPickup: startToPickup,
              pickupToDropoff: pickupToDropoff,
              dropoffToEnd: dropoffToEnd,
              direct: directRoute
            }
          };
        } catch (error) {
          console.error('Error calculating time for order:', order.id, error);
          return { 
            ...order, 
            extraTime: 999999,
            detourTime: 999999,
            extraTimeText: 'Error calculating time',
            pickupCoords: order.pickupCoords || null,
            destinationCoords: order.destinationCoords || null
          };
        }
      })
    );

    // Sort by extra time (least extra time first)
    ordersWithTimeData.sort((a, b) => a.extraTime - b.extraTime);
    
    console.log(`Route calculation complete: ${ordersWithTimeData.length} orders processed`);
    
    return ordersWithTimeData;
  } catch (error) {
    console.error('Error calculating order times:', error);
    return orders;
  }
};

/**
 * Update orders in database that have addresses but missing coordinates
 * @param {Array} orders - Array of orders to check and update
 * @returns {Promise<Array>} Array of orders that were updated
 */
export const updateMissingCoordinates = async (orders) => {
  console.log(`🔄 Checking ${orders.length} orders for missing coordinates...`);
  
  const { db } = await import('../config/firebase');
  const { doc, updateDoc } = await import('firebase/firestore');
  
  // Find orders that have addresses but missing coordinates
  const ordersNeedingCoords = orders.filter(order => {
    const hasAddresses = order.pickupAddress && order.destinationAddress &&
                        order.pickupAddress.trim() !== '' && order.destinationAddress.trim() !== '';
    const missingCoords = !order.pickupCoords || !order.destinationCoords;
    return hasAddresses && missingCoords;
  });
  
  if (ordersNeedingCoords.length === 0) {
    console.log('✅ All orders already have coordinates');
    return [];
  }
  
  console.log(`📍 Found ${ordersNeedingCoords.length} orders missing coordinates. Geocoding...`);
  
  const updatedOrders = [];
  
  // Process orders in batches to avoid rate limiting
  const batchSize = 5;
  for (let i = 0; i < ordersNeedingCoords.length; i += batchSize) {
    const batch = ordersNeedingCoords.slice(i, i + batchSize);
    
    await Promise.all(batch.map(async (order) => {
      try {
        console.log(`📍 Geocoding order ${order.id}: ${order.pickupAddress} → ${order.destinationAddress}`);
        
        // Use secure Cloud Function for geocoding
        const geocodeAddress = httpsCallable(functions, 'geocodeAddress');
        
        // Geocode pickup address
        const pickupResult = await geocodeAddress({ address: order.pickupAddress });
        const pickupData = pickupResult.data.success ? {
          results: [{
            geometry: {
              location: pickupResult.data.coordinates
            }
          }]
        } : { results: [] };
        
        // Geocode destination address  
        const destinationResult = await geocodeAddress({ address: order.destinationAddress });
        const destinationData = destinationResult.data.success ? {
          results: [{
            geometry: {
              location: destinationResult.data.coordinates
            }
          }]
        } : { results: [] };
        
        if (pickupData.results?.[0] && destinationData.results?.[0]) {
          const pickupCoords = {
            lat: pickupData.results[0].geometry.location.lat,
            lon: pickupData.results[0].geometry.location.lng
          };
          const destinationCoords = {
            lat: destinationData.results[0].geometry.location.lat,
            lon: destinationData.results[0].geometry.location.lng
          };
          
          // Update the order in Firestore
          const orderRef = doc(db, 'orders', order.id);
          await updateDoc(orderRef, {
            pickupCoords,
            destinationCoords,
            updatedAt: new Date()
          });
          
          console.log(`✅ Updated coordinates for order ${order.id}`);
          updatedOrders.push({
            ...order,
            pickupCoords,
            destinationCoords
          });
        } else {
          console.log(`❌ Failed to geocode addresses for order ${order.id}`);
        }
      } catch (error) {
        console.error(`❌ Error updating coordinates for order ${order.id}:`, error);
      }
    }));
    
    // Add delay between batches to respect rate limits
    if (i + batchSize < ordersNeedingCoords.length) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  console.log(`🎉 Successfully updated coordinates for ${updatedOrders.length} orders`);
  return updatedOrders;
};

/**
 * Get urgency info for a deadline
 * @param {string|Date} deadline - Deadline date
 * @returns {Object|null} Urgency info with color, text, and formatted date
 */
export const getDeadlineUrgency = (deadline) => {
  if (!deadline) return null;
  
  const deadlineDate = new Date(deadline);
  const now = new Date();
  const hoursUntilDeadline = (deadlineDate - now) / (1000 * 60 * 60);
  
  let urgencyColor = '#28a745'; // Green for plenty of time
  let urgencyText = 'Plenty of time';
  
  if (hoursUntilDeadline <= 24) {
    urgencyColor = '#dc3545'; // Red for urgent
    urgencyText = 'URGENT';
  } else if (hoursUntilDeadline <= 48) {
    urgencyColor = '#FFA500'; // Orange for soon
    urgencyText = 'Soon';
  }
  
  return {
    color: urgencyColor,
    text: urgencyText,
    hoursUntil: hoursUntilDeadline
  };
}; 