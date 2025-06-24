import React, { useState, useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { View, Text, Platform, Dimensions, SafeAreaView, StatusBar } from 'react-native';

// Import screens
import DeliveryScreen from './screens/DeliveryScreen';
import MyTasksScreen from './screens/MyTasksScreen';
import MessagingScreen from './screens/MessagingScreen';
import ProfileScreen from './screens/ProfileScreen';
import LoginScreen from './screens/LoginScreen';

// Import messaging service to get unread count
import { getUserConversations } from './services/messagingService';

const Tab = createBottomTabNavigator();

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [totalUnreadCount, setTotalUnreadCount] = useState(0);

  useEffect(() => {
    checkLoginStatus();
  }, []);

  useEffect(() => {
    if (currentUser && isLoggedIn) {
      loadUnreadCount();
      // Set up interval to periodically check for new messages
      const interval = setInterval(loadUnreadCount, 30000); // Check every 30 seconds
      return () => clearInterval(interval);
    }
  }, [currentUser, isLoggedIn]);

  const loadUnreadCount = async () => {
    if (!currentUser) return;
    
    try {
      const conversations = await getUserConversations(currentUser.id);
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

  const checkLoginStatus = async () => {
    try {
      const userData = await AsyncStorage.getItem('currentUser');
      if (userData) {
        setCurrentUser(JSON.parse(userData));
        setIsLoggedIn(true);
      }
    } catch (error) {
      console.error('Error checking login status:', error);
    }
    setLoading(false);
  };

  const handleLogin = async (user) => {
    try {
      await AsyncStorage.setItem('currentUser', JSON.stringify(user));
      setCurrentUser(user);
      setIsLoggedIn(true);
    } catch (error) {
      console.error('Error saving login:', error);
    }
  };

  const handleLogout = async () => {
    try {
      await AsyncStorage.removeItem('currentUser');
      setCurrentUser(null);
      setIsLoggedIn(false);
    } catch (error) {
      console.error('Error logging out:', error);
    }
  };

  const updateUser = async (updatedUser) => {
    try {
      await AsyncStorage.setItem('currentUser', JSON.stringify(updatedUser));
      setCurrentUser(updatedUser);
    } catch (error) {
      console.error('Error updating user:', error);
    }
  };

  if (loading) {
    return null;
  }

  if (!isLoggedIn) {
    return (
      <>
        <StatusBar barStyle="dark-content" backgroundColor="#fff" />
        <NavigationContainer>
          <LoginScreen onLogin={handleLogin} />
        </NavigationContainer>
      </>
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
      backgroundColor: '#007AFF',
    },
    headerTitle: {
      fontSize: 17,
      fontWeight: '600',
      color: '#333',
    },
  };

  return (
    <>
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
                    <Ionicons name={iconName} size={22} color={focused ? '#fff' : '#007AFF'} />
                  </View>
                );
              } else if (route.name === 'My Deliveries') {
                iconName = focused ? 'cube' : 'cube-outline';
                return (
                  <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
                    <Ionicons name={iconName} size={22} color={focused ? '#fff' : '#007AFF'} />
                  </View>
                );
              } else if (route.name === 'Messages') {
                return (
                  <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
                    <MessagesTabIcon focused={focused} color={focused ? '#fff' : '#007AFF'} size={22} />
                  </View>
                );
              } else if (route.name === 'Profile') {
                iconName = focused ? 'person' : 'person-outline';
                return (
                  <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
                    <Ionicons name={iconName} size={22} color={focused ? '#fff' : '#007AFF'} />
                  </View>
                );
              }
            },
            tabBarActiveTintColor: '#007AFF',
            tabBarInactiveTintColor: '#007AFF',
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
            children={({ navigation }) => <ProfileScreen currentUser={currentUser} onLogout={handleLogout} updateUser={updateUser} navigation={navigation} />}
            options={{
              headerShown: false
            }}
          />
        </Tab.Navigator>
      </NavigationContainer>
    </>
  );
}
