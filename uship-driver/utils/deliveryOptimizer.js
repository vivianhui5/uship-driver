import axios from 'axios';

const GOOGLE_API_KEY = "REDACTED";

// Haversine distance calculation
export const haversineDistance = (coord1, coord2) => {
  const R = 6371; // Earth's radius in km
  const lat1 = coord1[0] * Math.PI / 180;
  const lon1 = coord1[1] * Math.PI / 180;
  const lat2 = coord2[0] * Math.PI / 180;
  const lon2 = coord2[1] * Math.PI / 180;
  const dlat = lat2 - lat1;
  const dlon = lon2 - lon1;
  const a = Math.sin(dlat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dlon/2)**2;
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

// Check if point is close to route and in the right direction
export const isCloseToRoute = (pickup, dropoff, routeStart, routeEnd, maxKm = 80) => {
  console.log('\n🔍 Checking route compatibility:', {
    pickup: `[${pickup[0].toFixed(4)}, ${pickup[1].toFixed(4)}]`,
    dropoff: `[${dropoff[0].toFixed(4)}, ${dropoff[1].toFixed(4)}]`,
    routeStart: `[${routeStart[0].toFixed(4)}, ${routeStart[1].toFixed(4)}]`,
    routeEnd: `[${routeEnd[0].toFixed(4)}, ${routeEnd[1].toFixed(4)}]`
  });

  if (!pickup || !dropoff || !routeStart || !routeEnd || 
      !Array.isArray(pickup) || !Array.isArray(dropoff) || 
      !Array.isArray(routeStart) || !Array.isArray(routeEnd)) {
    console.log('❌ Invalid coordinates format');
    return false;
  }

  // Calculate normalized route vector
  const routeVector = {
    lat: routeEnd[0] - routeStart[0],
    lon: routeEnd[1] - routeStart[1]
  };

  // Calculate package vector (from pickup to dropoff)
  const packageVector = {
    lat: dropoff[0] - pickup[0],
    lon: dropoff[1] - pickup[1]
  };

  // Calculate dot product between route vector and package vector
  const latComponent = routeVector.lat * packageVector.lat;
  const lonComponent = routeVector.lon * packageVector.lon;
  const dotProduct = latComponent + lonComponent;
  
  console.log('📐 Vector analysis:', {
    routeVector: `[${routeVector.lat.toFixed(4)}, ${routeVector.lon.toFixed(4)}]`,
    packageVector: `[${packageVector.lat.toFixed(4)}, ${packageVector.lon.toFixed(4)}]`,
    components: {
      lat: latComponent.toFixed(4),
      lon: lonComponent.toFixed(4)
    },
    dotProduct: dotProduct.toFixed(4)
  });

  // Check direction first - if dot product is negative, package goes in opposite direction
  if (dotProduct <= 0) {
    console.log('❌ Rejected: Package direction opposes route direction');
    return false;
  }

  // Only proceed with bounding box check if direction is valid
  const minLat = Math.min(routeStart[0], routeEnd[0]) - 1; // ~111km padding
  const maxLat = Math.max(routeStart[0], routeEnd[0]) + 1;
  const minLon = Math.min(routeStart[1], routeEnd[1]) - 1;
  const maxLon = Math.max(routeStart[1], routeEnd[1]) + 1;

  // Check if both pickup and dropoff are within bounds
  const pickupInBounds = 
    pickup[0] >= minLat && pickup[0] <= maxLat &&
    pickup[1] >= minLon && pickup[1] <= maxLon;

  const dropoffInBounds = 
    dropoff[0] >= minLat && dropoff[0] <= maxLat &&
    dropoff[1] >= minLon && dropoff[1] <= maxLon;

  console.log('📦 Bounding box check:', {
    bounds: {
      lat: `[${minLat.toFixed(4)}, ${maxLat.toFixed(4)}]`,
      lon: `[${minLon.toFixed(4)}, ${maxLon.toFixed(4)}]`
    },
    pickupInBounds,
    dropoffInBounds
  });

  const isValid = pickupInBounds && dropoffInBounds;
  console.log(isValid ? '✅ Package accepted' : '❌ Package rejected: Outside bounds');
  
  return isValid;
};

// Get route information from Google Maps API
export const getRouteInfo = async (start, pickup, dropoff, end) => {
  try {
    let waypoints = '';
    if (pickup && dropoff) {
      // Ensure pickup comes before dropoff by not using optimize:true
      waypoints = `via:${pickup[0]},${pickup[1]}|via:${dropoff[0]},${dropoff[1]}`;
    }
    
    const origin = `${start[0]},${start[1]}`;
    const destination = `${end[0]},${end[1]}`;
    
    let url = `https://maps.googleapis.com/maps/api/directions/json?origin=${origin}&destination=${destination}&key=${GOOGLE_API_KEY}`;
    if (waypoints) {
      url += `&waypoints=${waypoints}`;
    }
    
    const response = await axios.get(url);
    const data = response.data;
    
    if (data.status !== "OK") {
      throw new Error(`Google Maps API error: ${data.status}`);
    }
    
    let totalDistance = 0;
    let totalDuration = 0;
    data.routes[0].legs.forEach(leg => {
      totalDistance += leg.distance.value;
      totalDuration += leg.duration.value;
    });
    
    return {
      distance: totalDistance / 1000, // Convert to km
      duration: totalDuration / 60    // Convert to minutes
    };
  } catch (error) {
    console.error('Route info error:', error);
    return { distance: Infinity, duration: Infinity };
  }
};

// Get route information from Google Maps API with multiple waypoints
export const getRouteInfoWithWaypoints = async (start, waypoints, end) => {
  try {
    const origin = `${start[0]},${start[1]}`;
    const destination = `${end[0]},${end[1]}`;
    
    // Format waypoints with via: to enforce order
    const waypointsStr = waypoints
      .map(point => `via:${point[0]},${point[1]}`)
      .join('|');
    
    let url = `https://maps.googleapis.com/maps/api/directions/json?origin=${origin}&destination=${destination}&key=${GOOGLE_API_KEY}`;
    if (waypointsStr) {
      url += `&waypoints=${waypointsStr}`;
    }
    
    const response = await axios.get(url);
    const data = response.data;
    
    if (data.status !== "OK") {
      throw new Error(`Google Maps API error: ${data.status}`);
    }
    
    let totalDistance = 0;
    let totalDuration = 0;
    data.routes[0].legs.forEach(leg => {
      totalDistance += leg.distance.value;
      totalDuration += leg.duration.value;
    });
    
    return {
      distance: totalDistance / 1000, // Convert to km
      duration: totalDuration / 60,   // Convert to minutes
      waypoint_order: Array.from({ length: waypoints.length }, (_, i) => i) // Return sequential order
    };
  } catch (error) {
    console.error('Route info error:', error);
    return { distance: Infinity, duration: Infinity, waypoint_order: [] };
  }
};

// Generate all possible combinations of packages up to maxSize
const generateCombinations = (packages, maxSize = 3) => {
  const combinations = [];
  const generate = (current, start) => {
    if (current.length > 0 && current.length <= maxSize) {
      combinations.push([...current]);
    }
    if (current.length === maxSize) return;
    
    for (let i = start; i < packages.length; i++) {
      current.push(packages[i]);
      generate(current, i + 1);
      current.pop();
    }
  };
  
  generate([], 0);
  return combinations;
};

// Calculate estimated detour
export const estimatedDetour = async (start, end, pickup, dropoff) => {
  try {
    console.log('🔄 Calculating detour for route:', {
      start,
      end,
      pickup,
      dropoff
    });

    // Get base route (direct from start to end)
    const baseRoute = await getRouteInfo(start, null, null, end);
    
    // Get full route with pickup and dropoff
    const fullRoute = await getRouteInfo(start, pickup, dropoff, end);
    
    console.log('📊 Route comparison:', {
      baseTime: baseRoute.duration.toFixed(1),
      fullTime: fullRoute.duration.toFixed(1),
      extraTime: (fullRoute.duration - baseRoute.duration).toFixed(1)
    });

    // Calculate the detour metrics
    const extraKm = fullRoute.distance - baseRoute.distance;
    const extraMin = fullRoute.duration - baseRoute.duration;
    
    console.log('✅ Route metrics:', {
      extraKm: extraKm.toFixed(1),
      extraMin: extraMin.toFixed(1)
    });
    
    return { extraKm, extraMin };
  } catch (error) {
    console.error('❌ Detour calculation error:', error);
    return { extraKm: Infinity, extraMin: Infinity };
  }
};

// Score individual packages
export const scorePackages = async (packages, driverStart, driverEnd) => {
  const scored = [];
  const filteredOut = [];
  
  console.log("Scoring individual packages...");
  
  for (const pkg of packages) {
    if (!pkg.pickup || !pkg.dropoff) {
      console.log(`❌ Skipping package ${pkg.id} - missing coordinates`);
      filteredOut.push(pkg);
      continue;
    }

    const { extraKm, extraMin } = await estimatedDetour(driverStart, driverEnd, pkg.pickup, pkg.dropoff);
    
    if (extraKm === Infinity) {
      console.log(`X Filtered out: ${pkg.pickup} → ${pkg.dropoff} (invalid route)`);
      filteredOut.push(pkg);
      continue;
    }
    
    const price = pkg.price || pkg.bidPrice || 0;
    const valueRatio = (price / (extraMin + 1e-6)) * 60; // Convert to per hour
    
    const scoredPackage = {
      ...pkg,
      detourKm: extraKm,
      detourMin: extraMin,
      valueRatio,
      bundleInfo: {
        type: 'individual',
        totalPrice: price,
        extraMin: extraMin,
        valueRatio,
        totalDistance: extraKm,
        packageCount: 1
      }
    };
    
    console.log(`✓ ${pkg.pickup} → ${pkg.dropoff} | Detour: ${extraMin.toFixed(1)} min, Value ratio: $${valueRatio.toFixed(2)}/hr`);
    scored.push(scoredPackage);
  }
  
  return { scored, filteredOut };
};

// DBSCAN clustering implementation for JavaScript
export const clusterPackagesDBSCAN = (packages, epsKm = 80, minSamples = 2) => {
  console.log('\n🔍 Starting DBSCAN clustering with:', {
    totalPackages: packages.length,
    epsKm,
    minSamples
  });

  const visited = new Set();
  const clusters = [];
  const noise = new Set();
  
  const getNeighbors = (point) => {
    // Include the point itself in neighbors count and don't filter visited points
    const neighbors = packages.filter(p => 
      haversineDistance(p.pickup, point.pickup) <= epsKm
    );

    // Debug distance calculations
    console.log('📏 Distance calculations from point:', {
      pointPickup: point.pickup,
      distances: packages.map(p => ({
        id: p.id,
        distance: haversineDistance(p.pickup, point.pickup),
        isNeighbor: haversineDistance(p.pickup, point.pickup) <= epsKm
      }))
    });

    console.log(`Found ${neighbors.length} neighbors within ${epsKm}km of point:`, {
      pointPickup: point.pickup,
      neighborCount: neighbors.length,
      neighborIds: neighbors.map(n => n.id)
    });
    return neighbors;
  };

  const expandCluster = (point, neighbors) => {
    console.log('🌱 Expanding cluster from point:', {
      pickup: point.pickup,
      pointId: point.id,
      initialNeighbors: neighbors.length,
      neighborIds: neighbors.map(n => n.id)
    });

    const cluster = [point];
    let neighborsToProcess = [...neighbors];
    let index = 0;
    
    while (index < neighborsToProcess.length) {
      const neighbor = neighborsToProcess[index];
      
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        const newNeighbors = getNeighbors(neighbor);
        
        if (newNeighbors.length >= minSamples) {
          console.log('📦 Adding new neighbors to process:', {
            pointId: neighbor.id,
            newNeighborsCount: newNeighbors.length,
            newNeighborIds: newNeighbors.map(n => n.id),
            totalToProcess: neighborsToProcess.length + newNeighbors.length
          });
          // Only add unprocessed neighbors
          const unprocessedNeighbors = newNeighbors.filter(n => 
            !neighborsToProcess.includes(n) && !cluster.includes(n)
          );
          neighborsToProcess = [...neighborsToProcess, ...unprocessedNeighbors];
        }
      }
      
      if (!cluster.includes(neighbor)) {
        cluster.push(neighbor);
      }
      index++;
    }
    
    console.log('✨ Cluster expanded to size:', {
      size: cluster.length,
      packageIds: cluster.map(p => p.id)
    });
    return cluster;
  };
  
  // Main DBSCAN loop
  packages.forEach((point, index) => {
    if (visited.has(point)) {
      console.log(`\n📍 Skipping visited point ${point.id}`);
      return;
    }
    
    console.log(`\n📍 Processing point ${index + 1}/${packages.length} (ID: ${point.id})`);
    visited.add(point);
    const neighbors = getNeighbors(point);
    
    if (neighbors.length < minSamples) {
      console.log(`👤 Point ${point.id} marked as noise (not enough neighbors)`);
      noise.add(point);
    } else {
      const cluster = expandCluster(point, neighbors);
      if (cluster.length >= minSamples) {
        clusters.push(cluster);
        console.log('🎯 New cluster formed:', {
          clusterSize: cluster.length,
          packageIds: cluster.map(p => p.id),
          totalClusters: clusters.length
        });
      }
    }
  });
  
  // Filter out single-item clusters
  const multiItemClusters = clusters.filter(cluster => cluster.length > 1);
  console.log('\n📊 DBSCAN Clustering Results:', {
    totalClusters: multiItemClusters.length,
    clusterSizes: multiItemClusters.map(c => c.length),
    clusterDetails: multiItemClusters.map(c => ({
      size: c.length,
      packageIds: c.map(p => p.id)
    })),
    noisePoints: noise.size,
    noiseIds: Array.from(noise).map(p => p.id),
    multiItemClusters: multiItemClusters.length
  });
  
  return multiItemClusters;
};

