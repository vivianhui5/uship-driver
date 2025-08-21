import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  Alert,
  RefreshControl,
  TouchableOpacity,
  Platform,
  ScrollView,
  Dimensions,
  Animated,
  SafeAreaView,
  ActivityIndicator
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import Swipeable from 'react-native-gesture-handler/Swipeable';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import MyTaskOrderCard from '../components/MyTaskOrderCard';
import { getDriverActiveOrders, updateOrderStatus } from '../services/orderService';
import { startLiveLocationSharing, stopLiveLocationSharing, pauseLiveLocationSharing, resumeLiveLocationSharing } from '../services/locationService';
import { sendCompleteMessage, createOrFindConversation } from '../services/messagingService';
import { transferFundsToDriver, processCustomerPayment } from '../services/paymentService';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../config/firebase';
import { formatDate } from '../utils/dateUtils';

export default function MyTasksScreen() {
  const navigation = useNavigation();
  const { currentUser, userProfile } = useAuth();
  const [acceptedOrders, setAcceptedOrders] = useState([]);
  const [deliveredOrders, setDeliveredOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('current'); // 'current' or 'delivered'
  const [expandedBundles, setExpandedBundles] = useState(new Set());
  const [currentOrderIndexes, setCurrentOrderIndexes] = useState({});
  const [processingPayments, setProcessingPayments] = useState(new Set());

  const toggleBundle = (bundleId) => {
    setExpandedBundles(prev => {
      const newSet = new Set(prev);
      if (newSet.has(bundleId)) {
        newSet.delete(bundleId);
      } else {
        newSet.add(bundleId);
      }
      return newSet;
    });
  };

  // Group orders by bundle
  const currentOrders = React.useMemo(() => {
    // Get the correct array based on active tab
    const orders = activeTab === 'current' ? acceptedOrders : deliveredOrders;
    
    // Create a map to group orders by bundle key
    const bundleMap = new Map();
    
    orders.forEach(order => {
      if (!order || !order.id) {
        console.warn('Found invalid order:', order);
        return;
      }

      if (order.bundleInfo?.isBundled && order.bundleInfo?.bundleKey) {
        const key = order.bundleInfo.bundleKey;
        if (!bundleMap.has(key)) {
          bundleMap.set(key, {
            id: key,
            isBundle: true,
            orders: [],
            status: order.status,
            bundleInfo: order.bundleInfo
          });
        }
        bundleMap.get(key).orders.push(order);
      } else {
        // For non-bundled orders, use the order ID as key
        bundleMap.set(order.id, {
          id: order.id,
          isBundle: false,
          orders: [order],
          status: order.status
        });
      }
    });

    return Array.from(bundleMap.values());
  }, [activeTab, acceptedOrders, deliveredOrders]);

  // Add isEmpty calculation to useMemo as well
  const isEmpty = React.useMemo(() => {
    return !currentOrders || currentOrders.length === 0;
  }, [currentOrders]);

  // Add focus effect to reload orders when screen is focused
  useFocusEffect(
    React.useCallback(() => {
      if (userProfile) {
        loadOrders();
      }
    }, [userProfile])
  );

  // Remove loadCurrentUser and related effect
  useEffect(() => {
    if (userProfile) {
      loadOrders();
    }
  }, [userProfile]);

  const loadOrders = async () => {
    try {
      console.log('🔍 Starting to load orders...');
      console.log('�� Current user ID:', userProfile.id);

      // Direct query to get all orders for this driver
      const ordersQuery = query(
        collection(db, 'orders'),
        where('driverId', '==', userProfile.id)
      );
      
      const querySnapshot = await getDocs(ordersQuery);
      const allDriverOrders = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      console.log('📦 ALL DRIVER ORDERS:', JSON.stringify(allDriverOrders, null, 2));
      
      // Separate current and delivered orders
      // Include cancelled orders in current (active) tab, but exclude them if cancellation fee was processed
      const current = allDriverOrders.filter(order => 
        order.status !== 'delivered' && 
        !(order.status === 'cancelled' && order.cancellationFeeProcessed)
      );
      const delivered = allDriverOrders.filter(order => order.status === 'delivered');

      console.log('📊 Order filtering results:', {
        total: allDriverOrders.length,
        current: current.length,
        delivered: delivered.length,
        currentStatuses: current.map(o => o.status),
        deliveredStatuses: delivered.map(o => o.status)
      });

      // Sort current orders by status priority
      const sortedCurrent = current.sort((a, b) => {
        const statusPriority = {
          'on-the-way': 0,
          'accepted': 1,
          'cancelled': 2
        };
        return statusPriority[a.status] - statusPriority[b.status];
      });

      // Sort delivered orders by delivery time
      const sortedDelivered = delivered.sort((a, b) => {
        const timeA = a.actualDeliveryTime?.toDate?.() || a.actualDeliveryTime || a.updatedAt?.toDate?.() || a.updatedAt || 0;
        const timeB = b.actualDeliveryTime?.toDate?.() || b.actualDeliveryTime || b.updatedAt?.toDate?.() || b.updatedAt || 0;
        return timeB - timeA; // Most recent first
      });

      console.log('📅 Sorted delivered orders:', sortedDelivered.map(o => ({
        id: o.id,
        status: o.status,
        actualDeliveryTime: o.actualDeliveryTime?.toDate?.() || o.actualDeliveryTime,
        updatedAt: o.updatedAt?.toDate?.() || o.updatedAt
      })));
      
      setAcceptedOrders(sortedCurrent);
      setDeliveredOrders(sortedDelivered);
      console.log('✅ Orders set to state:', {
        current: sortedCurrent.length,
        delivered: sortedDelivered.length,
        activeTab: activeTab
      });
    } catch (error) {
      console.error('❌ Error loading orders:', error);
      Alert.alert('Error', 'Failed to load your tasks');
    }
    setLoading(false);
    setRefreshing(false);
  };

  const handleOpenChat = async (chatInfo) => {
    try {
      // Log the chat info to see its structure
      console.log('Chat info:', chatInfo);
      console.log('Current user:', userProfile);

      // If we already have a conversationId, just navigate to it
      if (chatInfo.conversationId) {
        navigation.navigate('Messages', { 
          conversationId: chatInfo.conversationId, 
          otherUserName: chatInfo.otherUserName,
          fromProfile: true 
        });
        return;
      }

      // Otherwise, find the full order object
      const order = acceptedOrders.find(o => o.id === chatInfo.orderId);
      if (!order) {
        throw new Error('Order not found');
      }

      // Get the correct user IDs - try multiple possible field names
      const customerId = order.userId || order.customerId || order.user?.id;
      const driverId = order.driverId || order.driver?.id || userProfile?.id;

      // Debug logging to see actual order structure
      console.log('Order structure debug:', {
        orderKeys: Object.keys(order),
        userId: order.userId,
        customerId: order.customerId,
        driverId: order.driverId,
        userProfileId: userProfile?.id,
        selectedCustomerId: customerId,
        selectedDriverId: driverId
      });

      // Validate required fields with more detailed error
      if (!customerId) {
        console.error('Missing customer ID in order:', {
          order,
          availableFields: Object.keys(order),
          userProfile
        });
        throw new Error('Missing customer ID - check order data structure');
      }
      if (!driverId) {
        console.error('Missing driver ID in order:', {
          order,
          availableFields: Object.keys(order),
          userProfile
        });
        throw new Error('Missing driver ID - check order data structure');
      }

      // Ensure all required fields have fallback values
      const customerInfo = {
        name: order.userName || 'Customer',
        username: order.userName || 'Customer',
        email: order.userEmail || 'customer@example.com'
      };

      const driverInfo = {
        name: order.driverName || 'Driver',
        username: order.driverName || 'Driver',
        email: order.driverEmail || 'driver@example.com'
      };

      console.log('Creating conversation with:', {
        customerId,
        driverId,
        customerInfo,
        driverInfo,
        orderId: order.id
      });

      const conversationId = await createOrFindConversation(
        customerId,
        driverId,
        customerInfo,
        driverInfo,
        order.id
      );

      navigation.navigate('Messages', { 
        conversationId, 
        otherUserName: customerInfo.name,
        fromProfile: true 
      });
    } catch (error) {
      console.error('Error opening chat:', error);
      Alert.alert('Error', 'Failed to open chat. Please try again.');
    }
  };

  const handleOrderStatusUpdate = async (orderId, newStatus, flagReason = null, cancellationFeeProcessed = false) => {
    try {
      console.log('🔄 Starting order status update:', {
        orderId,
        newStatus,
        currentUser: userProfile?.id,
        acceptedOrdersCount: acceptedOrders?.length,
        timestamp: new Date().toISOString()
      });

      // Find the order first and log its details
      const order = acceptedOrders.find(o => o.id === orderId);
      console.log('📦 Found order:', {
        orderId,
        orderExists: !!order,
        orderDetails: order ? {
          id: order.id,
          status: order.status,
          price: order.price,
          bidPrice: order.bidPrice,
          driverId: order.driverId,
          userId: order.userId,
          customerName: order.userName,
          driverName: order.driverName,
          pickupAddress: order.pickupAddress,
          destinationAddress: order.destinationAddress,
          createdAt: order.createdAt?.toDate?.() || order.createdAt,
          updatedAt: order.updatedAt?.toDate?.() || order.updatedAt
        } : null
      });

      if (!order) {
        throw new Error('Order not found in accepted orders');
      }

      // Update order status
      console.log('📝 Calling updateOrderStatus...');
      await updateOrderStatus(orderId, newStatus, userProfile.id);
      console.log('✅ Order status updated successfully');

      // If order is marked as delivered, process payments
      if (newStatus === 'delivered') {
        console.log('💰 Starting payment processing for delivered order:', {
          orderId,
          customerId: order.userId,
          driverId: userProfile.id,
          timestamp: new Date().toISOString()
        });
        
        // Get the correct price (bidPrice or price)
        const transferAmount = Number(order.bidPrice || order.price);
        
        if (!transferAmount || isNaN(transferAmount) || transferAmount <= 0) {
          console.error('❌ Invalid transfer amount:', {
            orderId,
            bidPrice: order.bidPrice,
            price: order.price,
            convertedAmount: transferAmount,
            orderDetails: {
              status: order.status,
              customerId: order.userId,
              driverId: order.driverId
            }
          });
          throw new Error('Invalid transfer amount: must be a positive number');
        }

        console.log('💵 Payment amount determined:', {
          orderId,
          amount: transferAmount,
          originalBidPrice: order.bidPrice,
          originalPrice: order.price,
          source: order.bidPrice ? 'bidPrice' : 'price',
          timestamp: new Date().toISOString()
        });

        try {
          // Set processing state to show loading UI
          setProcessingPayments(prev => new Set(prev).add(orderId));
          
          // First, process customer payment to business
          console.log('💳 Initiating customer payment process:', {
            orderId,
            customerId: order.userId,
            amount: transferAmount,
            timestamp: new Date().toISOString()
          });

          const customerPayment = await processCustomerPayment(orderId, order.userId, transferAmount);
          console.log('✅ Customer payment processed successfully:', {
            orderId,
            paymentIntentId: customerPayment.id,
            status: customerPayment.status,
            amount: transferAmount,
            timestamp: new Date().toISOString()
          });

          // Then, transfer funds to driver
          console.log('💸 Initiating driver transfer:', {
            orderId,
            driverId: userProfile.id,
            amount: transferAmount,
            timestamp: new Date().toISOString()
          });

          const driverTransfer = await transferFundsToDriver(userProfile.id, transferAmount, orderId);
          console.log('✅ Driver transfer completed successfully:', {
            orderId,
            transferId: driverTransfer.id,
            amount: transferAmount,
            driverId: userProfile.id,
            timestamp: new Date().toISOString()
          });

          // Log complete payment flow
          console.log('🎉 Complete payment flow successful:', {
            orderId,
            customerId: order.userId,
            driverId: userProfile.id,
            amount: transferAmount,
            customerPaymentId: customerPayment.id,
            driverTransferId: driverTransfer.id,
            timestamp: new Date().toISOString()
          });

          // Clear processing state on success
          setProcessingPayments(prev => {
            const newSet = new Set(prev);
            newSet.delete(orderId);
            return newSet;
          });

        } catch (paymentError) {
          console.error('❌ Payment processing error:', {
            error: paymentError.message,
            stack: paymentError.stack,
            orderId,
            driverId: userProfile.id,
            amount: transferAmount,
            customerId: order.userId,
            timestamp: new Date().toISOString(),
            errorDetails: {
              name: paymentError.name,
              code: paymentError.code,
              type: paymentError.type
            }
          });
          Alert.alert(
            'Payment Error',
            'The order was marked as delivered, but there was an error processing the payments. Please contact support.'
          );

          // Clear processing state on error
          setProcessingPayments(prev => {
            const newSet = new Set(prev);
            newSet.delete(orderId);
            return newSet;
          });
        }
      }

      // Handle cancellation fee processing
      if (cancellationFeeProcessed) {
        console.log('💰 Cancellation fee processed, updating order:', {
          orderId,
          timestamp: new Date().toISOString()
        });
        
        // Update order to mark cancellation fee as processed
        await updateOrderStatus(orderId, 'cancelled', userProfile.id, null, true);
        console.log('✅ Order marked with cancellation fee processed');
      }
      
      // Reload orders to reflect the new status
      console.log('🔄 Reloading orders after status update:', {
        orderId,
        newStatus,
        timestamp: new Date().toISOString()
      });
      await loadOrders();
      console.log('✅ Orders reloaded successfully');
    } catch (error) {
      console.error('❌ Error in order status update:', {
        error: error.message,
        stack: error.stack,
        orderId,
        newStatus,
        currentUser: userProfile?.id,
        acceptedOrdersCount: acceptedOrders?.length,
        timestamp: new Date().toISOString(),
        errorDetails: {
          name: error.name,
          code: error.code,
          type: error.type
        }
      });
      Alert.alert('Error', 'Failed to update order status');
    }
  };

  const onRefresh = () => {
    console.log('🔄 Starting refresh...', {
      activeTab,
      currentOrdersCount: acceptedOrders.length,
      deliveredOrdersCount: deliveredOrders.length
    });
    setRefreshing(true);
    loadOrders();
  };

  const renderTabBar = () => (
    <View style={styles.tabBarWrapper}>
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'current' && styles.activeTab]}
          onPress={() => setActiveTab('current')}
        >
          <Text style={[styles.tabText, activeTab === 'current' && styles.activeTabText]}>
            Current Deliveries
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'delivered' && styles.activeTab]}
          onPress={() => setActiveTab('delivered')}
        >
          <Text style={[styles.tabText, activeTab === 'delivered' && styles.activeTabText]}>
            Delivered
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderOrderItem = ({ item: orderGroup }) => {
    if (!orderGroup) return null;

    const isBundle = orderGroup.isBundle;
    const orders = orderGroup.orders;
    const currentIndex = currentOrderIndexes[orderGroup.id] || 0;
    const currentOrder = orders[currentIndex];
    const showNavigation = orders.length > 1;

    return (
      <View style={styles.orderGroupContainer}>
                {orders.length > 1 && (
          <View style={styles.bundleHeader}>
            <View style={styles.bundleHeaderLeft}>
              <Ionicons name="cube-outline" size={20} color="#434fa8" />
              <Text style={styles.bundleHeaderText}>
                Order {currentIndex + 1} of {orders.length}
              </Text>
            </View>
            {showNavigation && (
              <View style={styles.bundleHeaderRight}>
                <TouchableOpacity 
                  style={[styles.navButton, currentIndex === 0 && styles.navButtonDisabled]}
                  onPress={() => {
                    if (currentIndex > 0) {
                      setCurrentOrderIndexes({
                        ...currentOrderIndexes,
                        [orderGroup.id]: currentIndex - 1
                      });
                    }
                  }}
                  disabled={currentIndex === 0}
                >
                  <Ionicons 
                    name="chevron-back" 
                    size={24} 
                    color={currentIndex === 0 ? "#ccc" : "#434fa8"} 
                  />
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.navButton, currentIndex === orders.length - 1 && styles.navButtonDisabled]}
                  onPress={() => {
                    if (currentIndex < orders.length - 1) {
                      setCurrentOrderIndexes({
                        ...currentOrderIndexes,
                        [orderGroup.id]: currentIndex + 1
                      });
                    }
                  }}
                  disabled={currentIndex === orders.length - 1}
                >
                  <Ionicons 
                    name="chevron-forward" 
                    size={24} 
                    color={currentIndex === orders.length - 1 ? "#ccc" : "#434fa8"} 
                  />
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        <GestureHandlerRootView>
          <Swipeable
            key={currentOrder.id}
            renderRightActions={showNavigation && currentIndex < orders.length - 1 ? () => (
              <View style={styles.swipeActionContainer}>
                <Ionicons name="chevron-forward" size={24} color="#434fa8" />
                <Text style={styles.swipeActionText}>Next Order</Text>
              </View>
            ) : null}
            renderLeftActions={showNavigation && currentIndex > 0 ? () => (
              <View style={styles.swipeActionContainer}>
                <Ionicons name="chevron-back" size={24} color="#434fa8" />
                <Text style={styles.swipeActionText}>Previous Order</Text>
              </View>
            ) : null}
            onSwipeableWillOpen={(direction) => {
              if (!showNavigation) return;
              
              if (direction === 'right' && currentIndex < orders.length - 1) {
                setCurrentOrderIndexes({
                  ...currentOrderIndexes,
                  [orderGroup.id]: currentIndex + 1
                });
              } else if (direction === 'left' && currentIndex > 0) {
                setCurrentOrderIndexes({
                  ...currentOrderIndexes,
                  [orderGroup.id]: currentIndex - 1
                });
              }
            }}
            friction={1}
            leftThreshold={30}
            rightThreshold={30}
            overshootLeft={false}
            overshootRight={false}
            useNativeAnimations={true}
          >
            <MyTaskOrderCard
              order={currentOrder}
              currentUser={userProfile}
              onChatPress={handleOpenChat}
              onStatusUpdate={handleOrderStatusUpdate}
              showDistance={true}
              style={styles.orderCard}
              hideHeader={true}
              processingPayment={processingPayments.has(currentOrder.id)}
              onNavigateToProfile={() => navigation.navigate('Profile')}
              onRouteError={(error) => {
                if (error?.message?.includes('ZERO_RESULTS')) {
                  console.warn('No route found for order:', currentOrder.id, error);
                  Alert.alert(
                    'Route Unavailable',
                    'Unable to calculate route for this delivery. The location might be inaccessible by road.',
                    [{ text: 'OK' }]
                  );
                } else {
                  console.error('Route calculation error:', error);
                }
              }}
            />
          </Swipeable>
        </GestureHandlerRootView>

        {showNavigation && (
          <View style={styles.pageIndicator}>
            {orders.map((_, index) => (
              <TouchableOpacity
                key={index}
                onPress={() => {
                  setCurrentOrderIndexes({
                    ...currentOrderIndexes,
                    [orderGroup.id]: index
                  });
                }}
                style={[
                  styles.pageIndicatorDot,
                  index === currentIndex && styles.pageIndicatorDotActive
                ]}
              />
            ))}
          </View>
        )}
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator color="#434fa8" size="large" />
          <Text style={styles.loadingText}>Loading your deliveries...</Text>
          <Text style={styles.loadingSubtext}>Please wait</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Clean Header */}
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <View>
            <Text style={styles.headerTitle}>My Deliveries</Text>
            <Text style={styles.headerSubtitle}>
              {acceptedOrders.length} active • {deliveredOrders.length} completed
            </Text>
          </View>
        </View>
      </View>

      {/* Clean Tab Bar */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'current' && styles.activeTab]}
          onPress={() => setActiveTab('current')}
        >
          <Text style={[styles.tabText, activeTab === 'current' && styles.activeTabText]}>
            Active ({acceptedOrders.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'delivered' && styles.activeTab]}
          onPress={() => setActiveTab('delivered')}
        >
          <Text style={[styles.tabText, activeTab === 'delivered' && styles.activeTabText]}>
            Completed ({deliveredOrders.length})
          </Text>
        </TouchableOpacity>
      </View>

      {isEmpty ? (
        <ScrollView
          refreshControl={
            <RefreshControl 
              refreshing={refreshing} 
              onRefresh={onRefresh}
              tintColor="#434fa8"
              colors={["#434fa8"]}
            />
          }
          contentContainerStyle={styles.emptyContainer}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Ionicons 
                name={activeTab === 'delivered' ? "checkmark-done-circle-outline" : "car-outline"} 
                size={48} 
                color="#9ca3af" 
              />
            </View>
            <Text style={styles.emptyTitle}>
              {activeTab === 'delivered' ? 'No completed deliveries' : 'No active deliveries'}
            </Text>
            <Text style={styles.emptyDescription}>
              {activeTab === 'delivered' 
                ? 'Your completed deliveries will appear here'
                : 'Accept deliveries to see them here'}
            </Text>
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={currentOrders}
          renderItem={renderOrderItem}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContainer}
          refreshControl={
            <RefreshControl 
              refreshing={refreshing} 
              onRefresh={onRefresh}
              tintColor="#434fa8"
              colors={["#434fa8"]}
            />
          }
          showsVerticalScrollIndicator={false}
          style={styles.list}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  
  // Loading State
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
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
  
  // Clean Header
  header: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerContent: {
    paddingHorizontal: 0,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 15,
    color: '#6b7280',
    fontWeight: '500',
  },
  
  // Clean Tab Bar
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    marginHorizontal: 24,
    marginTop: 16,
    marginBottom: 8,
    borderRadius: 12,
    padding: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 8,
  },
  activeTab: {
    backgroundColor: '#434fa8',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
  },
  activeTabText: {
    color: '#ffffff',
  },
  
  // List
  list: {
    paddingHorizontal: 24,
  },
  listContainer: {
    paddingTop: 8,
    paddingBottom: 24,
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
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#f3f4f6',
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
  orderActions: {
    marginTop: 10,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    minWidth: 100,
    justifyContent: 'center',
  },
  chatButton: {
    backgroundColor: '#434fa8',
  },
  completeButton: {
    backgroundColor: '#34C759',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  locationControls: {
    marginBottom: 8,
    padding: 12,
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e1e8ed',
  },
  locationStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  locationStatusText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 4,
  },
  locationActiveText: {
    color: '#28a745',
    fontWeight: '600',
  },
  locationButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  locationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 6,
  },
  pauseButton: {
    backgroundColor: '#FF9500',
  },
  resumeButton: {
    backgroundColor: '#28a745',
  },
  stopButton: {
    backgroundColor: '#dc3545',
  },
  locationButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 4,
  },
  orderGroupContainer: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  bundleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    backgroundColor: '#F0F7FF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
  },
  bundleHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bundleHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bundleHeaderText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#434fa8',
    marginLeft: 8,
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
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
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
    backgroundColor: '#434fa8',
    opacity: 1,
    transform: [{ scale: 1.2 }],
  },
  swipeActionContainer: {
    width: 100,
    height: '100%',
    backgroundColor: '#F0F7FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  swipeActionText: {
    color: '#434fa8',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
  },
}); 