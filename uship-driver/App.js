import React, { useState, useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { View, Text, Platform, Dimensions, SafeAreaView, StatusBar } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Import screens
import DeliveryScreen from './screens/DeliveryScreen';
import MyTasksScreen from './screens/MyTasksScreen';
import MessagingScreen from './screens/MessagingScreen';
import ProfileScreen from './screens/ProfileScreen';
import LoginScreen from './screens/LoginScreen';
import ProfileCreationScreen from './screens/ProfileCreationScreen';

// Import messaging service to get unread count
import { getUserConversations } from './services/messagingService';
import { AuthProvider, useAuth } from './context/AuthContext';

const Tab = createBottomTabNavigator();

function MainApp() {
  const { currentUser, userProfile, logout, loading, profileChecked } = useAuth();
  const [totalUnreadCount, setTotalUnreadCount] = useState(0);

  // Show loading screen while auth state is being determined
  if (loading) {
    return (
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#fff' }}>
        <StatusBar barStyle="dark-content" backgroundColor="#fff" />
        <View style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: '#fff'
        }}>
          <View style={{
            width: 60,
            height: 60,
            borderRadius: 30,
            backgroundColor: '#434fa8',
            justifyContent: 'center',
            alignItems: 'center',
            marginBottom: 20
          }}>
            <Ionicons name="car" size={32} color="#fff" />
          </View>
          <Text style={{
            fontSize: 18,
            fontWeight: '600',
            color: '#1e293b',
            marginBottom: 8
          }}>
          BoxRides Driver
          </Text>
          <Text style={{
            fontSize: 14,
            color: '#64748b'
          }}>
            Loading...
          </Text>
        </View>
      </GestureHandlerRootView>
    );
  }

  useEffect(() => {
    if (currentUser && userProfile) {
      loadUnreadCount();
      // Set up interval to periodically check for new messages
      const interval = setInterval(loadUnreadCount, 30000); // Check every 30 seconds
      return () => clearInterval(interval);
    }
  }, [currentUser, userProfile]);

  const loadUnreadCount = async () => {
    if (!userProfile) return;
    
    try {
      const conversations = await getUserConversations(userProfile.id);
      const unreadCount = conversations.reduce((total, conv) => {
        return total + (conv.unreadCount || 0);
      }, 0);
      setTotalUnreadCount(unreadCount);
    } catch (error) {
      console.error('Error loading unread count:', error);
    }
  };

  const MessagesTabIcon = ({ focused, color, size }) => {
    const iconName = focused ? 'chatbubbles' : 'chatbubbles-outline';
    
    return (
      <View style={{ position: 'relative' }}>
        <Ionicons name={iconName} size={size} color={color} />
        {totalUnreadCount > 0 && (
          <View style={{
            position: 'absolute',
            right: -6,
            top: -3,
            backgroundColor: '#dc3545',
            borderRadius: 10,
            minWidth: 20,
            height: 20,
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 4,
          }}>
            <Text style={{
              color: '#fff',
              fontSize: 12,
              fontWeight: 'bold',
            }}>
              {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
            </Text>
          </View>
        )}
      </View>
    );
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (error) {
      console.error('Error logging out:', error);
    }
  };

  // Show loading while auth state is being determined
  if (!currentUser) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar barStyle="dark-content" backgroundColor="#fff" />
        <NavigationContainer>
          <LoginScreen />
        </NavigationContainer>
      </GestureHandlerRootView>
    );
  }

  // Show profile creation if user is authenticated but profile is not complete
  // Only show this after we've actually checked for the profile to prevent flash
  if (currentUser && profileChecked && !userProfile) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar barStyle="dark-content" backgroundColor="#fff" />
        <NavigationContainer>
          <ProfileCreationScreen />
        </NavigationContainer>
      </GestureHandlerRootView>
    );
  }

  const styles = {
    iconContainer: {
      width: 45,
      height: 45,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 14,
      backgroundColor: 'transparent',
    },
    iconContainerActive: {
              backgroundColor: '#434fa8',
    },
    headerTitle: {
      fontSize: 17,
      fontWeight: '600',
      color: '#333',
    },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />
      <NavigationContainer>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            tabBarIcon: ({ focused, color, size }) => {
              let iconName;

              if (route.name === 'Find Deliveries') {
                iconName = focused ? 'search' : 'search-outline';
                return (
                  <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
                    <Ionicons name={iconName} size={22} color={focused ? '#fff' : '#434fa8'} />
                  </View>
                );
              } else if (route.name === 'My Deliveries') {
                iconName = focused ? 'cube' : 'cube-outline';
                return (
                  <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
                    <Ionicons name={iconName} size={22} color={focused ? '#fff' : '#434fa8'} />
                  </View>
                );
              } else if (route.name === 'Messages') {
                return (
                  <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
                    <MessagesTabIcon focused={focused} color={focused ? '#fff' : '#434fa8'} size={22} />
                  </View>
                );
              } else if (route.name === 'Profile') {
                iconName = focused ? 'person' : 'person-outline';
                return (
                  <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
                    <Ionicons name={iconName} size={22} color={focused ? '#fff' : '#434fa8'} />
                  </View>
                );
              }
            },
            tabBarActiveTintColor: '#434fa8',
            tabBarInactiveTintColor: '#434fa8',
            headerShown: false,
            tabBarStyle: {
              backgroundColor: '#fff',
              height: Platform.OS === 'ios' ? 90 : 75,
              paddingTop: 12,
              paddingBottom: Platform.OS === 'ios' ? 30 : 12,
              borderTopWidth: 1,
              borderTopColor: '#f0f0f0',
            },
            tabBarShowLabel: false,
            tabBarItemStyle: {
              paddingVertical: 8,
            },
          })}
        >
          <Tab.Screen 
            name="Find Deliveries" 
            component={DeliveryScreen}
            options={{
              headerShown: false
            }}
          />
          <Tab.Screen 
            name="My Deliveries" 
            component={MyTasksScreen}
            options={{
              headerShown: false
            }}
          />
          <Tab.Screen 
            name="Messages" 
            children={({ route, navigation }) => <MessagingScreen onUnreadCountChange={setTotalUnreadCount} route={route} navigation={navigation} />}
            options={{
              headerShown: false
            }}
          />
          <Tab.Screen 
            name="Profile" 
            children={({ navigation }) => <ProfileScreen currentUser={userProfile} onLogout={handleLogout} navigation={navigation} />}
            options={{
              headerShown: false
            }}
          />
        </Tab.Navigator>
      </NavigationContainer>
    </GestureHandlerRootView>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainApp />
    </AuthProvider>
  );
}