// Score a bundle of packages
const scoreBundleRoute = async (packages, driverStart, driverEnd) => {
  try {
    console.log('\n📦 Analyzing bundle:', {
      packageCount: packages.length,
      packageIds: packages.map(p => p.id),
      totalValue: packages.reduce((sum, pkg) => sum + (pkg.price || pkg.bidPrice || 0), 0)
    });

    // Get base route duration (direct from start to end)
    const baseRoute = await getRouteInfo(driverStart, null, null, driverEnd);
    console.log('🚗 Base route:', {
      distance: baseRoute?.distance ? baseRoute.distance.toFixed(1) + ' km' : 'N/A',
      duration: baseRoute?.duration ? baseRoute.duration.toFixed(1) + ' min' : 'N/A'
    });
    
    // Create array of all pickups first, then all dropoffs
    const pickups = packages.map(pkg => ({
      location: pkg.pickup,
      stopover: true,
      type: 'pickup',
      orderId: pkg.id
    }));

    const dropoffs = packages.map(pkg => ({
      location: pkg.dropoff,
      stopover: true,
      type: 'dropoff',
      orderId: pkg.id
    }));

    // Generate pickup permutations
    const pickupPermutations = generatePermutations(pickups);
    console.log(`Generated ${pickupPermutations.length} pickup permutations`);

    // Generate dropoff permutations
    const dropoffPermutations = generatePermutations(dropoffs);
    console.log(`Generated ${dropoffPermutations.length} dropoff permutations`);

    let bestRoute = null;
    let bestDuration = Infinity;

    // Try each combination of pickup and dropoff permutations
    for (const pickupPerm of pickupPermutations) {
      for (const dropoffPerm of dropoffPermutations) {
        // Combine pickups and dropoffs in order
        const waypoints = [...pickupPerm, ...dropoffPerm];
        
        // Get route with all waypoints
        const fullRoute = await getRouteInfoWithWaypoints(
          driverStart,
          waypoints.map(w => w.location),
          driverEnd
        );

        if (fullRoute?.duration !== Infinity && fullRoute.duration < bestDuration) {
          bestRoute = fullRoute;
          bestDuration = fullRoute.duration;
        }
      }
    }

    if (!bestRoute) {
      console.log('❌ No valid route found');
      return null;
    }

    // Calculate metrics for best route
    const totalPrice = packages.reduce((sum, pkg) => sum + (pkg.price || pkg.bidPrice || 0), 0);
    const extraMin = bestRoute.duration - (baseRoute?.duration || 0);
    const valueRatio = (totalPrice / (extraMin + 1e-6)) * 60; // Convert to per hour

    console.log('📊 Bundle analysis:', {
      metrics: {
        totalPrice: `$${totalPrice.toFixed(2)}`,
        extraTime: `${extraMin.toFixed(1)} min`,
        valueRatio: `$${valueRatio.toFixed(2)}/hr`,
        totalDistance: `${bestRoute.distance.toFixed(1)} km`
      }
    });
    
    return {
      type: 'bundle',
      packages,
      totalPrice,
      extraMin,
      valueRatio,
      totalDistance: bestRoute.distance,
      isValid: true,
      routeValid: true
    };
  } catch (error) {
    console.error('❌ Bundle analysis error:', error);
    return null;
  }
};

