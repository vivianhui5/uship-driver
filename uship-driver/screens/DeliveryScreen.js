import React, { useState, useEffect, useRef } from 'react';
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
  Platform,
  SafeAreaView,
  Keyboard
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
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../config/firebase';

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
  const [isRouteExpanded, setIsRouteExpanded] = useState(true);
  
  // Refs for input fields
  const startInputRef = useRef(null);
  const destinationInputRef = useRef(null);
  
  // Cache for coordinates to avoid repeated API calls
  const [coordinateCache, setCoordinateCache] = useState({});
  
  // Initialize Firebase Functions
  const functions = getFunctions(app);
  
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
          // Use secure Cloud Function instead of direct API call
          const geocodeAddress = httpsCallable(functions, 'geocodeAddress');
          const result = await geocodeAddress({ address: userStart });
          
          if (result.data.success && result.data.coordinates) {
            const location = result.data.coordinates;
            console.log('✅ Geocoded start coordinates via Cloud Function:', location);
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
          // Use secure Cloud Function instead of direct API call
          const geocodeAddress = httpsCallable(functions, 'geocodeAddress');
          const result = await geocodeAddress({ address: userDestination });
          
          if (result.data.success && result.data.coordinates) {
            const location = result.data.coordinates;
            console.log('✅ Geocoded destination coordinates via Cloud Function:', location);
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

      // Calculate distances for all orders
      const ordersWithDistances = await calculateOrderDistances(availableOrders, startCoords, endCoords);
      setOrdersWithDistance(ordersWithDistances);
      
      // Automatically collapse the route section after successful calculation
      setTimeout(() => {
        setIsRouteExpanded(false);
      }, 1000);
      
    } catch (error) {
      console.error('❌ Error calculating distances:', error);
      Alert.alert('Error', 'Failed to calculate route distances. Please try again.');
    } finally {
      setLoadingDistances(false);
    }
  };

  const handleStartAddressSelect = (address) => {
    console.log('📍 Start address selected:', address);
    const formattedAddress = address.formatted_address || address.display_name;
    setUserStart(formattedAddress);
    setSelectedStart({
      address: formattedAddress,
      coords: {
        lat: address.geometry?.location?.lat || address.lat || 0,
        lng: address.geometry?.location?.lng || address.lon || 0
      }
    });
    
    // Automatically expand route section and move to destination input
    setIsRouteExpanded(true);
    setTimeout(() => {
      // Focus the destination input
      if (destinationInputRef.current) {
        destinationInputRef.current.focus();
      }
    }, 100);
  };

  const handleDestinationAddressSelect = (address) => {
    console.log('📍 Destination address selected:', address);
    const formattedAddress = address.formatted_address || address.display_name;
    setUserDestination(formattedAddress);
    setSelectedDestination({
      address: formattedAddress,
      coords: {
        lat: address.geometry?.location?.lat || address.lat || 0,
        lng: address.geometry?.location?.lng || address.lon || 0
      }
    });
    
    // Automatically calculate distances and collapse keyboard
    setTimeout(() => {
      handleCalculateDistances();
      // Dismiss keyboard
      Keyboard.dismiss();
    }, 200);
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
      const bundle = ordersWithDistance.find(o => 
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
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <View style={styles.loadingContent}>
            <ActivityIndicator color="#434fa8" size="large" />
            <Text style={styles.loadingText}>Finding available deliveries...</Text>
            <Text style={styles.loadingSubtext}>This may take a moment</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Clean Welcome Section */}
      <View style={styles.welcomeSection}>
        <Text style={styles.welcomeTitle}>Find Deliveries</Text>
        <View style={styles.welcomeSubtitle}>
          <Text style={styles.availableCount}>
            {processedOrders.length} available
          </Text>
          <TouchableOpacity style={styles.refreshIcon} onPress={onRefresh}>
            <Ionicons name="refresh-outline" size={18} color="#434fa8" />
          </TouchableOpacity>
        </View>
      </View>
      
      {/* Simple Route Planning */}
      <View style={styles.routeSection}>
        <View style={styles.routeCard}>
          <TouchableOpacity 
            style={styles.routeHeader}
            onPress={() => setIsRouteExpanded(!isRouteExpanded)}
            activeOpacity={0.7}
          >
            <View style={styles.routeHeaderLeft}>
              <Ionicons name="map-outline" size={22} color="#434fa8" />
              <Text style={styles.routeTitle}>Plan Your Route</Text>
            </View>
            <Ionicons
              name={isRouteExpanded ? 'chevron-up' : 'chevron-down'}
              size={20}
              color="#9ca3af"
            />
          </TouchableOpacity>

          {/* Route Status - Always visible when there are deliveries */}
          {selectedStart && selectedDestination && ordersWithDistance.length > 0 && (
            <View style={styles.routeStatusContainer}>
              <View style={styles.routeStatus}>
                <Ionicons name="checkmark-circle" size={18} color="#10b981" />
                <Text style={styles.routeStatusText}>
                  {ordersWithDistance.length} delivery{ordersWithDistance.length !== 1 ? 's' : ''} found
                </Text>
              </View>
            </View>
          )}

          {isRouteExpanded && (
            <>
              <View style={styles.routeInputs}>
                <Text style={styles.inputLabel}>Start</Text>
                <AddressInput
                  placeholder="Where are you starting from?"
                  value={userStart}
                  onChangeText={(text) => {
                    setUserStart(text);
                    if (text && !isRouteExpanded) {
                      setIsRouteExpanded(true);
                    }
                  }}
                  onSelectAddress={handleStartAddressSelect}
                  icon="location"
                  style={styles.startInput}
                  ref={startInputRef}
                />
                
                <Text style={styles.inputLabel}>End</Text>
                <AddressInput
                  placeholder="Where are you heading?"
                  value={userDestination}
                  onChangeText={(text) => {
                    setUserDestination(text);
                    if (text && !isRouteExpanded) {
                      setIsRouteExpanded(true);
                    }
                  }}
                  onSelectAddress={handleDestinationAddressSelect}
                  icon="flag"
                  style={styles.destinationInput}
                  ref={destinationInputRef}
                />
              </View>

              {loadingDistances && (
                <View style={styles.loadingRouteContainer}>
                  <ActivityIndicator color="#434fa8" size="small" />
                  <Text style={styles.loadingRouteText}>Finding optimal deliveries...</Text>
                </View>
              )}

              {!selectedStart || !selectedDestination ? (
                <View style={styles.routeHint}>
                  <Ionicons name="information-circle-outline" size={16} color="#6b7280" />
                  <Text style={styles.routeHintText}>
                    Set your route to find the best delivery opportunities
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </View>
      
      {/* Deliveries List */}
      <View style={styles.deliveriesSection}>
        {ordersWithDistance.length === 0 ? (
          <ScrollView
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
            }
            contentContainerStyle={styles.emptyContainer}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="cube-outline" size={64} color="#9ca3af" />
              </View>
              <Text style={styles.emptyTitle}>No deliveries available</Text>
              <Text style={styles.emptyDescription}>
                {selectedStart && selectedDestination 
                  ? 'No deliveries found for your selected route. Try adjusting your route or check back later.'
                  : 'Set your route to find optimal deliveries, or browse all available orders below.'
                }
              </Text>
            </View>
          </ScrollView>
        ) : (
          <FlatList
            data={ordersWithDistance}
            keyExtractor={(item) => item.id}
            renderItem={renderOrderItem}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
            }
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            initialNumToRender={3}
            maxToRenderPerBatch={5}
            windowSize={5}
          />
        )}
      </View>

      {/* Negotiation Modal */}
      <NegotiationModal
        visible={showNegotiationModal}
        onClose={() => setShowNegotiationModal(false)}
        order={selectedOrder}
        currentUser={userProfile}
        onSubmit={handleNegotiationSubmit}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Main Container
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },

  // Loading States
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  loadingContent: {
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  loadingText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1f2937',
    marginTop: 16,
    marginBottom: 4,
  },
  loadingSubtext: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
  },

  // Clean Welcome Section
  welcomeSection: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 8,
  },
  welcomeTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
  },
  welcomeSubtitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  availableCount: {
    fontSize: 15,
    color: '#6b7280',
    fontWeight: '500',
  },
  refreshIcon: {
    padding: 6,
    borderRadius: 12,
    backgroundColor: '#f0f4ff',
  },

  // Route Planning Section
  routeSection: {
    paddingHorizontal: 24,
    paddingBottom: 20,
  },
  routeCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    overflow: 'hidden',
  },
  routeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    paddingBottom: 16,
  },
  routeHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  routeTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1e293b',
    marginLeft: 12,
  },
  routeStatusContainer: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  routeStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f4ff',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#dbeafe',
  },
  routeStatusText: {
    fontSize: 14,
    color: '#10b981',
    fontWeight: '600',
    marginLeft: 8,
  },
  routeInputs: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  inputLabel: {
    fontSize: 14,
    color: '#6b7280',
    marginBottom: 6,
    fontWeight: '500',
  },
  startInput: {
    marginBottom: 16,
  },
  destinationInput: {
    marginBottom: 0,
  },
  loadingRouteContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f4ff',
    borderRadius: 8,
    padding: 10,
    marginHorizontal: 20,
    marginTop: 8,
  },
  loadingRouteText: {
    fontSize: 13,
    color: '#434fa8',
    fontWeight: '500',
    marginLeft: 6,
  },
  routeHint: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f9fafb',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginHorizontal: 20,
    marginBottom: 20,
  },
  routeHintText: {
    fontSize: 13,
    color: '#6b7280',
    marginLeft: 8,
  },

  // Deliveries Section
  deliveriesSection: {
    flex: 1,
    paddingHorizontal: 24,
  },
  listContainer: {
    paddingTop: 8,
    paddingBottom: 20,
  },
  ordersList: {
    flex: 1,
  },

  // Empty State
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingVertical: 40,
  },
  emptyState: {
    alignItems: 'center',
    maxWidth: 280,
  },
  emptyIcon: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#f9fafb',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyDescription: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#434fa8',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptyActionText: {
    fontSize: 14,
    color: '#ffffff',
    fontWeight: '600',
    marginLeft: 5,
  },

  // Order Item Container
  orderItemContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    marginBottom: 8,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  bundleCard: {
    borderRadius: 0,
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
    backgroundColor: '#ffffff',
    margin: 0,
    marginBottom: 0,
  },

  // Legacy styles (keeping for compatibility)
  addressInput: {
    marginBottom: 12,
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  calculatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    backgroundColor: '#f0f4ff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0e7ff',
  },
  calculatingText: {
    fontSize: 14,
    color: '#434fa8',
    marginLeft: 8,
    fontWeight: '500',
  },
  // New styles for simple route planning
  routeStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f4ff',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#dbeafe',
  },
  routeStatusText: {
    fontSize: 14,
    color: '#10b981',
    fontWeight: '600',
    marginLeft: 8,
  },
  routeStatusContainer: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  routeHint: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f9fafb',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginHorizontal: 20,
    marginBottom: 20,
  },
  routeHintText: {
    fontSize: 13,
    color: '#6b7280',
    marginLeft: 8,
  },
  loadingRouteContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f4ff',
    borderRadius: 8,
    padding: 10,
    marginHorizontal: 20,
    marginTop: 8,
  },
  loadingRouteText: {
    fontSize: 13,
    color: '#434fa8',
    fontWeight: '500',
    marginLeft: 6,
  },
}); 