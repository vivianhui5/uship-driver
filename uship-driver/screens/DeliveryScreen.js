import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity,
  Alert,
  RefreshControl,
  SafeAreaView,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Animated,
  TextInput
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../config/firebase';
import { Timestamp } from 'firebase/firestore';
import { createConversationForOrder, sendCompleteMessage } from '../services/messagingService';
import OrderCard from '../components/OrderCard';
import BundleCard from '../components/BundleCard';
import BundleSwiper from '../components/BundleSwiper';
import NegotiationModal from '../components/NegotiationModal';
import PaymentSetupRequiredModal from '../components/PaymentSetupRequiredModal';
import { calculateOrderDistances } from '../utils/distanceUtils';
import { optimizeDeliveryBundles } from '../utils/deliveryOptimizer';
import { RecentAddressesService } from '../services/recentAddressesService';

export default function DeliveryScreen() {
  const navigation = useNavigation();
  const [availableOrders, setAvailableOrders] = useState([]);
  const { currentUser, userProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  
  // Order acceptance modal states
  const [showOrderAcceptModal, setShowOrderAcceptModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  
  // Payment setup required modal state
  const [showPaymentSetupModal, setShowPaymentSetupModal] = useState(false);
  const [pendingOrder, setPendingOrder] = useState(null);
  
  // Route-based ranking states
  const [userStart, setUserStart] = useState('');
  const [userDestination, setUserDestination] = useState('');
  const [selectedStart, setSelectedStart] = useState(null);
  const [selectedDestination, setSelectedDestination] = useState(null);
  const [ordersWithDistance, setOrdersWithDistance] = useState([]);
  const [loadingDistances, setLoadingDistances] = useState(false);
  const [filteringStats, setFilteringStats] = useState({ processed: 0, total: 0 });
  const [isRouteExpanded, setIsRouteExpanded] = useState(true);
  
  // Route planning modal state
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [tempStart, setTempStart] = useState('');
  const [tempDestination, setTempDestination] = useState('');
  
  // Multi-step form state
  const [currentStep, setCurrentStep] = useState(1);
  const [slideAnim] = useState(new Animated.Value(0));
  
  // Address suggestions state
  const [startSuggestions, setStartSuggestions] = useState([]);
  const [destSuggestions, setDestSuggestions] = useState([]);
  
  // Recent addresses state
  const [recentStartAddresses, setRecentStartAddresses] = useState([]);
  const [recentDestAddresses, setRecentDestAddresses] = useState([]);
  const [showRecentStart, setShowRecentStart] = useState(false);
  const [showRecentDest, setShowRecentDest] = useState(false);
  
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
      loadRecentAddresses();
    }
  }, [userProfile]);

  const loadRecentAddresses = async () => {
    try {
      const addresses = await RecentAddressesService.getRecentAddresses();
      setRecentStartAddresses(addresses);
      setRecentDestAddresses(addresses);
    } catch (error) {
      console.error('Error loading recent addresses:', error);
    }
  };

  const handleSelectRecentStartAddress = async (recentAddress) => {
    setTempStart(recentAddress.formatted_address);
    setTempStartLocation({
      coords: { lat: recentAddress.lat, lng: recentAddress.lon },
      address: recentAddress.formatted_address
    });
    setShowRecentStart(false);
    setStartSuggestions([]);
  };

  const handleSelectRecentDestAddress = async (recentAddress) => {
    setTempDestination(recentAddress.formatted_address);
    setTempDestLocation({
      coords: { lat: recentAddress.lat, lng: recentAddress.lon },
      address: recentAddress.formatted_address
    });
    setShowRecentDest(false);
    setDestSuggestions([]);
  };

  const saveAddressToRecent = async (addressData) => {
    try {
      await RecentAddressesService.addRecentAddress(addressData);
      await loadRecentAddresses(); // Refresh the list
    } catch (error) {
      console.error('Error saving address to recent:', error);
    }
  };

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
          extraTime: -1, // Also set on order object for OrderCard component
          bundleInfo: {
            type: 'individual',
            totalPrice: order.price || order.bidPrice || 0,
            extraMin: -1, // Use -1 to indicate no route calculation available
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
        // Only attempt geocoding if the start text looks like a complete address
        // This prevents API calls on partial input
        if (userStart.length >= 5 && (userStart.includes(',') || userStart.length >= 10)) {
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
        } else {
          console.log('🔍 Skipping geocoding for incomplete start address:', userStart);
        }
      }

      if (!selectedDestination?.coords?.lat && userDestination) {
        // Only attempt geocoding if the destination text looks like a complete address
        // This prevents API calls on partial input like "Phil" instead of "Philadelphia, PA"
        if (userDestination.length >= 5 && (userDestination.includes(',') || userDestination.length >= 10)) {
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
        } else {
          console.log('🔍 Skipping geocoding for incomplete destination address:', userDestination);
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

  const handleDestinationAddressSelect = async (address, location) => {
    console.log('🎯 Destination address selected:', address);
    setUserDestination(address);
    setSelectedDestination(location);
    
    // Automatically calculate distances and collapse keyboard
    setTimeout(() => {
      handleCalculateDistances();
    }, 500);
  };

  // Route modal functions
  const openRouteModal = () => {
    setTempStart(userStart);
    setTempDestination(userDestination);
    
    // If we already have a start location, go to step 2
    if (selectedStart) {
      setTempStartLocation(selectedStart);
      setCurrentStep(2);
    } else {
      setCurrentStep(1);
    }
    
    // Hide recent addresses when opening modal
    setShowRecentStart(false);
    setShowRecentDest(false);
    
    setShowRouteModal(true);
  };

  const closeRouteModal = () => {
    setShowRouteModal(false);
    setTempStart('');
    setTempDestination('');
    setCurrentStep(1);
    setTempStartLocation(null);
    setTempDestLocation(null);
    setStartSuggestions([]);
    setDestSuggestions([]);
    setShowRecentStart(false);
    setShowRecentDest(false);
  };

  const nextStep = () => {
    if (currentStep === 1 && tempStart.trim()) {
      setCurrentStep(2);
    } else if (currentStep === 2 && tempDestination.trim()) {
      setCurrentStep(3);
    }
  };

  const prevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  // Address search functions
  const searchStartAddress = async (text) => {
    if (!text.trim()) {
      setStartSuggestions([]);
      // Show recent addresses when input is empty
      setShowRecentStart(recentStartAddresses.length > 0);
      return;
    }
    
    // Hide recent addresses when typing
    setShowRecentStart(false);
    
    try {
      const getPlaceSuggestions = httpsCallable(functions, 'getPlaceSuggestions');
      const result = await getPlaceSuggestions({ input: text });
      
      if (result.data.predictions) {
        setStartSuggestions(result.data.predictions);
      }
    } catch (error) {
      console.error('Error fetching start address suggestions:', error);
      setStartSuggestions([]);
    }
  };

  const searchDestinationAddress = async (text) => {
    if (!text.trim()) {
      setDestSuggestions([]);
      // Show recent addresses when input is empty
      setShowRecentDest(recentDestAddresses.length > 0);
      return;
    }
    
    // Hide recent addresses when typing
    setShowRecentDest(false);
    
    try {
      const getPlaceSuggestions = httpsCallable(functions, 'getPlaceSuggestions');
      const result = await getPlaceSuggestions({ input: text });
      
      if (result.data.predictions) {
        setDestSuggestions(result.data.predictions);
      }
    } catch (error) {
      console.error('Error fetching destination address suggestions:', error);
      setDestSuggestions([]);
    }
  };

  const selectStartAddress = async (suggestion) => {
    try {
      const getPlaceDetails = httpsCallable(functions, 'getPlaceDetails');
      const result = await getPlaceDetails({ placeId: suggestion.place_id });
      
      if (result.data) {
        const address = result.data.formatted_address;
        const coords = {
          lat: result.data.geometry?.location?.lat,
          lng: result.data.geometry?.location?.lng
        };
        
        setTempStart(address);
        setTempStartLocation({
          address: address,
          coords: coords
        });
        setStartSuggestions([]);
        setShowRecentStart(false);
        
        // Save to recent addresses
        const addressData = {
          formatted_address: address,
          display_name: address,
          lat: coords.lat,
          lon: coords.lng
        };
        await saveAddressToRecent(addressData);
        
        // Automatically advance to next step after selecting start address
        setTimeout(() => {
          nextStep();
        }, 500); // Small delay for better UX
      }
    } catch (error) {
      console.error('Error getting start place details:', error);
    }
  };

  const selectDestinationAddress = async (suggestion) => {
    try {
      const getPlaceDetails = httpsCallable(functions, 'getPlaceDetails');
      const result = await getPlaceDetails({ placeId: suggestion.place_id });
      
      if (result.data) {
        const address = result.data.formatted_address;
        const coords = {
          lat: result.data.geometry?.location?.lat,
          lng: result.data.geometry?.location?.lng
        };
        
        setTempDestination(address);
        setTempDestLocation({
          address: address,
          coords: coords
        });
        setDestSuggestions([]);
        setShowRecentDest(false);
        
        // Save to recent addresses
        const addressData = {
          formatted_address: address,
          display_name: address,
          lat: coords.lat,
          lon: coords.lng
        };
        await saveAddressToRecent(addressData);
        
        // Automatically advance to next step after selecting destination address
        setTimeout(() => {
          nextStep();
        }, 500); // Small delay for better UX
      }
    } catch (error) {
      console.error('Error getting destination place details:', error);
    }
  };

  const handleRouteModalSubmit = async () => {
    if (!tempStart.trim() || !tempDestination.trim()) {
      Alert.alert('Missing Information', 'Please enter both start and destination addresses.');
      return;
    }

    // Check if we have location data from address selection
    if (!tempStartLocation || !tempDestLocation) {
      Alert.alert('Address Selection Required', 'Please select addresses from the suggestions to get accurate coordinates.');
      return;
    }

    // Update the main route state with the selected addresses and coordinates
    setUserStart(tempStart);
    setUserDestination(tempDestination);
    setSelectedStart(tempStartLocation);
    setSelectedDestination(tempDestLocation);
    
    // Close modal
    closeRouteModal();
    
    // Clear temporary data
    setTempStartLocation(null);
    setTempDestLocation(null);
    
    // Calculate distances will be triggered by useEffect
    console.log('✅ Route set successfully:', {
      start: tempStartLocation,
      destination: tempDestLocation
    });
  };

  // Store temporary locations for modal
  const [tempStartLocation, setTempStartLocation] = useState(null);
  const [tempDestLocation, setTempDestLocation] = useState(null);

  const handleModalStartAddressSelect = (addressData) => {
    setTempStart(addressData.formatted_address);
    setTempStartLocation({
      address: addressData.formatted_address,
      coords: { 
        lat: addressData.geometry?.location?.lat || addressData.lat, 
        lng: addressData.geometry?.location?.lng || addressData.lon 
      }
    });
  };

  const handleModalDestAddressSelect = (addressData) => {
    setTempDestination(addressData.formatted_address);
    setTempDestLocation({
      address: addressData.formatted_address,
      coords: { 
        lat: addressData.geometry?.location?.lat || addressData.lat, 
        lng: addressData.geometry?.location?.lng || addressData.lon 
      }
    });
  };

  // Function to summarize addresses for display
  const summarizeAddress = (fullAddress) => {
    if (!fullAddress) return '';
    
    // Split address into parts
    const parts = fullAddress.split(',').map(part => part.trim());
    
    if (parts.length === 1) {
      return parts[0];
    } else if (parts.length === 2) {
      return `${parts[0]}, ${parts[1]}`;
    } else {
      // Return street + city + state
      return `${parts[0]}, ${parts[parts.length - 2]}, ${parts[parts.length - 1]}`;
    }
  };

  // Add effect to monitor state changes
  useEffect(() => {
    if (userStart && userDestination) {
      console.log('🔄 Route set:', userStart, '→', userDestination);
    }
  }, [userStart, userDestination]);

  // Monitor ordersWithDistance changes
  useEffect(() => {
    if (ordersWithDistance.length > 0) {
      console.log('📦 Orders updated:', ordersWithDistance.length, 'orders with detour times');
    }
  }, [ordersWithDistance]);

  const handleNegotiateOrder = async (order) => {
    // Check Stripe payment status before allowing order acceptance
    try {
      console.log('🔍 Checking Stripe status before order acceptance...');
      console.log('🔍 currentUser:', currentUser);
      console.log('🔍 userProfile:', userProfile);
      console.log('🔍 currentUser?.uid:', currentUser?.uid);
      console.log('🔍 userProfile?.id:', userProfile?.id);
      
      // Check if auth context is fully loaded
      if (!currentUser && !userProfile) {
        console.log('❌ Auth context not fully loaded yet');
        setPendingOrder(order);
        setShowPaymentSetupModal(true);
        return;
      }
      
      // Check if we have a valid user ID - try multiple sources
      const driverId = currentUser?.uid || currentUser?.id || userProfile?.id;
      if (!driverId) {
        console.log('❌ No valid driver ID found');
        console.log('❌ currentUser?.uid:', currentUser?.uid);
        console.log('❌ currentUser?.id:', currentUser?.id);
        console.log('❌ userProfile?.id:', userProfile?.id);
        setPendingOrder(order);
        setShowPaymentSetupModal(true);
        return;
      }
      
      console.log('🔍 Using driver ID:', driverId);
      
      // Do a Stripe-verified check to ensure account is fully verified and ready
      try {
        const getDriverStripeStatus = httpsCallable(functions, 'getDriverStripeStatus');
        const result = await getDriverStripeStatus({ driverId });
        
        console.log('🔍 Stripe account status check result:', result.data);
        
        // Check if account is ready to receive payments
        const isReadyForPayments = result.data.isReadyForPayments;
        
        console.log('🔍 Stripe account payment readiness:', { 
          isReadyForPayments, 
          status: result.data.status,
          chargesEnabled: result.data.chargesEnabled,
          payoutsEnabled: result.data.payoutsEnabled,
          detailsSubmitted: result.data.detailsSubmitted
        });
        
        if (!isReadyForPayments) {
          // Show payment setup required modal
          console.log('❌ Stripe account not ready for payments - showing payment setup modal');
          console.log('❌ Account status:', result.data.message);
          setPendingOrder(order);
          setShowPaymentSetupModal(true);
          return;
        }
        
        console.log('✅ Stripe account ready to receive payments');
        
      } catch (stripeError) {
        console.log('❌ Stripe verification failed:', stripeError.message);
        
        // Show payment setup required modal for any Stripe errors
        setPendingOrder(order);
        setShowPaymentSetupModal(true);
        return;
      }
      
      // Stripe account is now verified, proceed with order acceptance
      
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
      setShowOrderAcceptModal(true);
      
    } catch (error) {
      console.error('❌ Error checking Stripe status:', error);
      
      // If we can't verify Stripe status, show the payment setup modal
      setPendingOrder(order);
      setShowPaymentSetupModal(true);
    }
  };

  const handlePaymentSetupRequired = () => {
    // Navigate to Profile screen for payment setup
    navigation.navigate('Profile');
  };

  const handleNegotiationSubmit = async (negotiationData) => {
    try {
      // Simplified - only accept functionality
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
              },
              pickupDate: negotiationData.pickupDate,
              pickupTime: negotiationData.pickupTime
            });
          }
        } else {
          // Accept as-is - either whole bundle or individual order
          await handleAcceptOrder({
            ...selectedOrder,
            pickupDate: negotiationData.pickupDate,
            pickupTime: negotiationData.pickupTime
          });
        }
      }
      
      setShowOrderAcceptModal(false);
    } catch (error) {
      console.error('Error handling order acceptance:', error);
      Alert.alert('Error', 'Failed to accept order. Please try again.');
    }
  };

  // sendNegotiationMessage function removed - simplified to accept only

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
            pickupDate: order.pickupDate, // Include pickup date
            pickupTime: order.pickupTime, // Include pickup time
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
            await handleConversationCreation(
              bundledOrder.id,
              {
                userId: bundledOrder.userId,
                userName: bundledOrder.userName,
                userEmail: bundledOrder.userEmail,
                pickupAddress: bundledOrder.pickupAddress,
                destinationAddress: bundledOrder.destinationAddress
              },
              driverInfo,
              {
                ...bundledOrder,
                pickupDate: order.pickupDate, // Use the pickup date/time from the main order
                pickupTime: order.pickupTime
              }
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
          pickupDate: order.pickupDate, // Include pickup date
          pickupTime: order.pickupTime, // Include pickup time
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
        const conversationId = await handleConversationCreation(
            orderId,
          {
            userId: order.userId,
            userName: order.userName,
            userEmail: order.userEmail,
            pickupAddress: order.pickupAddress,
            destinationAddress: order.destinationAddress
          },
          driverInfo,
          order // Pass the full order object for pickup date/time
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

  // Local function to handle conversation creation
  const handleConversationCreation = async (orderId, customer, driver, order) => {
    try {
      const conversationId = await createConversationForOrder(
        orderId,
        customer,
        driver
      );

      // Add initial message from the driver who accepted
      const pickupDate = order.pickupDate ? new Date(order.pickupDate) : null;
      const pickupTimeText = order.pickupTime || 'a time we can discuss';
      
      let pickupMessage = '';
      if (pickupDate && pickupTimeText) {
        const dateStr = pickupDate.toLocaleDateString('en-US', { 
          weekday: 'long', 
          month: 'long', 
          day: 'numeric' 
        });
        pickupMessage = `I will pick up on ${dateStr} during ${pickupTimeText}.`;
      } else {
        pickupMessage = `I will pick up at a time we can discuss.`;
      }
      
      const messageData = {
        conversationId: conversationId,
        senderId: driver.driverId,
        senderName: driver.driverName,
        message: `Hi! I've accepted your delivery order and will handle the pickup from ${customer.pickupAddress} to ${customer.destinationAddress}. ${pickupMessage} Please leave your package at the door before the pickup time or be ready to handoff. Let me know if you have any specific instructions for pickup or where I can find the package.`,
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
        valuePerHour: o.detourTime && o.detourTime < 999999 ? `$${Math.round(o.valueRatio)}/hr` : `$${o.price || o.bidPrice} (no route)`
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
    // All orders are individual orders now
    return (
      <BundleCard
        key={order.id}
        bundle={{
          packages: [order],
          totalPrice: order.bundleInfo?.totalPrice || order.price || order.bidPrice || 0,
          extraMin: order.bundleInfo?.extraMin ?? (order.extraTime || order.detourTime || 0),
          valueRatio: order.valueRatio || 0,
          type: 'individual'
        }}
        onPress={handleNegotiateOrder}
        onNavigateToProfile={() => navigation.navigate('Profile')}
        driverRoute={{
          start: selectedStart?.coords ? {
            latitude: selectedStart.coords.lat,
            longitude: selectedStart.coords.lng
          } : null,
          end: selectedDestination?.coords ? {
            latitude: selectedDestination.coords.lat,
            longitude: selectedDestination.coords.lng
          } : null
        }}
      />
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
      
      {/* Route Planning Section */}
      <View style={styles.routeSection}>
        <View style={styles.routeCard}>
          <TouchableOpacity 
            style={styles.routeHeader}
            onPress={openRouteModal}
            activeOpacity={0.7}
          >
            <View style={styles.routeHeaderLeft}>
              <Ionicons name="map-outline" size={22} color="#434fa8" />
              <Text style={styles.routeTitle}>Your Upcoming Route</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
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

          {/* Route Summary - Show selected route in small text */}
          {selectedStart && selectedDestination && (
            <View style={styles.routeSummaryContainer}>
              <View style={styles.routeSummaryContent}>
                <View style={styles.routeSummaryPoint}>
                  <Text style={styles.routeSummaryText} numberOfLines={2}>
                    {summarizeAddress(selectedStart.address)}
                  </Text>
                </View>
                
                <View style={styles.routeSummaryArrow}>
                  <Ionicons name="arrow-down" size={16} color="#9ca3af" />
              </View>

                <View style={styles.routeSummaryPoint}>
                  <Text style={styles.routeSummaryText} numberOfLines={2}>
                    {summarizeAddress(selectedDestination.address)}
                  </Text>
                </View>
              </View>
              
              <View style={styles.routeActionButtons}>
                <TouchableOpacity 
                  style={styles.editRouteButton}
                  onPress={openRouteModal}
                >
                  <Text style={styles.editRouteText}>Edit</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={styles.clearRouteButton}
                  onPress={() => {
                    setUserStart('');
                    setUserDestination('');
                    setSelectedStart(null);
                    setSelectedDestination(null);
                    setOrdersWithDistance([]);
                  }}
                >
                  <Text style={styles.clearRouteText}>Clear</Text>
                </TouchableOpacity>
              </View>
                </View>
              )}

          {/* Route Hint - Show when no route is set */}
              {!selectedStart || !selectedDestination ? (
                <View style={styles.routeHint}>
              <Ionicons name="sparkles-outline" size={18} color="#f59e0b" />
                  <Text style={styles.routeHintText}>
                Set your upcoming route to discover amazing delivery opportunities! 🌟
                  </Text>
                </View>
              ) : null}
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

      {/* Route Planning Modal */}
      <Modal
        visible={showRouteModal}
        animationType="fade"
        transparent={true}
        onRequestClose={closeRouteModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={closeRouteModal} style={styles.modalCloseButton}>
                <Ionicons name="close" size={24} color="#6b7280" />
              </TouchableOpacity>
              <View style={styles.modalTitleContainer}>
                <Ionicons name="map" size={20} color="#434fa8" />
                <Text style={styles.modalTitle}>Plan Your Route</Text>
              </View>
              <View style={styles.modalSpacer} />
            </View>

            <View style={styles.modalContent}>
              {/* Step 1: Start Location */}
              {currentStep === 1 && (
                <View style={styles.modalSection}>
                  <View style={styles.modalSectionHeader}>
                    <Ionicons name="location" size={18} color="#434fa8" />
                    <Text style={styles.modalSectionTitle}>Where are you starting from?</Text>
                  </View>
                  <View style={styles.modalInputContainer}>
                    <TextInput
                      style={styles.modalInput}
                      placeholder="Enter start address..."
                      value={tempStart}
                      onChangeText={(text) => {
                        setTempStart(text);
                        searchStartAddress(text);
                      }}
                      onFocus={() => {
                        if (!tempStart.trim() && recentStartAddresses.length > 0) {
                          setShowRecentStart(true);
                        }
                      }}
                      placeholderTextColor="#9ca3af"
                    />
                    {tempStart && (
                      <TouchableOpacity 
                        style={styles.clearButton}
                        onPress={() => {
                          setTempStart('');
                          setTempStartLocation(null);
                          setStartSuggestions([]);
                          // Show recent addresses when clearing input
                          if (recentStartAddresses.length > 0) {
                            setShowRecentStart(true);
                          }
                        }}
                      >
                        <Ionicons name="close-circle" size={20} color="#9ca3af" />
                      </TouchableOpacity>
                    )}
                  </View>
                  
                  {/* Recent Start Addresses */}
                  {showRecentStart && recentStartAddresses.length > 0 && (
                    <View style={styles.recentAddressesContainer}>
                      <View style={styles.recentHeader}>
                        <Text style={styles.recentHeaderText}>Recent Searches</Text>
                        <TouchableOpacity onPress={() => setShowRecentStart(false)}>
                          <Ionicons name="close" size={16} color="#666" />
                        </TouchableOpacity>
                      </View>
                      <ScrollView 
                        style={styles.recentAddressesScrollView}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                        nestedScrollEnabled={true}
                      >
                        {recentStartAddresses.map((recentAddress, index) => (
                          <TouchableOpacity
                            key={`${recentAddress.formatted_address}-${index}`}
                            style={styles.recentAddressItem}
                            onPress={() => handleSelectRecentStartAddress(recentAddress)}
                          >
                            <View style={styles.recentAddressContent}>
                              <Ionicons name="time-outline" size={16} color="#666" />
                              <Text style={styles.recentAddressText} numberOfLines={2}>
                                {recentAddress.formatted_address}
                              </Text>
                            </View>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </View>
                  )}
                  
                  {/* Start Address Suggestions */}
                  {startSuggestions.length > 0 && (
                    <View style={styles.suggestionsContainer}>
                      {startSuggestions.slice(0, 4).map((suggestion, index) => (
                        <TouchableOpacity
                          key={suggestion.place_id}
                          style={styles.suggestionItem}
                          onPress={() => selectStartAddress(suggestion)}
                        >
                          <Ionicons name="location-outline" size={16} color="#6b7280" />
                          <Text style={styles.suggestionText} numberOfLines={2}>
                            {suggestion.description}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                  
                  {tempStartLocation && (
                    <View style={styles.addressSelectedIndicator}>
                      <Text style={styles.addressSelectedText}>✓ Start set</Text>
                    </View>
                  )}
                </View>
              )}

              {/* Step 2: Destination */}
              {currentStep === 2 && (
                <View style={styles.modalSection}>
                  <View style={styles.modalSectionHeader}>
                    <Ionicons name="flag" size={18} color="#434fa8" />
                    <Text style={styles.modalSectionTitle}>Where are you heading?</Text>
                  </View>
                  <View style={styles.modalInputContainer}>
                    <TextInput
                      style={styles.modalInput}
                      placeholder="Enter destination address..."
                      value={tempDestination}
                      onChangeText={(text) => {
                        setTempDestination(text);
                        searchDestinationAddress(text);
                      }}
                      onFocus={() => {
                        if (!tempDestination.trim() && recentDestAddresses.length > 0) {
                          setShowRecentDest(true);
                        }
                      }}
                      placeholderTextColor="#9ca3af"
                    />
                    {tempDestination && (
                      <TouchableOpacity 
                        style={styles.clearButton}
                        onPress={() => {
                          setTempDestination('');
                          setTempDestLocation(null);
                          setDestSuggestions([]);
                          // Show recent addresses when clearing input
                          if (recentDestAddresses.length > 0) {
                            setShowRecentDest(true);
                          }
                        }}
                      >
                        <Ionicons name="close-circle" size={20} color="#9ca3af" />
                      </TouchableOpacity>
                    )}
                  </View>
                  
                  {/* Recent Destination Addresses */}
                  {showRecentDest && recentDestAddresses.length > 0 && (
                    <View style={styles.recentAddressesContainer}>
                      <View style={styles.recentHeader}>
                        <Text style={styles.recentHeaderText}>Recent Searches</Text>
                        <TouchableOpacity onPress={() => setShowRecentDest(false)}>
                          <Ionicons name="close" size={16} color="#666" />
                        </TouchableOpacity>
                      </View>
                      <ScrollView 
                        style={styles.recentAddressesScrollView}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                        nestedScrollEnabled={true}
                      >
                        {recentDestAddresses.map((recentAddress, index) => (
                          <TouchableOpacity
                            key={`${recentAddress.formatted_address}-${index}`}
                            style={styles.recentAddressItem}
                            onPress={() => handleSelectRecentDestAddress(recentAddress)}
                          >
                            <View style={styles.recentAddressContent}>
                              <Ionicons name="time-outline" size={16} color="#666" />
                              <Text style={styles.recentAddressText} numberOfLines={2}>
                                {recentAddress.formatted_address}
                              </Text>
                            </View>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </View>
                  )}
                  
                  {/* Destination Address Suggestions */}
                  {destSuggestions.length > 0 && (
                    <View style={styles.suggestionsContainer}>
                      {destSuggestions.slice(0, 4).map((suggestion, index) => (
                        <TouchableOpacity
                          key={suggestion.place_id}
                          style={styles.suggestionItem}
                          onPress={() => selectDestinationAddress(suggestion)}
                        >
                          <Ionicons name="flag-outline" size={16} color="#6b7280" />
                          <Text style={styles.suggestionText} numberOfLines={2}>
                            {suggestion.description}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                  
                  {tempDestLocation && (
                    <View style={styles.addressSelectedIndicator}>
                      <Text style={styles.addressSelectedText}>✓ Destination set</Text>
                    </View>
                  )}
                </View>
              )}

              {/* Step 3: Confirmation */}
              {currentStep === 3 && (
                <View style={styles.modalSection}>
                  <View style={styles.modalSectionHeader}>
                    <Ionicons name="checkmark-circle" size={18} color="#10b981" />
                    <Text style={styles.modalSectionTitle}>Confirm Your Route</Text>
                  </View>
                  
                  <View style={styles.confirmationContainer}>
                    <View style={styles.confirmationRow}>
                      <Ionicons name="location" size={16} color="#434fa8" />
                      <Text style={styles.confirmationText} numberOfLines={2}>
                        {tempStart}
                      </Text>
                    </View>
                    
                    <View style={styles.confirmationArrow}>
                      <Ionicons name="arrow-down" size={16} color="#9ca3af" />
                    </View>
                    
                    <View style={styles.confirmationRow}>
                      <Ionicons name="flag" size={16} color="#ef4444" />
                      <Text style={styles.confirmationText} numberOfLines={2}>
                        {tempDestination}
                      </Text>
                    </View>
                  </View>
                </View>
              )}
            </View>

            <View style={styles.modalFooter}>
              {currentStep > 1 && (
                <TouchableOpacity 
                  style={styles.modalBackButton}
                  onPress={prevStep}
                >
                  <Ionicons name="arrow-back" size={18} color="#6b7280" />
                  <Text style={styles.modalBackText}>Back</Text>
                </TouchableOpacity>
              )}
              
              {currentStep < 3 ? (
                <TouchableOpacity 
                  style={[
                    styles.modalNextButton,
                    ((currentStep === 1 && !tempStart.trim()) || 
                     (currentStep === 2 && !tempDestination.trim())) && styles.modalButtonDisabled
                  ]}
                  onPress={nextStep}
                  disabled={((currentStep === 1 && !tempStart.trim()) || 
                            (currentStep === 2 && !tempDestination.trim()))}
                >
                  <Text style={styles.modalNextText}>Next</Text>
                  <Ionicons name="arrow-forward" size={18} color="#ffffff" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity 
                  style={styles.modalSubmitButton}
                  onPress={handleRouteModalSubmit}
                >
                  <Ionicons name="checkmark" size={18} color="#ffffff" />
                  <Text style={styles.modalSubmitText}>Set Route</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </Modal>

      {/* Order Acceptance Modal */}
      <NegotiationModal
        visible={showOrderAcceptModal}
        order={selectedOrder}
        currentUser={currentUser}
        userProfile={userProfile}
        onSubmit={handleNegotiationSubmit}
        onClose={() => setShowOrderAcceptModal(false)}
      />

      {/* Payment Setup Required Modal */}
      <PaymentSetupRequiredModal
        visible={showPaymentSetupModal}
        onClose={() => setShowPaymentSetupModal(false)}
        onSetupPayment={handlePaymentSetupRequired}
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
  routeSummaryContainer: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  routeSummaryContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  routeSummaryPoint: {
    flex: 1,
    alignItems: 'center',
  },
  routeSummaryText: {
    fontSize: 12,
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: 16,
    maxWidth: 120,
  },
  routeSummaryArrow: {
    marginHorizontal: 8,
  },
  editRouteButton: {
    backgroundColor: '#f0f4ff',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#dbeafe',
    flex: 1,
    marginRight: 8,
    alignItems: 'center',
  },
  editRouteText: {
    fontSize: 12,
    color: '#434fa8',
    fontWeight: '500',
  },
  clearRouteButton: {
    backgroundColor: '#fef2f2',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#fecaca',
    flex: 1,
    marginLeft: 8,
    alignItems: 'center',
  },
  clearRouteText: {
    fontSize: 12,
    color: '#dc2626',
    fontWeight: '500',
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    width: '90%',
    maxWidth: 400,
    maxHeight: '80%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  modalCloseButton: {
    padding: 8,
  },
  modalTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1f2937',
    marginLeft: 8,
    textAlign: 'center',
  },
  modalSpacer: {
    width: 40,
  },
  modalContent: {
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  modalScrollView: {
    flex: 1,
  },
  modalScrollContent: {
    paddingBottom: 20,
  },
  modalSection: {
    alignItems: 'flex-start', // Left-aligned instead of center
  },
  modalSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    justifyContent: 'flex-start', // Left-aligned instead of center
  },
  modalSectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1f2937',
    marginLeft: 8,
    textAlign: 'left', // Left-aligned instead of center
  },
  modalInputContainer: {
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    paddingHorizontal: 16,
    paddingVertical: 14,
    width: '100%',
    marginBottom: 8,
    flexDirection: 'row', // Added for clear button alignment
    alignItems: 'center', // Added for clear button alignment
  },
  modalInput: {
    fontSize: 16,
    color: '#1f2937',
    width: '100%',
    textAlign: 'center',
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 20,
    // Removed borderTopWidth and borderTopColor to eliminate separator line
  },
  modalBackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0f4ff',
    borderRadius: 8,
    paddingVertical: 10, // Consistent with other buttons
    paddingHorizontal: 16, // Consistent with other buttons
    borderWidth: 1,
    borderColor: '#dbeafe',
    minWidth: 80, // Consistent minimum width
  },
  modalBackText: {
    fontSize: 14, // Consistent font size
    color: '#434fa8',
    fontWeight: '500',
    marginLeft: 6,
  },
  modalNextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#434fa8',
    borderRadius: 8,
    paddingVertical: 10, // Consistent with other buttons
    paddingHorizontal: 16, // Consistent with other buttons
    borderWidth: 1,
    borderColor: '#434fa8',
    minWidth: 80, // Consistent minimum width
  },
  modalNextText: {
    fontSize: 14, // Consistent font size
    color: '#ffffff',
    fontWeight: '600',
    marginRight: 6,
  },
  modalButtonDisabled: {
    backgroundColor: '#e0e7ff',
    borderColor: '#e0e7ff',
  },
  modalSubmitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10, // Same as other buttons
    borderRadius: 8, // Same as other buttons
    backgroundColor: '#434fa8',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
    minWidth: 140, // Wider than before (was 100)
  },
  modalSubmitButtonDisabled: {
    backgroundColor: '#e0e7ff',
    borderColor: '#e0e7ff',
  },
  modalSubmitText: {
    fontSize: 14, // Same as Back button (was 16)
    color: '#ffffff',
    fontWeight: '600',
    marginLeft: 8,
  },
  addressSelectedIndicator: {
    alignItems: 'center',
    marginTop: 8,
  },
  addressSelectedText: {
    fontSize: 13,
    color: '#10b981',
    fontWeight: '500',
  },
  confirmationContainer: {
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    padding: 20, // Increased padding
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    width: '100%', // Full width
  },
  confirmationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12, // Increased spacing between rows
  },
  confirmationText: {
    fontSize: 15, // Slightly larger text
    color: '#1f2937',
    marginLeft: 12, // More space between icon and text
    flex: 1,
    lineHeight: 20, // Better line spacing
  },
  confirmationArrow: {
    marginHorizontal: 12, // More space around arrow
    marginVertical: 8, // Vertical spacing for arrow
  },
  suggestionsContainer: {
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    marginTop: 8,
    maxHeight: 200, // Increased height for better visibility
    overflow: 'hidden',
    width: '100%', // Full width to match input
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16, // Increased padding for better touch targets
    paddingHorizontal: 20, // Increased horizontal padding
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  suggestionText: {
    fontSize: 15, // Slightly larger text
    color: '#1f2937',
    marginLeft: 16, // More space between icon and text
    flex: 1,
    lineHeight: 20, // Better line spacing
  },
  clearButton: {
    position: 'absolute',
    right: 10,
    padding: 5,
  },
  routeActionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  // Recent addresses styles
  recentAddressesContainer: {
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e1e5e9',
    marginTop: 4,
    maxHeight: 200,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
    overflow: 'hidden',
    width: '100%',
    marginBottom: 8,
  },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    backgroundColor: '#f8f9fa',
  },
  recentHeaderText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
  },
  recentAddressesScrollView: {
    maxHeight: 150,
  },
  recentAddressItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  recentAddressContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  recentAddressText: {
    flex: 1,
    fontSize: 14,
    color: '#333',
    marginLeft: 8,
  },
}); 