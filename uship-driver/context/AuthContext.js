import React, { createContext, useState, useContext, useEffect } from 'react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged 
} from 'firebase/auth';
import { AppState } from 'react-native';
import { auth } from '../config/firebase';
import { getDriverProfile } from '../services/authService';

const AuthContext = createContext({});

export const useAuth = () => {
  return useContext(AuthContext);
};

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authChecked, setAuthChecked] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);

  // Sign up function
  const signup = async (email, password) => {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    return userCredential;
  };

  // Login function
  const login = (email, password) => {
    return signInWithEmailAndPassword(auth, email, password);
  };

  // Logout function
  const logout = () => {
    return signOut(auth);
  };

  // Check if user has completed profile
  const checkUserProfile = async (user) => {
    setProfileChecked(false); // Reset profile check state
    if (user) {
      try {
        console.log('🔐 Checking profile for user:', user.uid);
        const profile = await getDriverProfile(user.uid);
        console.log('🔐 Profile result:', profile ? `Found profile ${profile.id}` : 'Profile not found');
        
        if (profile) {
          console.log('🔐 Profile data:', {
            id: profile.id,
            email: profile.email,
            username: profile.username,
            stripeCustomerId: profile.stripeCustomerId
          });
          setUserProfile(profile);
          setProfileChecked(true);
          return profile;
        } else {
          console.warn('🔐 Profile not found for user:', user.uid);
          setUserProfile(null);
          setProfileChecked(true);
          return null;
        }
      } catch (error) {
        console.error('🔐 Error checking user profile:', error);
        // If profile doesn't exist, that's okay - user needs to create one
        setUserProfile(null);
        setProfileChecked(true);
        return null;
      }
    } else {
      setUserProfile(null);
      setProfileChecked(true);
      return null;
    }
  };

  useEffect(() => {
    console.log('🔐 Setting up auth state listener...');
    
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      console.log('🔐 Auth state changed:', user ? `User logged in (${user.uid})` : 'No user');
      console.log('🔐 User object:', user ? {
        uid: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
        isAnonymous: user.isAnonymous
      } : 'null');
      
      setCurrentUser(user);
      
      if (user) {
        console.log('🔐 User authenticated, checking profile...');
        // User is authenticated, check profile with retry mechanism
        let profileFound = false;
        let attempts = 0;
        const maxAttempts = 5;
        
        while (!profileFound && attempts < maxAttempts) {
          attempts++;
          console.log(`🔐 Profile check attempt ${attempts}/${maxAttempts} for user: ${user.uid}`);
          
          const profile = await checkUserProfile(user);
          if (profile && profile.id) {
            console.log('🔐 Profile found on attempt:', attempts);
            profileFound = true;
            break;
          } else {
            console.log('🔐 Profile not found on attempt:', attempts, 'waiting...');
            if (attempts < maxAttempts) {
              // Progressive delay - longer waits for later attempts
              const delay = Math.min(1000 * attempts, 3000); // 1s, 2s, 3s, 3s, 3s
              console.log(`🔐 Waiting ${delay}ms before next attempt...`);
              await new Promise(resolve => setTimeout(resolve, delay));
            }
          }
        }
        
        if (!profileFound) {
          console.warn('🔐 Profile not found after all attempts');
        }
      } else {
        console.log('🔐 No user, clearing profile...');
        // No user, clear profile and mark as checked immediately
        setUserProfile(null);
        setProfileChecked(true);
      }
      
      // Mark that we've completed the initial auth check
      setAuthChecked(true);
      setLoading(false);
      console.log('🔐 Auth check complete, loading:', false);
    });

    return unsubscribe;
  }, []);

  // Monitor app state changes
  useEffect(() => {
    const handleAppStateChange = (nextAppState) => {
      console.log('📱 App state changed:', nextAppState);
      if (nextAppState === 'active') {
        console.log('📱 App became active, current user:', currentUser ? currentUser.uid : 'none');
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, [currentUser]);

  // Refresh profile function for when profile is created/updated
  const refreshProfile = async () => {
    if (currentUser) {
      console.log('🔐 Refreshing profile for user:', currentUser.uid);
      setProfileChecked(false); // Reset profile check state
      await checkUserProfile(currentUser);
      console.log('🔐 Profile refresh complete');
    }
  };

  // Force profile refresh with retry mechanism
  const forceRefreshProfile = async (retries = 3) => {
    if (currentUser) {
      console.log('🔐 Force refreshing profile with retries:', retries);
      for (let i = 0; i < retries; i++) {
        try {
          await refreshProfile();
          // If successful, break out of retry loop
          break;
        } catch (error) {
          console.error(`🔐 Profile refresh attempt ${i + 1} failed:`, error);
          if (i < retries - 1) {
            // Wait before retry
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
      }
    }
  };

  // Only show children after auth has been checked AND loading is complete
  const shouldRender = authChecked && profileChecked && !loading;

  // Debug logging to see what's happening
  useEffect(() => {
    console.log('🔍 Render Debug:', {
      authChecked,
      profileChecked,
      loading,
      shouldRender,
      currentUser: currentUser ? 'exists' : 'null',
      userProfile: userProfile ? 'exists' : 'null'
    });
  }, [authChecked, profileChecked, loading, shouldRender, currentUser, userProfile]);

  // Log profile changes for debugging
  useEffect(() => {
    if (userProfile) {
      console.log('🔐 Profile loaded successfully:', {
        id: userProfile.id,
        email: userProfile.email,
        username: userProfile.username,
        stripeCustomerId: userProfile.stripeCustomerId
      });
    }
  }, [userProfile]);

  const value = {
    currentUser,
    userProfile,
    loading: loading,
    profileChecked,
    login,
    signup,
    logout,
    refreshProfile,
    forceRefreshProfile
  };

  return (
    <AuthContext.Provider value={value}>
      {shouldRender && children}
    </AuthContext.Provider>
  );
}; 