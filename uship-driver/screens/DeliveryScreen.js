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
import { calculateOrderDistances } from '../utils/distanceUtils';
import { optimizeDeliveryBundles } from '../utils/deliveryOptimizer';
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
    if (selectedStart && selectedDestination && availableOrders.length > 0) {
      handleCalculateDistances();
    } else {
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
        where('status', '==', 'pending'),
        where('accepted', '==', '')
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
          accepted: orderData.accepted,
          userId: orderData.userId,
          deadline: orderData.deadline?.toDate?.() || orderData.deadline,
          createdAt: orderData.createdAt?.toDate?.() || orderData.createdAt,
          pickupCoords: orderData.pickupCoords,
          destinationCoords: orderData.destinationCoords,
          pickupAddress: orderData.pickupAddress,
          destinationAddress: orderData.destinationAddress,
          price: orderData.price || orderData.bidPrice
        });
        
        // Add all orders without filtering
            orders.push({
              id: doc.id,
              ...orderData,
          // Ensure coordinates are in the correct format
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
      // Normalize coordinates for consistency - use 'lng' property that calculateOrderDistances expects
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
        start: {
          coords: selectedStart.coords,
          normalized: startCoords
        },
        end: {
          coords: selectedDestination.coords,
          normalized: endCoords
        }
      });

      // Get orders that have either coordinates OR addresses (for geocoding)
      const normalizedOrders = availableOrders.filter(order => {
        // Check if order has coordinates
        const hasValidCoords = order.pickupCoords && order.destinationCoords && 
                              order.pickupCoords.lat && (order.pickupCoords.lon || order.pickupCoords.lng) && 
                              order.destinationCoords.lat && (order.destinationCoords.lon || order.destinationCoords.lng);
        
        // Check if order has addresses (for geocoding)
        const hasValidAddresses = order.pickupAddress && order.destinationAddress &&
                                 order.pickupAddress.trim() !== '' && order.destinationAddress.trim() !== '';
        
        const isValid = hasValidCoords || hasValidAddresses;
        
        if (!isValid) {
          console.log('⚠️ Skipping order with missing coordinates AND addresses:', order.id, {
            pickupCoords: order.pickupCoords,
            destinationCoords: order.destinationCoords,
            pickupAddress: order.pickupAddress,
            destinationAddress: order.destinationAddress
          });
        } else if (!hasValidCoords && hasValidAddresses) {
          console.log('✅ Including order with addresses (will geocode):', order.id, {
            pickupAddress: order.pickupAddress,
            destinationAddress: order.destinationAddress
          });
        }
        
        return isValid;
      });

      console.log('📦 Available orders:', normalizedOrders.map(order => ({
        id: order.id,
        pickup: { lat: order.pickupCoords.lat, lon: order.pickupCoords.lon || order.pickupCoords.lng },
        destination: { lat: order.destinationCoords.lat, lon: order.destinationCoords.lon || order.destinationCoords.lng }
      })));

      // Calculate distances for each order individually
      const ordersWithDistances = await Promise.all(
        normalizedOrders.map(async (order) => {
          try {
            // calculateOrderDistances expects orders with pickupAddress and destinationAddress
            // It will geocode these addresses to get coordinates
            const ordersWithTimeData = await calculateOrderDistances([order], startCoords, endCoords, coordinateCache, setCoordinateCache);
            const orderWithTime = ordersWithTimeData[0]; // Get the first (and only) order back
            
            return {
              ...order,
              bundleInfo: {
                type: 'individual',
                totalPrice: order.price || order.bidPrice || 0,
                extraMin: orderWithTime?.extraTime || 0,
                valueRatio: (order.price || order.bidPrice || 0) / Math.max(orderWithTime?.extraTime || 999999, 1),
                packageCount: 1,
                totalDistance: orderWithTime?.totalDistance || 0
              }
            };
          } catch (error) {
            console.log('⚠️ Error calculating distance for order:', order.id, error.message);
            return {
              ...order,
              bundleInfo: {
                type: 'individual',
                totalPrice: order.price || order.bidPrice || 0,
                extraMin: 999999, // Fallback for failed calculations
                valueRatio: (order.price || order.bidPrice || 0) / 999999,
                packageCount: 1,
                totalDistance: 0
              }
            };
          }
        })
      );

      console.log('📊 Orders with distances (individual only):', {
        total: ordersWithDistances.length,
        sample: ordersWithDistances.slice(0, 2).map(o => ({
          id: o.id,
          price: o.price,
          bundleInfo: o.bundleInfo
        }))
      });

      setOrdersWithDistance(ordersWithDistances);
    } catch (error) {
      console.error('❌ Error calculating distances:', error);
      Alert.alert('Error', 'Failed to calculate distances for orders');
    } finally {
      setLoadingDistances(false);
    }
  };

  const handleStartAddressSelect = (address) => {
    console.log('📍 Selected start address:', address);
    const formattedAddress = address.formatted_address || address.display_name;
    console.log('📍 Setting userStart to:', formattedAddress);
    setUserStart(formattedAddress);
    setSelectedStart({
      address: formattedAddress,
      coords: {
        lat: address.geometry?.location?.lat || address.lat,
        lon: address.geometry?.location?.lng || address.lon || address.geometry?.location?.lng
      }
    });
  };

  const handleDestinationAddressSelect = (address) => {
    console.log('📍 Selected destination address:', address);
    const formattedAddress = address.formatted_address || address.display_name;
    console.log('📍 Setting userDestination to:', formattedAddress);
    setUserDestination(formattedAddress);
    setSelectedDestination({
      address: formattedAddress,
      coords: {
        lat: address.geometry?.location?.lat || address.lat,
        lon: address.geometry?.location?.lng || address.lon || address.geometry?.location?.lng
      }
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

  const handleNegotiateOrder = (order) => {
    // Since bundling is disabled, all orders are individual
    setSelectedOrder(order);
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

  // Process orders to group bundles together
  const [processedOrders, renderedBundles, bundleCounts] = React.useMemo(() => {
    // Since bundling is disabled, treat all orders as individuals
    // Filter out orders with excessive detour times (over 3 hours = 180 minutes)
    const MAX_DETOUR_MINUTES = 180;
    
    const reasonableOrders = ordersWithDistance.filter(order => {
      const detourTime = order.bundleInfo?.extraMin || 999999;
      const isReasonable = detourTime <= MAX_DETOUR_MINUTES;
      
      if (!isReasonable) {
        console.log(`🚫 Filtering out order ${order.id}: ${Math.round(detourTime)} min detour (${(detourTime/60).toFixed(1)} hours)`);
      }
      
      return isReasonable;
    });
    
    const individuals = reasonableOrders.map(order => ({
      ...order,
      id: `individual-${order.id}`, // Unique ID for individuals
      valueRatio: order.bundleInfo?.valueRatio || 0
    }));

    // Sort by value ratio (highest first - best value for time)
    individuals.sort((a, b) => b.valueRatio - a.valueRatio);

    console.log('📈 Processed orders summary:', {
      total: ordersWithDistance.length,
      afterFiltering: reasonableOrders.length,
      filtered: ordersWithDistance.length - reasonableOrders.length,
      topOrders: individuals.slice(0, 3).map(o => ({
        id: o.id.replace('individual-', ''),
        detour: `${Math.round(o.bundleInfo?.extraMin || 0)} min`,
        price: o.price || o.bidPrice,
        valueRatio: o.valueRatio.toFixed(3)
      }))
    });

    return [
      individuals,
      new Set(), // No bundles rendered
      {
        bundleCount: 0, // No bundles
        individualCount: individuals.length
      }
    ];
  }, [ordersWithDistance]);

  const renderOrderItem = ({ item: order }) => {
    console.log('🔄 Rendering order:', {
      id: order.id,
      bundleInfo: order.bundleInfo,
      price: order.price || order.bidPrice
    });

    // Only render individual orders (bundling is disabled)
    return (
      <View style={styles.orderItemContainer}>
        <BundleCard
          key={`individual-${order.id}`}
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
            />

            <AddressInput
              label="To:"
              placeholder="Where are you going?"
              value={userDestination}
              onChangeText={setUserDestination}
              onSelectAddress={handleDestinationAddressSelect}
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
                  Found {bundleCounts.individualCount} individual orders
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
    marginBottom: 20,
    paddingHorizontal: 20,
  },
  routeContainer: {
    backgroundColor: '#fff',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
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
    borderTopColor: '#E5E5EA',
    padding: 16,
    backgroundColor: '#fff',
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