// Helper function to generate permutations
const generatePermutations = (arr) => {
  if (arr.length <= 1) return [arr];
  const result = [];
  
  for (let i = 0; i < arr.length; i++) {
    const current = arr[i];
    const remaining = [...arr.slice(0, i), ...arr.slice(i + 1)];
    const perms = generatePermutations(remaining);
    
    for (const perm of perms) {
      result.push([current, ...perm]);
    }
  }
  
  return result;
};

// Main optimization function
export const optimizeDeliveryBundles = async (packages, driverStart, driverEnd, epsKm = 80, minSamples = 2) => {
  console.log("\n=== STEP 1: ADDRESS TO COORDINATES CONVERSION ===");
  
  console.log('🚗 Driver route:', {
    start: `[${driverStart[0].toFixed(4)}, ${driverStart[1].toFixed(4)}]`,
    end: `[${driverEnd[0].toFixed(4)}, ${driverEnd[1].toFixed(4)}]`,
    totalPackages: packages.length
  });

  // Filter packages
  const validPackages = [];
  for (const p of packages) {
    console.log(`\n📦 Analyzing package ${p.id}:`);
    
    // Get coordinates from addresses
    let pickup = null;
    let dropoff = null;

    try {
      // Get pickup coordinates
      const pickupResponse = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(p.pickupAddress)}&key=${GOOGLE_API_KEY}`
      );
      const pickupData = await pickupResponse.json();
      
      if (pickupData.results && pickupData.results[0]?.geometry?.location) {
        const location = pickupData.results[0].geometry.location;
        pickup = [location.lat, location.lng];
      }

      // Get destination coordinates
      const dropoffResponse = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(p.destinationAddress)}&key=${GOOGLE_API_KEY}`
      );
      const dropoffData = await dropoffResponse.json();
      
      if (dropoffData.results && dropoffData.results[0]?.geometry?.location) {
        const location = dropoffData.results[0].geometry.location;
        dropoff = [location.lat, location.lng];
      }
    } catch (error) {
      console.error('Error getting coordinates:', error);
    }

    if (!pickup || !dropoff) {
      console.log(`❌ Missing coordinates for addresses:`, {
        pickup: p.pickupAddress,
        dropoff: p.destinationAddress
      });
      continue;
    }

    // Log coordinates
    console.log('📍 Coordinates:', {
      pickup: `[${pickup[0].toFixed(4)}, ${pickup[1].toFixed(4)}]`,
      dropoff: `[${dropoff[0].toFixed(4)}, ${dropoff[1].toFixed(4)}]`
    });

    // Use isCloseToRoute to check both direction and bounds
    if (!isCloseToRoute(pickup, dropoff, driverStart, driverEnd)) {
      console.log('❌ Package rejected by route compatibility check');
      continue;
    }

    console.log('✅ Package accepted - valid direction and within bounds');
    validPackages.push({
      ...p,
      pickup,
      dropoff,
      price: Number(p.bidPrice) || 0
    });
  }

  console.log(`\n📊 Initial filtering results:`, {
    total: packages.length,
    valid: validPackages.length,
    filtered: packages.length - validPackages.length,
    validIds: validPackages.map(p => p.id)
  });

  // Continue with scoring and bundling only valid packages
  console.log("\n=== STEP 2: SCORING INDIVIDUAL PACKAGES ===");
  const { scored, filteredOut } = await scorePackages(validPackages, driverStart, driverEnd);

  // Add individual package results
  const allResults = [];
  scored.forEach(pkg => {
    allResults.push({
      type: 'individual',
      packages: [pkg],
      totalPrice: pkg.price,
      extraMin: pkg.detourMin,
      valueRatio: pkg.valueRatio,
      totalDistance: pkg.detourKm
    });
  });

  // STEP 4: Bundle optimization
  console.log("\n=== STEP 4: BUNDLE OPTIMIZATION ===");
  const clusters = clusterPackagesDBSCAN(scored, epsKm, minSamples);
  console.log(`Found ${clusters.length} multi-item clusters with sizes:`, 
    clusters.map(c => c.length)
  );
  
  // Process multi-item clusters
  for (let i = 0; i < clusters.length; i++) {
    const group = clusters[i];
    console.log(`\n>> Processing Cluster ${i+1} with ${group.length} packages`);
    
    // Generate and score multi-package bundles
    console.log(`Generating combinations for ${group.length} packages...`);
    const combinations = generateCombinations(group, 3);
    console.log(`Generated ${combinations.length} possible combinations`);
    
    // Score each combination
    let processedBundles = 0;
    for (const combo of combinations) {
      // Only process combinations of size 2 or 3
      if (combo.length >= 2 && combo.length <= 3) {
        console.log(`\n=== Processing combination ${++processedBundles}/${combinations.length} ===`);
        const bundleScore = await scoreBundleRoute(combo, driverStart, driverEnd);
        if (bundleScore && bundleScore.isValid && bundleScore.routeValid) {
          allResults.push(bundleScore);
          console.log(`Added bundle to results: ${combo.length} packages, value ratio: ${bundleScore.valueRatio.toFixed(2)}`);
        }
      }
    }
  }
  
  // Sort all results by value ratio
  const sortedResults = allResults.sort((a, b) => b.valueRatio - a.valueRatio);
  
  console.log('\n=== OPTIMIZATION COMPLETE ===');
  console.log('Results summary:', {
    total: sortedResults.length,
    individual: sortedResults.filter(r => r.type === 'individual').length,
    bundles: sortedResults.filter(r => r.type === 'bundle').length,
    topResults: sortedResults.slice(0, 5).map(r => ({
      type: r.type,
      packages: r.packages.length,
      valueRatio: r.valueRatio.toFixed(2),
      extraMin: r.extraMin.toFixed(1)
    }))
  });

  return {
    results: sortedResults,
    stats: {
      total: packages.length,
      valid: validPackages.length,
      scored: scored.length,
      filtered: filteredOut.length,
      bundles: sortedResults.filter(r => r.type === 'bundle').length
    }
  };
}; 