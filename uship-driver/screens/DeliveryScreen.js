import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  Alert,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ScreenHeader from '../components/ScreenHeader';
import AddressInput from '../components/AddressInput';
import NegotiationModal from '../components/NegotiationModal';
import OrderCard from '../components/OrderCard';
import BundleCard from '../components/BundleCard';
import { formatDate, formatDeadline } from '../utils/dateUtils';
import { calculateOrderDistances, preFilterOrdersByRoute } from '../utils/distanceUtils';

import { sendCompleteMessage, createOrFindConversation } from '../services/messagingService';
import { acceptOrder } from '../services/orderService';
import { Ionicons } from '@expo/vector-icons';
import { Timestamp } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';

export default function DeliveryScreen() {
  const navigation = useNavigation();
  const [availableOrders, setAvailableOrders] = useState([]);
  const { currentUser, userProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  
  // Negotiation modal states
  const [showNegotiationModal, setShowNegotiationModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  
  // Route-based ranking states
  const [userStart, setUserStart] = useState('');
  const [userDestination, setUserDestination] = useState('');
  const [selectedStart, setSelectedStart] = useState(null);
  const [selectedDestination, setSelectedDestination] = useState(null);
  const [ordersWithDistance, setOrdersWithDistance] = useState([]);
  const [loadingDistances, setLoadingDistances] = useState(false);
  const [filteringStats, setFilteringStats] = useState({ processed: 0, total: 0 });
  
  // Cache for coordinates to avoid repeated API calls
  const [coordinateCache, setCoordinateCache] = useState({});
  
  // Collapsible route section state
  const [isRouteExpanded, setIsRouteExpanded] = useState(true);

  useEffect(() => {
    if (userProfile) {
      loadAvailableOrders();
    }
  }, [userProfile]);

  // Calculate distances and rank orders when start/destination changes
  useEffect(() => {
    console.log('🔄 Route useEffect triggered:', {
      hasStart: !!selectedStart,
      hasDestination: !!selectedDestination,
      ordersCount: availableOrders.length,
      startCoords: selectedStart?.coords,
      endCoords: selectedDestination?.coords
    });

    const processOrders = async () => {
      if (selectedStart && selectedDestination && availableOrders.length > 0) {
        console.log('🚀 Triggering distance calculation...');
        await handleCalculateDistances();
      } else {
        console.log('📝 No route set, showing orders without distances...');
        // Convert all orders to bundle format for consistent UI
        const ordersWithBundleInfo = availableOrders.map(order => ({
          ...order,
          bundleInfo: {
            type: 'individual',
            totalPrice: order.price || order.bidPrice || 0,
            extraMin: 0,
            valueRatio: order.price || order.bidPrice || 0,
            packageCount: 1
          }
        }));
        
        // Sort by value ratio
        const sortedOrders = ordersWithBundleInfo.sort((a, b) => 
          (b.bundleInfo.valueRatio) - (a.bundleInfo.valueRatio)
        );
        
        console.log('📊 Orders without distances:', {
          total: sortedOrders.length,
          sample: sortedOrders.slice(0, 2).map(o => ({
            id: o.id,
            price: o.price || o.bidPrice,
            bundleInfo: o.bundleInfo
          }))
        });
        
        setOrdersWithDistance(sortedOrders);
      }
    };

    processOrders();
  }, [selectedStart, selectedDestination, availableOrders]);

  const loadAvailableOrders = async () => {
    try {
      console.log('🔍 Starting to load available orders...');
      const { db } = await import('../config/firebase');
      const { collection, query, where, getDocs } = await import('firebase/firestore');

      // Get all pending orders with empty 'accepted' field
      const ordersRef = collection(db, 'orders');
      console.log('📝 Creating query for orders collection...');
      
      const q = query(
        ordersRef,
        where('status', '==', 'pending')
      );
      console.log('🔎 Executing query...');

      const querySnapshot = await getDocs(q);
      console.log(`📊 Query returned ${querySnapshot.size} documents`);
      
      const orders = [];
      const now = new Date();
      console.log('⏰ Current time:', now.toISOString());
      
      querySnapshot.forEach((doc) => {
        const orderData = doc.data();
        console.log(`\n📦 Processing order ${doc.id}:`, {
          status: orderData.status,
          customerId: orderData.customerId,
          customerName: orderData.customerName,
          bidPrice: orderData.bidPrice,
          deadline: orderData.deadline,
          createdAt: orderData.createdAt?.toDate?.() || orderData.createdAt,
          pickupAddress: orderData.pickupAddress,
          destinationAddress: orderData.destinationAddress,
          pickupCoords: orderData.pickupCoords,
          destinationCoords: orderData.destinationCoords,
          packageType: orderData.packageType
        });
        
        // Add all pending orders and map field names correctly
        orders.push({
          id: doc.id,
          ...orderData,
          // Map customer fields to expected user fields
          userId: orderData.customerId,
          userName: orderData.customerName,
          userEmail: orderData.customerEmail,
          // Map price fields
          price: orderData.bidPrice,
          // Add package dimensions
          height: orderData.packageDimensions?.height,
          width: orderData.packageDimensions?.width,
          length: orderData.packageDimensions?.length,
          weight: orderData.packageWeight,
          notes: orderData.specialInstructions,
          // Ensure coordinates are in the correct format if they exist
          pickupCoords: orderData.pickupCoords ? {
            lat: orderData.pickupCoords.lat,
            lon: orderData.pickupCoords.lon || orderData.pickupCoords.lng
          } : null,
          destinationCoords: orderData.destinationCoords ? {
            lat: orderData.destinationCoords.lat,
            lon: orderData.destinationCoords.lon || orderData.destinationCoords.lng
          } : null
        });
      });

      console.log(`\n📊 Total orders loaded: ${orders.length}`);
      console.log('📍 Sample order coordinates:', orders.length > 0 ? {
        firstOrder: {
          id: orders[0].id,
          pickup: orders[0].pickupCoords,
          destination: orders[0].destinationCoords,
          price: orders[0].price || orders[0].bidPrice
        }
      } : 'No orders');

      // Sort by deadline (most urgent first) then by creation date
      orders.sort((a, b) => {
        // Orders with deadlines come first
        if (a.deadline && !b.deadline) return -1;
        if (!a.deadline && b.deadline) return 1;
        
        // Both have deadlines, sort by deadline
        if (a.deadline && b.deadline) {
          const deadlineA = a.deadline.toDate ? a.deadline.toDate() : new Date(a.deadline);
          const deadlineB = b.deadline.toDate ? b.deadline.toDate() : new Date(b.deadline);
          return deadlineA - deadlineB; // Most urgent first
        }
        
        // Neither has deadline, sort by creation date (newest first)
        const dateA = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt);
        const dateB = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
        return dateB - dateA;
      });

      setAvailableOrders(orders);
      console.log('✅ Orders loaded and sorted successfully');
    } catch (error) {
      console.error('❌ Error loading orders:', error);
      Alert.alert('Error', 'Failed to load available orders');
    }
    setLoading(false);
    setRefreshing(false);
  };

  const handleCalculateDistances = async () => {
    setLoadingDistances(true);
    try {
      // Debug what we have before coordinate extraction
      console.log('🔍 Debug selectedStart:', selectedStart);
      console.log('🔍 Debug selectedDestination:', selectedDestination);

      // Try to geocode missing coordinates
      if (!selectedStart?.coords?.lat && userStart) {
        console.log('🔍 Attempting to geocode start address:', userStart);
        try {
          const response = await fetch(
            `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(userStart)}&key=${process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY}`
          );
          const data = await response.json();
          if (data.results?.[0]?.geometry?.location) {
            const location = data.results[0].geometry.location;
            console.log('✅ Geocoded start coordinates:', location);
            setSelectedStart({
              address: userStart,
              coords: { lat: location.lat, lon: location.lng }
            });
          }
        } catch (error) {
          console.error('❌ Failed to geocode start address:', error);
        }
      }

      if (!selectedDestination?.coords?.lat && userDestination) {
        console.log('🔍 Attempting to geocode destination address:', userDestination);
        try {
          const response = await fetch(
            `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(userDestination)}&key=${process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY}`
          );
          const data = await response.json();
          if (data.results?.[0]?.geometry?.location) {
            const location = data.results[0].geometry.location;
            console.log('✅ Geocoded destination coordinates:', location);
            setSelectedDestination({
              address: userDestination,
              coords: { lat: location.lat, lon: location.lng }
            });
          }
        } catch (error) {
          console.error('❌ Failed to geocode destination address:', error);
        }
      }

      // Check if we still don't have coordinates after geocoding attempts
      const hasStartCoords = selectedStart?.coords?.lat;
      const hasDestCoords = selectedDestination?.coords?.lat;
      
      if (!hasStartCoords || !hasDestCoords) {
        console.warn('⚠️ Missing coordinates after geocoding attempts, skipping distance calculation');
        console.log('Missing coords details:', {
          selectedStart: selectedStart?.coords,
          selectedDestination: selectedDestination?.coords,
          hasStartCoords,
          hasDestCoords
        });
        return;
      }

      // Normalize coordinates for consistency
      const startCoords = {
        lat: selectedStart.coords.lat,
        lng: selectedStart.coords.lon || selectedStart.coords.lng
      };
      const endCoords = {
        lat: selectedDestination.coords.lat,
        lng: selectedDestination.coords.lon || selectedDestination.coords.lng
      };

      // Debug log the coordinates
      console.log('🚗 Route coordinates:', {
        start: startCoords,
        end: endCoords
      });

      // First filter orders that have either coordinates or addresses
      const ordersWithRequiredData = availableOrders.filter(order => {
        const hasCoords = order.pickupCoords && order.destinationCoords;
        const hasAddresses = order.pickupAddress && order.destinationAddress;
        
        if (!hasCoords && !hasAddresses) {
          console.log(`⚠️ Skipping order ${order.id} - no coordinates or addresses:`, {
            pickupCoords: order.pickupCoords,
            destinationCoords: order.destinationCoords,
            pickupAddress: order.pickupAddress,
            destinationAddress: order.destinationAddress
          });
          return false;
        }
        return true;
      });

      console.log(`📊 Orders with required data: ${ordersWithRequiredData.length}/${availableOrders.length}`);

      // Pre-filter by bounding box and vector direction (only orders within route range)
      const filteredOrders = ordersWithRequiredData.length > 0 
        ? await preFilterOrdersByRoute(
            ordersWithRequiredData,
            startCoords,
            endCoords,
            coordinateCache,
            setCoordinateCache,
            15 // maxDeviationMiles
          )
        : [];

      console.log(`📊 Orders after route filtering: ${filteredOrders.length}/${ordersWithRequiredData.length}`);

      // Calculate distances only for filtered orders (saves API calls)
      const ordersWithDistanceInfo = filteredOrders.length > 0 
        ? await calculateOrderDistances(
            filteredOrders, 
            startCoords, 
            endCoords, 
            coordinateCache, 
            setCoordinateCache
          )
        : [];

      // Add back orders that were skipped due to missing data (but not those filtered by route)
      const skippedOrders = availableOrders.filter(order => 
        !ordersWithRequiredData.find(dataOrder => dataOrder.id === order.id)
      ).map(order => ({
        ...order,
        detourTime: 999999, // High penalty so they appear last
        detourTimeText: 'Missing address/coordinate data'
      }));

      // Note: Orders filtered by route proximity are not included (they're truly filtered out)

      // Combine processed and skipped orders
      const allOrdersWithInfo = [...ordersWithDistanceInfo, ...skippedOrders];

      // Convert to consistent format with bundleInfo for rendering
      const processedOrders = allOrdersWithInfo.map(order => ({
        ...order,
        bundleInfo: {
          type: 'individual',
          totalPrice: order.price || order.bidPrice || 0,
          extraMin: order.detourTime || 0,
          valueRatio: (order.price || order.bidPrice || 0) / Math.max((order.detourTime || 1) / 60, 1/60), // Price per hour (detour minutes ÷ 60)
          packageCount: 1
        }
      }));

      // Sort by value ratio (price per hour of detour time)
      processedOrders.sort((a, b) => b.bundleInfo.valueRatio - a.bundleInfo.valueRatio);

      console.log('📊 Processed orders with distances:', {
        totalAvailable: availableOrders.length,
        withData: ordersWithRequiredData.length,
        withinRoute: filteredOrders.length,
        withDistances: ordersWithDistanceInfo.length,
        skippedNoData: skippedOrders.length,
        finalTotal: processedOrders.length,
        sample: processedOrders.slice(0, 3).map(o => ({
          id: o.id,
          price: o.price || o.bidPrice,
          detourTime: `${o.detourTime} min`,
          valuePerHour: `$${Math.round(o.bundleInfo.valueRatio)}/hr`
        }))
      });

      console.log('✅ Setting ordersWithDistance with processed orders');
      setOrdersWithDistance(processedOrders);
    } catch (error) {
      console.error('Error calculating distances:', error);
      Alert.alert('Error', 'Failed to calculate route distances');
    } finally {
      setLoadingDistances(false);
      console.log('🏁 Distance calculation completed');
    }
  };

  const handleStartAddressSelect = (address) => {
    console.log('📍 START ADDRESS SELECTED - Raw data:', address);
    const formattedAddress = address.formatted_address || address.display_name;
    
    // Extract coordinates from multiple possible locations
    const coords = {
      lat: address.geometry?.location?.lat || address.coords?.lat || address.lat,
      lon: address.geometry?.location?.lng || address.coords?.lng || address.coords?.lon || address.lon || address.lng
    };
    
    console.log('📍 Setting userStart to:', formattedAddress);
    console.log('📍 Start coordinates extracted:', coords);
    console.log('📍 Coordinate validation:', {
      hasLat: coords.lat !== undefined,
      hasLon: coords.lon !== undefined,
      latValue: coords.lat,
      lonValue: coords.lon
    });
    
    setUserStart(formattedAddress);
    setSelectedStart({
      address: formattedAddress,
      coords: coords
    });
  };

  const handleDestinationAddressSelect = (address) => {
    console.log('📍 DESTINATION ADDRESS SELECTED - Raw data:', address);
    const formattedAddress = address.formatted_address || address.display_name;
    
    // Extract coordinates from multiple possible locations
    const coords = {
      lat: address.geometry?.location?.lat || address.coords?.lat || address.lat,
      lon: address.geometry?.location?.lng || address.coords?.lng || address.coords?.lon || address.lon || address.lng
    };
    
    console.log('📍 Setting userDestination to:', formattedAddress);
    console.log('📍 Destination coordinates extracted:', coords);
    console.log('📍 Coordinate validation:', {
      hasLat: coords.lat !== undefined,
      hasLon: coords.lon !== undefined,
      latValue: coords.lat,
      lonValue: coords.lon
    });
    
    setUserDestination(formattedAddress);
    setSelectedDestination({
      address: formattedAddress,
      coords: coords
    });
  };

  // Add effect to monitor state changes
  useEffect(() => {
    console.log('🔄 Route state updated:', {
      userStart,
      userDestination,
      selectedStart,
      selectedDestination
    });
  }, [userStart, userDestination, selectedStart, selectedDestination]);

  // Monitor ordersWithDistance changes
  useEffect(() => {
    console.log('📦 ordersWithDistance updated:', {
      count: ordersWithDistance.length,
      hasDistances: ordersWithDistance.some(o => o.detourTime !== undefined),
      sample: ordersWithDistance.slice(0, 2).map(o => ({
        id: o.id,
        detourTime: o.detourTime,
        valueRatio: o.bundleInfo?.valueRatio
      }))
    });
  }, [ordersWithDistance]);

  const handleNegotiateOrder = (order) => {
    // If this is a bundle, pass the entire bundle info
    if (order.bundleInfo?.type === 'bundle') {
      const bundle = processedOrders.find(o => 
        o.id === `bundle-${order.bundleInfo.bundleKey}`
      );
      if (bundle) {
        setSelectedOrder({
          ...bundle,
          isBundle: true,
          bundleOrders: bundle.bundleOrders,
          totalPrice: bundle.bundleInfo.totalPrice,
          extraMin: bundle.bundleInfo.extraMin,
          valueRatio: bundle.bundleInfo.valueRatio
        });
      }
    } else {
    setSelectedOrder(order);
    }
    setShowNegotiationModal(true);
  };

  const handleNegotiationSubmit = async (negotiationData) => {
    try {
      if (negotiationData.type === 'accept') {
        // For accepting individual orders from a bundle
        if (negotiationData.orderId && selectedOrder.isBundle) {
          const individualOrder = selectedOrder.bundleOrders.find(
            order => order.id === negotiationData.orderId
          );
          if (individualOrder) {
            await handleAcceptOrder({
              ...individualOrder,
              bundleInfo: {
                ...selectedOrder.bundleInfo,
                type: 'bundle'
              }
            });
          }
        } else {
          // Accept as-is - either whole bundle or individual order
        await handleAcceptOrder(selectedOrder);
        }
      } else {
        // Send negotiation message - requires customer approval
        await sendNegotiationMessage(selectedOrder, negotiationData);
        Alert.alert('Success', 'Your counter-offer has been sent to the customer and they will need to approve it!');
      }
      
      setShowNegotiationModal(false);
    } catch (error) {
      console.error('Error handling negotiation:', error);
      Alert.alert('Error', 'Failed to process negotiation');
    }
  };

  const sendNegotiationMessage = async (order, proposalData) => {
    try {
      // For counter-offers of bundle orders, use the selected order's info
      const targetOrder = proposalData.orderId ? {
        id: proposalData.orderId,
        userId: order.bundleOrders.find(o => o.id === proposalData.orderId)?.userId,
        userName: order.bundleOrders.find(o => o.id === proposalData.orderId)?.userName,
        userEmail: order.bundleOrders.find(o => o.id === proposalData.orderId)?.userEmail
      } : order;

      // Create or find conversation between driver and customer
      const conversationId = await createOrFindConversation(
        targetOrder.userId,
        userProfile.id,
        {
          name: targetOrder.userName,
          email: targetOrder.userEmail
        },
        {
          name: userProfile.username,
          email: userProfile.email
        },
        targetOrder.id
      );

      // Create counter-offer message
      const messageText = `💼 Counter-offer for Order #${targetOrder.id.slice(-6)}:\n\n` +
        `Pickup: ${proposalData.pickupAddress}\n` +
        `Destination: ${proposalData.destinationAddress}\n` +
        `Price: $${proposalData.proposedPrice}\n\n` +
        `Do you accept these terms?`;

      // Send negotiation message
      const messageData = {
        conversationId: conversationId,
        senderId: userProfile.id,
        senderName: userProfile.username,
        message: messageText,
        messageType: 'negotiation',
        negotiationData: {
          orderId: targetOrder.id,
          pickupAddress: proposalData.pickupAddress,
          destinationAddress: proposalData.destinationAddress,
          proposedPrice: proposalData.proposedPrice,
          originalPrice: proposalData.originalPrice,
          driverInfo: {
            driverId: userProfile.id,
            driverName: userProfile.username,
            driverEmail: userProfile.email,
            driverPhone: userProfile.phoneNumber
          },
          status: 'pending'
        }
      };

      await sendCompleteMessage(messageData, conversationId);
    } catch (error) {
      console.error('Error sending negotiation message:', error);
      throw error;
    }
  };

  const handleAcceptOrder = async (order) => {
    try {
      console.log('🚀 Starting to accept order:', order);
      console.log('👤 userProfile:', userProfile);
      console.log('👤 currentUser:', currentUser);
      
      const { db } = await import('../config/firebase');
      const { doc, updateDoc, setDoc } = await import('firebase/firestore');

      const driverInfo = {
        driverId: userProfile?.id,
        driverName: userProfile?.username,
        driverEmail: userProfile?.email,
        driverPhone: userProfile?.phoneNumber
      };
      console.log('🚚 driverInfo to be written:', driverInfo);

      // If this is a bundle, accept all orders in the bundle
      if (order.isBundle && order.bundleOrders) {
        console.log('📦 Processing bundle acceptance:', {
          bundleSize: order.bundleOrders.length,
          totalPrice: order.totalPrice,
          valueRatio: order.valueRatio
        });

        // Generate a unique bundle key if not provided
        const bundleKey = order.bundleInfo?.bundleKey || `bundle-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

        // Update all orders in the bundle
        for (const bundledOrder of order.bundleOrders) {
          const orderRef = doc(db, 'orders', bundledOrder.id);
          const updateData = {
            status: 'accepted',
            driverId: userProfile?.id,
            driverName: userProfile?.username,
            driverEmail: userProfile?.email,
            driverPhone: userProfile?.phoneNumber,
            acceptedAt: Timestamp.fromDate(new Date()),
            bundleInfo: {
              isBundled: true,
              bundleKey: bundleKey,
              totalOrders: order.bundleOrders.length,
              bundleTotalPrice: order.totalPrice || 0,
              bundleValueRatio: order.valueRatio || 0,
              bundleExtraMin: order.extraMin || 0
            }
          };
          console.log(`📝 Updating bundled order ${bundledOrder.id} with data:`, updateData);
          await updateDoc(orderRef, updateData);
          
          // Create conversation for each order in bundle
          try {
            await createConversationForOrder(
              bundledOrder.id,
              {
                userId: bundledOrder.userId,
                userName: bundledOrder.userName,
                userEmail: bundledOrder.userEmail,
                pickupAddress: bundledOrder.pickupAddress,
                destinationAddress: bundledOrder.destinationAddress
              },
              driverInfo
            );
          } catch (conversationError) {
            console.error(`❌ Error creating conversation for bundled order ${bundledOrder.id}:`, conversationError);
          }
        }

        Alert.alert(
          'Success!', 
          `Bundle of ${order.bundleOrders.length} orders accepted successfully!\n\nConversations have been created with each customer. Check the Messages tab to coordinate pickups and deliveries.`,
          [
            { 
              text: 'View Messages', 
              onPress: () => navigation.navigate('Messages')
            },
            { text: 'OK', style: 'default' }
          ]
        );
      } else {
        // Single order acceptance - strip the individual- prefix for Firebase
        const orderId = order.id.replace('individual-', '');
        const orderRef = doc(db, 'orders', orderId);
        const orderData = {
          id: orderId,
          status: 'accepted',
          driverId: userProfile?.id,
          driverName: userProfile?.username,
          driverEmail: userProfile?.email,
          driverPhone: userProfile?.phoneNumber,
          acceptedAt: Timestamp.fromDate(new Date()),
          orderType: 'individual', // Add type as an attribute
          // Preserve original order data
          bidPrice: order.bidPrice,
          pickupAddress: order.pickupAddress,
          destinationAddress: order.destinationAddress,
          height: order.height,
          width: order.width,
          length: order.length,
          weight: order.weight,
          notes: order.notes,
          userId: order.userId,
          userName: order.userName,
          userEmail: order.userEmail,
          type: order.type || 'individual',
          createdAt: order.createdAt,
          updatedAt: Timestamp.fromDate(new Date())
        };
        // Remove any undefined fields from orderData
        Object.keys(orderData).forEach(key => {
          if (orderData[key] === undefined) {
            delete orderData[key];
          }
        });
        console.log('📝 Writing orderData to Firestore (no undefined fields):', orderData);
        // Use setDoc with merge option to create or update the document
        await setDoc(orderRef, orderData, { merge: true });

      // Create conversation between customer and driver
      try {
        const conversationId = await createConversationForOrder(
            orderId,
          {
            userId: order.userId,
            userName: order.userName,
            userEmail: order.userEmail,
            pickupAddress: order.pickupAddress,
            destinationAddress: order.destinationAddress
          },
          driverInfo
        );

        Alert.alert(
          'Success!', 
          'Order accepted successfully!\n\nA conversation has been created with the customer. Check the Messages tab to coordinate pickup and delivery.',
          [
            { 
              text: 'View Messages', 
              onPress: () => {
                navigation.navigate('Messages', { 
                  conversationId: conversationId,
                  otherUserName: order.userName,
                  fromProfile: true
                });
              } 
            },
            { text: 'OK', style: 'default' }
          ]
        );
      } catch (conversationError) {
        console.error('❌ Error creating conversation:', conversationError);
        Alert.alert(
          'Order Accepted!', 
          'Order accepted successfully! You can contact the customer manually if needed.'
        );
        }
      }
      
      // Refresh the list to remove the accepted order(s)
      loadAvailableOrders();

    } catch (error) {
      console.error('❌ Error accepting order:', error);
      Alert.alert('Error', 'Failed to accept order. Please try again.');
    }
  };

  // Import createConversationForOrder function
  const createConversationForOrder = async (orderId, customer, driver) => {
    try {
      const conversationId = await createOrFindConversation(
        customer.userId, 
        driver.driverId, 
        {
          name: customer.userName,
          username: customer.userName,
          email: customer.userEmail
        },
        {
          name: driver.driverName,
          username: driver.driverName,
          email: driver.driverEmail
        },
        orderId
      );

      // Add initial message from the driver who accepted
      const messageData = {
        conversationId: conversationId,
        senderId: driver.driverId,
        senderName: driver.driverName,
        message: `Hi! I've accepted your delivery order and will handle the pickup from ${customer.pickupAddress} to ${customer.destinationAddress}. Let's discuss a pick up time!'`,
      };

      await sendCompleteMessage(messageData, conversationId);

      return conversationId;
    } catch (error) {
      console.error('Error creating conversation:', error);
      throw error;
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadAvailableOrders();
  };



  // Process orders for rendering
  const [processedOrders, bundleCounts] = React.useMemo(() => {
    // All orders are individuals now, just add unique IDs and sort
    const processedItems = ordersWithDistance.map(order => ({
      ...order,
      id: `individual-${order.id}`, // Unique ID for rendering
      valueRatio: order.bundleInfo?.valueRatio || 0
    }));

    // Sort by value ratio
    processedItems.sort((a, b) => b.valueRatio - a.valueRatio);

    console.log('📊 Final processed orders for rendering:', {
      total: processedItems.length,
              sample: processedItems.slice(0, 3).map(o => ({
          id: o.id,
          originalId: o.id.replace('individual-', ''),
          price: o.price || o.bidPrice,
          valuePerHour: o.bundleInfo?.detourTime ? `$${Math.round(o.valueRatio)}/hr` : `$${o.price || o.bidPrice} (no route)`
        }))
    });

    return [
      processedItems,
      {
        bundleCount: 0,
        individualCount: processedItems.length
      }
    ];
  }, [ordersWithDistance]);

  const renderOrderItem = ({ item: order }) => {
    console.log('🔄 Rendering order:', {
      id: order.id,
      originalId: order.id.replace('individual-', ''),
      bundleInfo: order.bundleInfo,
      price: order.price || order.bidPrice
    });

    // All orders are individual orders now
    return (
      <View style={styles.orderItemContainer}>
        <BundleCard
          key={order.id}
          bundle={{
            packages: [order],
            totalPrice: order.bundleInfo?.totalPrice || order.price || order.bidPrice || 0,
            extraMin: order.bundleInfo?.extraMin || 0,
            valueRatio: order.bundleInfo?.valueRatio || 0,
            type: 'individual'
          }}
          onPress={handleNegotiateOrder}
          style={styles.bundleCard}
        />
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading available orders...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        icon="car-outline"
        title="Find Deliveries"
      />
      
      {/* Route Planning Section */}
      <View style={styles.routeSection}>
        <TouchableOpacity 
          style={styles.routeContainer}
          onPress={() => setIsRouteExpanded(!isRouteExpanded)}
        >
          <View style={styles.routeHeader}>
          <View style={styles.routeHeaderLeft}>
            <View style={styles.routeIconContainer}>
              <Ionicons name="map-outline" size={20} color="#007AFF" />
            </View>
            <View>
              <Text style={styles.routeHeaderText}>Enter Route</Text>
              <Text style={styles.routeHeaderSubtext}>
                Provide your route for optimal delivery tasks.
              </Text>
            </View>
          </View>
          <View style={styles.routeHeaderRight}>
            <Ionicons
              name={isRouteExpanded ? 'chevron-up' : 'chevron-down'}
              size={20}
              color="#666"
            />
          </View>
          </View>
        
        {isRouteExpanded && (
          <View style={styles.routeContent}>
            <AddressInput
              label="From:"
              placeholder="Where are you starting from?"
              value={userStart}
              onChangeText={setUserStart}
              onSelectAddress={handleStartAddressSelect}
              icon="location"
            />

            <AddressInput
              label="To:"
              placeholder="Where are you going?"
              value={userDestination}
              onChangeText={setUserDestination}
              onSelectAddress={handleDestinationAddressSelect}
              icon="flag"
            />

            {loadingDistances && (
              <View style={styles.calculatingContainer}>
                <ActivityIndicator color="#007AFF" size="small" />
                <Text style={styles.calculatingText}>Calculating driving times...</Text>
              </View>
            )}

            {selectedStart && selectedDestination && !loadingDistances && (
              <View style={styles.routeStatsContainer}>
                <View style={styles.routeStatsContent}>
                  <Ionicons name="checkmark-circle" size={20} color="#28a745" />
                  <Text style={styles.routeSetText}>
                    Showing all tasks with detour times
                  </Text>
                </View>
                <Text style={styles.filterStatsText}>
                  Found {ordersWithDistance.length} tasks
                </Text>
              </View>
            )}
          </View>
        )}
        </TouchableOpacity>
      </View>
      
      {ordersWithDistance.length === 0 ? (
        <ScrollView
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          contentContainerStyle={styles.emptyContainer}
        >
          <Text style={styles.emptyText}>No available tasks at the moment</Text>
          <Text style={styles.emptySubtext}>Pull down to refresh</Text>
        </ScrollView>
      ) : (
        <FlatList
          data={processedOrders}
          keyExtractor={(item) => item.id}
          renderItem={renderOrderItem}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          style={styles.ordersList}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="cube-outline" size={48} color="#ccc" />
              <Text style={styles.emptyText}>No orders available</Text>
              {selectedStart && selectedDestination && (
                <Text style={styles.emptySubtext}>
                  No orders found for your selected route
                </Text>
              )}
            </View>
          }
          ListHeaderComponent={
            ordersWithDistance.length > 0 && selectedStart && selectedDestination ? (
              <View style={styles.statsContainer}>
                <Text style={styles.statsText}>
                  Found {bundleCounts.individualCount} orders for your route
                </Text>
              </View>
            ) : null
          }
        />
      )}

      {/* Negotiation Modal */}
      <NegotiationModal
        visible={showNegotiationModal}
        onClose={() => setShowNegotiationModal(false)}
        order={selectedOrder}
        currentUser={userProfile}
        onSubmit={handleNegotiationSubmit}
      />


    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
    marginTop: Platform.OS === 'ios' ? 50 : 40,
  },
  header: {
    padding: 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e1e8ed',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1a1a1a',
  },
  subtitle: {
    fontSize: 16,
    color: '#666',
    marginTop: 4,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  emptyText: {
    fontSize: 18,
    color: '#666',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
  },
  listContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  routeSection: {
    marginBottom: 28,
    paddingHorizontal: 16,
  },
  routeContainer: {
    backgroundColor: '#fff',
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
    overflow: 'hidden',
  },
  routeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#fff',
  },
  routeHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 50,
  },
  routeIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F0F7FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  routeHeaderText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 2,
    flexShrink: 1,
  },
  routeHeaderSubtext: {
    fontSize: 13,
    color: '#666',
    flexShrink: 1,
  },
  routeHeaderRight: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f8f9fa',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  routeContent: {
    borderTopWidth: 1,
    borderTopColor: '#e1e5e9',
    padding: 20,
    backgroundColor: '#fff',
    position: 'relative',
    zIndex: 1,
  },


  addressInput: {
    marginBottom: 12,
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  calculatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  calculatingText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 8,
  },
  routeStatsContainer: {
    marginTop: 12,
    padding: 12,
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  routeStatsContent: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  routeSetText: {
    fontSize: 14,
    color: '#28a745',
    marginLeft: 8,
    fontWeight: '500',
  },
  filterStatsText: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    marginTop: 4,
  },
  statsContainer: {
    backgroundColor: '#f8f9fa',
    padding: 12,
    marginBottom: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  statsText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },
  tabBarWrapper: {
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  tabBar: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    backgroundColor: '#fff',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: 'transparent',
  },
  activeTab: {
    backgroundColor: '#007AFF',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  activeTabText: {
    color: '#fff',
  },
  orderItemContainer: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  bundleCard: {
    borderRadius: 0,
    shadowColor: 'transparent',
    shadowOffset: {
      width: 0,
      height: 0,
    },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
    backgroundColor: '#fff',
    margin: 0,
    marginBottom: 0,
  },
  navButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  navButtonDisabled: {
    backgroundColor: '#f8f9fa',
    shadowOpacity: 0,
    elevation: 0,
  },
  pageIndicator: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 12,
    backgroundColor: '#fff',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#E5E5EA',
  },
  pageIndicatorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#D1D1D6',
    opacity: 0.5,
  },
  pageIndicatorDotActive: {
    backgroundColor: '#007AFF',
    opacity: 1,
    transform: [{ scale: 1.2 }],
  },
  swipeActionContainer: {
    width: 100,
    height: '100%',
    backgroundColor: '#F0F7FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#E5E5EA',
  },
  swipeActionText: {
    color: '#007AFF',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
  },
  orderCard: {
    borderRadius: 0,
    marginBottom: 0,
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
    backgroundColor: '#fff',
  },

}); 