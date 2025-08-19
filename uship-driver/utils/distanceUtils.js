/**
 * Calculate distance between two points using Haversine formula
 * @param {number} lat1 - Latitude of first point
 * @param {number} lon1 - Longitude of first point  
 * @param {number} lat2 - Latitude of second point
 * @param {number} lon2 - Longitude of second point
 * @returns {number} Distance in miles
 */
export const calculateHaversineDistance = (lat1, lon1, lat2, lon2) => {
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
 * Calculate detour time for orders based on user's route
 * @param {Array} orders - Array of orders
 * @param {Object} startCoords - Start coordinates {lat, lng}
 * @param {Object} endCoords - End coordinates {lat, lng}
 * @returns {Array} Orders with time information
 */
export const calculateOrderDistances = async (orders, startCoords, endCoords) => {
  console.log('🚗 Calculating detour times for orders...');
  console.log('📍 Route:', startCoords, '→', endCoords);
  console.log('📦 Orders to process:', orders.length);
  
  // Simple validation
  if (!startCoords?.lat || !startCoords?.lng || !endCoords?.lat || !endCoords?.lng) {
    console.log('❌ Invalid route coordinates, returning orders without times');
    return orders.map(order => ({
      ...order,
      extraTime: 999999,
      detourTime: 999999,
      extraTimeText: 'Invalid route'
    }));
  }
  
  // Pre-filter orders to only include those within reasonable route range
  const filteredOrders = preFilterOrdersByRoute(orders, startCoords, endCoords, 15);
  
  if (filteredOrders.length === 0) {
    console.log('❌ No orders within route range, returning empty array');
    return [];
  }
  
  console.log(`📊 Processing ${filteredOrders.length} filtered orders...`);
  
  // Process each filtered order
  const ordersWithTimes = await Promise.all(filteredOrders.map(async (order) => {
    try {
      // Check if order has coordinates
      if (!order.pickupCoords?.lat || !order.pickupCoords?.lon || 
          !order.destinationCoords?.lat || !order.destinationCoords?.lon) {
        console.log(`❌ Order ${order.id} missing coordinates`);
        return {
          ...order,
          extraTime: 999999,
          detourTime: 999999,
          extraTimeText: 'Missing coordinates'
        };
      }
      
      // Convert lon to lng for consistency
      const pickup = {
        lat: order.pickupCoords.lat,
        lng: order.pickupCoords.lon
      };
      const destination = {
        lat: order.destinationCoords.lat,
        lng: order.destinationCoords.lon
      };
      
      // Calculate driving times using Google Maps Distance Matrix API
      const directRoute = await getDrivingDistanceAndTime(startCoords, endCoords);
      const startToPickup = await getDrivingDistanceAndTime(startCoords, pickup);
      const pickupToDest = await getDrivingDistanceAndTime(pickup, destination);
      const destToEnd = await getDrivingDistanceAndTime(destination, endCoords);

      const directTime = directRoute?.duration || 0;
      const detourTime = (startToPickup?.duration || 0) + (pickupToDest?.duration || 0) + (destToEnd?.duration || 0);
      const extraTime = detourTime - directTime;
      
      console.log(`📊 Detour calculation for order ${order.id}:`);
      console.log(`   Direct route: ${Math.round(directTime)} min`);
      console.log(`   With package: ${Math.round(detourTime)} min (${Math.round(startToPickup?.duration || 0)} + ${Math.round(pickupToDest?.duration || 0)} + ${Math.round(destToEnd?.duration || 0)})`);
      console.log(`   Extra time: ${Math.round(extraTime)} min`);
      
      // Calculate value ratio (price per hour for the extra time)
      const orderPrice = order.price || order.bidPrice || 0;
      // Convert detour time from minutes to hours, then calculate $/hour
      const detourTimeHours = extraTime / 60; // Convert minutes to hours
      const valueRatio = extraTime > 0 ? (orderPrice / detourTimeHours) : 0; // $/hour
      
      console.log(`✅ Order ${order.id}: ${Math.round(extraTime)}min extra, $${valueRatio.toFixed(2)}/hr`);
      
      return {
        ...order,
        extraTime: Math.round(extraTime),
        detourTime: Math.round(extraTime),
        extraTimeText: `${Math.round(extraTime)} min`,
        directTime: Math.round(directTime),
        totalDetourTime: Math.round(detourTime),
        valueRatio: valueRatio,
        pickupCoords: pickup,
        destinationCoords: destination,
        routeSegments: {
          startToPickup,
          pickupToDest,
          destToEnd,
          direct: directRoute
        }
      };
      
    } catch (error) {
      console.log(`❌ Cannot calculate detour time for order ${order.id}: ${error.message}`);
      return {
        ...order,
        extraTime: 999999,
        detourTime: 999999,
        extraTimeText: 'API error - skipped',
        skipOrder: true // Mark this order to be filtered out
      };
    }
  }));
  
  // Sort by extra time (least extra time first)
  ordersWithTimes.sort((a, b) => a.extraTime - b.extraTime);
  
  // Filter out orders that couldn't get real API data
  const validOrders = ordersWithTimes.filter(order => !order.skipOrder);
  
  console.log(`✅ Processed ${ordersWithTimes.length} orders, ${validOrders.length} with valid detour times`);
  return validOrders;
};

/**
 * Get driving distance and time using Firebase Cloud Function
 * @param {Object} origin - Origin coordinates {lat, lng}
 * @param {Object} destination - Destination coordinates {lat, lng}
 * @returns {Promise<Object>} Object with distance and duration info
 */
export const getDrivingDistanceAndTime = async (origin, destination) => {
  try {
    // Use Firebase Cloud Function for secure API calls
    const { httpsCallable } = await import('firebase/functions');
    const { functions } = await import('../config/firebase');
    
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
        console.log(`📍 Real route: ${element.distance.text} in ${element.duration.text}`);
        console.log(`📍 Raw API values: distance=${element.distance.value} meters, duration=${element.duration.value} seconds`);
        
        const result = {
          distance: element.distance.value / 1609.34, // Convert meters to miles
          distanceText: element.distance.text,
          duration: element.duration.value / 60, // Convert seconds to minutes
          durationText: element.duration.text
        };
        
        console.log(`📍 Converted values: distance=${result.distance.toFixed(1)} mi, duration=${result.duration.toFixed(1)} min`);
        return result;
      } else {
        console.log(`📍 API error: ${element.status} - cannot calculate detour time`);
        throw new Error(`Google Maps API error: ${element.status}`);
      }
    } else {
      console.log('📍 API response invalid - cannot calculate detour time');
      throw new Error('Invalid API response structure');
    }
    
  } catch (error) {
    console.log('📍 API call failed - cannot calculate detour time');
    throw error; // Re-throw so the calling function knows this order failed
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
  const crossTrackDistance = Math.asin(Math.sin(calculateHaversineDistance(lineStart.lat, lineStart.lon, point.lat, point.lon) / 3959) * Math.sin(dBearing)) * 3959;
  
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
export const isOrderWithinRouteRange = (order, userStart, userEnd, maxDeviationRatio = 0.15) => {
  const { pickupCoords, destinationCoords } = order;
  
  if (!pickupCoords || !destinationCoords) {
    return false; // Can't evaluate without coordinates
  }

  // Calculate route distance in miles
  const routeDistanceMiles = calculateHaversineDistance(
    userStart.lat, userStart.lng,
    userEnd.lat, userEnd.lng
  );
  
  // Calculate max deviation based on route length (15% of route distance)
  const maxDeviationMiles = Math.max(routeDistanceMiles * maxDeviationRatio, 5); // Minimum 5 miles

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
  
  // Check direction first - if dot product is negative, package goes in opposite direction
  if (dotProduct <= 0) {
    return false;
  }

  // Only proceed with bounding box check if direction is valid
  // Convert maxDeviationMiles to degrees (1 degree ≈ 69 miles at equator)
  const paddingDegrees = maxDeviationMiles / 69; // Convert miles to degrees
  const minLat = Math.min(userStart.lat, userEnd.lat) - paddingDegrees;
  const maxLat = Math.max(userStart.lat, userEnd.lat) + paddingDegrees;
  const minLon = Math.min(userStart.lng, userEnd.lng) - paddingDegrees;
  const maxLon = Math.max(userStart.lng, userEnd.lng) + paddingDegrees;

  // Check if both pickup and dropoff are within bounds
  const pickupInBounds = 
    pickupCoords.lat >= minLat && pickupCoords.lat <= maxLat &&
    pickupCoords.lon >= minLon && pickupCoords.lon <= maxLon;

  const dropoffInBounds = 
    destinationCoords.lat >= minLat && destinationCoords.lat <= maxLat &&
    destinationCoords.lon >= minLon && destinationCoords.lon <= maxLon;

  return pickupInBounds && dropoffInBounds;
};

/**
 * Pre-filter orders based on geometric proximity to user's route
 * @param {Array} orders - Array of orders
 * @param {Object} userStart - User's start coordinates {lat, lon}
 * @param {Object} userEnd - User's end coordinates {lat, lon}
 * @param {number} maxDeviationMiles - Maximum deviation from route in miles
 * @returns {Array} Filtered orders with coordinates
 */
export const preFilterOrdersByRoute = (orders, userStart, userEnd, maxDeviationRatio = 0.15) => {
  // Calculate route distance in miles
  const routeDistanceMiles = calculateHaversineDistance(
    userStart.lat, userStart.lng,
    userEnd.lat, userEnd.lng
  );
  
  // Calculate max deviation based on route length (15% of route distance)
  const maxDeviationMiles = Math.max(routeDistanceMiles * maxDeviationRatio, 5); // Minimum 5 miles
  
  console.log(`🔍 Pre-filtering ${orders.length} orders within ${maxDeviationMiles.toFixed(1)} miles (${(maxDeviationRatio * 100).toFixed(0)}% of ${routeDistanceMiles.toFixed(1)} mile route)...`);
  
  // Validate route coordinates
  if (!userStart?.lat || !userStart?.lng || !userEnd?.lat || !userEnd?.lng) {
    console.log('⚠️ Invalid route coordinates - showing all orders');
    return orders;
  }
  
  // Filter orders based on geometric proximity to route
  const filteredOrders = orders.filter(order => 
    isOrderWithinRouteRange(order, userStart, userEnd, maxDeviationMiles)
  );
  
  const filterPercentage = (filteredOrders.length / orders.length * 100).toFixed(1);
  console.log(`✅ ${filteredOrders.length}/${orders.length} orders within range (${filterPercentage}%)`);
  
  return filteredOrders;
};

/**
 * Format distance in a user-friendly way
 * @param {number} distanceMiles - Distance in miles
 * @returns {string} Formatted distance string
 */
export const formatDistance = (distanceMiles) => {
  if (distanceMiles < 0.01) {
    // Less than 0.01 miles = less than 53 feet
    const feet = Math.round(distanceMiles * 5280);
    return `${feet} feet`;
  } else if (distanceMiles < 0.1) {
    // Less than 0.1 miles = less than 528 feet
    const feet = Math.round(distanceMiles * 5280);
    return `${feet} feet`;
  } else if (distanceMiles < 1) {
    // Less than 1 mile
    const feet = Math.round(distanceMiles * 5280);
    return `${feet} feet`;
  } else {
    // 1 mile or more
    return `${distanceMiles.toFixed(1)} miles`;
  }
};