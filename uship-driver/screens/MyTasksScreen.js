import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  Alert,
  RefreshControl,
  TouchableOpacity
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import MyTaskOrderCard from '../components/MyTaskOrderCard';
import { getDriverActiveOrders, updateOrderStatus } from '../services/orderService';
import { startLiveLocationSharing, stopLiveLocationSharing, pauseLiveLocationSharing, resumeLiveLocationSharing } from '../services/locationService';
import { sendCompleteMessage, createOrFindConversation } from '../services/messagingService';
import { transferFundsToDriver } from '../services/paymentService';
import ScreenHeader from '../components/ScreenHeader';

export default function MyTasksScreen() {
  const navigation = useNavigation();
  const [acceptedOrders, setAcceptedOrders] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Add focus effect to reload orders when screen is focused
  useFocusEffect(
    React.useCallback(() => {
      if (currentUser) {
        loadAcceptedOrders();
      }
    }, [currentUser])
  );

  useEffect(() => {
    loadCurrentUser();
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadAcceptedOrders();
    }
  }, [currentUser]);

  const loadCurrentUser = async () => {
    try {
      const userDataString = await AsyncStorage.getItem('currentUser');
      if (userDataString) {
        setCurrentUser(JSON.parse(userDataString));
      }
    } catch (error) {
      console.error('Error loading user:', error);
    }
  };

  const loadAcceptedOrders = async () => {
    try {
      console.log('🔍 Starting to load accepted orders...');
      console.log('👤 Current user ID:', currentUser.id);
      
      const orders = await getDriverActiveOrders(currentUser.id);
      console.log('📦 Orders returned from getDriverActiveOrders:', orders);
      
      setAcceptedOrders(orders);
      console.log('✅ Orders set to state:', orders.length);
    } catch (error) {
      console.error('❌ Error loading accepted orders:', error);
      Alert.alert('Error', 'Failed to load your tasks');
    }
    setLoading(false);
    setRefreshing(false);
  };

  const handleOpenChat = async (chatInfo) => {
    try {
      // Log the chat info to see its structure
      console.log('Chat info:', chatInfo);
      console.log('Current user:', currentUser);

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

      // Get the correct user IDs
      const customerId = order.userId;
      const driverId = order.driverId;

      // Validate required fields with more detailed error
      if (!customerId) {
        console.error('Missing customer ID in order:', order);
        throw new Error('Missing customer ID');
      }
      if (!driverId) {
        console.error('Missing driver ID in order:', order);
        throw new Error('Missing driver ID');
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

  const handleOrderStatusUpdate = async (orderId, newStatus) => {
    try {
      console.log('🔄 Starting order status update:', {
        orderId,
        newStatus,
        currentUser: currentUser?.id,
        acceptedOrdersCount: acceptedOrders?.length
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
          driverId: order.driverId
        } : null
      });

      if (!order) {
        throw new Error('Order not found in accepted orders');
      }

      // Update order status
      console.log('📝 Calling updateOrderStatus...');
      await updateOrderStatus(orderId, newStatus, currentUser.id);
      console.log('✅ Order status updated successfully');
      
      // If order is marked as delivered, transfer funds to driver
      if (newStatus === 'delivered') {
        console.log('💰 Processing delivery payment...');
        
        // Get the correct price (bidPrice or price)
        const transferAmount = order.bidPrice || order.price;
        
        if (!transferAmount) {
          console.error('❌ No valid price found for transfer:', {
            orderId,
            bidPrice: order.bidPrice,
            price: order.price
          });
          throw new Error('No valid price found for transfer');
        }

        try {
          console.log('💸 Initiating transfer:', {
            driverId: currentUser.id,
            amount: transferAmount,
            orderId: order.id
          });
          
          await transferFundsToDriver(currentUser.id, transferAmount, orderId);
          console.log('✅ Funds transferred successfully for order:', orderId);
        } catch (transferError) {
          console.error('❌ Error transferring funds:', {
            error: transferError.message,
            stack: transferError.stack,
            orderId,
            driverId: currentUser.id,
            amount: transferAmount
          });
          Alert.alert(
            'Payment Error',
            'The order was marked as delivered, but there was an error processing the payment. Please contact support.'
          );
        }
      }
      
      // Reload orders to reflect the new status
      console.log('🔄 Reloading orders...');
      await loadAcceptedOrders();
      console.log('✅ Orders reloaded successfully');
    } catch (error) {
      console.error('❌ Error updating order status:', {
        error: error.message,
        stack: error.stack,
        orderId,
        newStatus,
        currentUser: currentUser?.id,
        acceptedOrdersCount: acceptedOrders?.length
      });
      Alert.alert('Error', 'Failed to update order status');
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadAcceptedOrders();
  };

  const renderOrderItem = ({ item: order }) => (
    <MyTaskOrderCard
      order={order}
      currentUser={currentUser}
      onChatPress={handleOpenChat}
      onStatusUpdate={handleOrderStatusUpdate}
      showDistance={true}
    />
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading your tasks...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        icon="list-outline"
        title="Accepted Deliveries"
        subtitle="Manage your accepted deliveries."
      />

      {acceptedOrders.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="car-outline" size={64} color="#ccc" />
          <Text style={styles.emptyText}>No active tasks</Text>
          <Text style={styles.emptySubtext}>Accept delivery requests from the New Tasks tab</Text>
        </View>
      ) : (
        <FlatList
          data={acceptedOrders}
          keyExtractor={(item) => item.id}
          renderItem={renderOrderItem}
          refreshControl={
            <RefreshControl 
              refreshing={refreshing} 
              onRefresh={onRefresh}
              colors={['#007AFF']}
              tintColor="#007AFF"
            />
          }
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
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
    paddingHorizontal: 20,
  },
  emptyText: {
    fontSize: 18,
    color: '#666',
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
  },
  listContainer: {
    padding: 20,
  },
  orderCard: {
    marginBottom: 20,
  },
  orderActions: {
    marginTop: 10,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#007AFF',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
  },
  secondaryButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#007AFF',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  secondaryButtonText: {
    color: '#007AFF',
  },
  buttonDisabled: {
    opacity: 0.5,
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
}); 