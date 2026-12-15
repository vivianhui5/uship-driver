import React, { createContext, useState, useContext, useEffect } from 'react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged 
} from 'firebase/auth';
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
        const profile = await getDriverProfile(user.uid);
        
        if (profile) {
          setUserProfile(profile);
          setProfileChecked(true);
          return profile;
        } else {
          console.warn('Profile not found for user:', user.uid);
          setUserProfile(null);
          setProfileChecked(true);
          return null;
        }
      } catch (error) {
        console.error('Error checking user profile:', error);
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
    
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      
      setCurrentUser(user);
      
      if (user) {
        // User is authenticated, check profile with retry mechanism
        let profileFound = false;
        let attempts = 0;
        const maxAttempts = 5;
        
        while (!profileFound && attempts < maxAttempts) {
          attempts++;
          
          const profile = await checkUserProfile(user);
          if (profile && profile.id) {
            profileFound = true;
            break;
          } else {
            if (attempts < maxAttempts) {
              // Progressive delay - longer waits for later attempts
              const delay = Math.min(1000 * attempts, 3000); // 1s, 2s, 3s, 3s, 3s
              await new Promise(resolve => setTimeout(resolve, delay));
            }
          }
        }
        
        if (!profileFound) {
          console.warn('Profile not found after all attempts');
        }
      } else {
        // No user, clear profile and mark as checked immediately
        setUserProfile(null);
        setProfileChecked(true);
      }
      
      // Mark that we've completed the initial auth check
      setAuthChecked(true);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  // Refresh profile function for when profile is created/updated
  const refreshProfile = async () => {
    if (currentUser) {
      setProfileChecked(false); // Reset profile check state
      await checkUserProfile(currentUser);
    }
  };

  // Force profile refresh with retry mechanism
  const forceRefreshProfile = async (retries = 3) => {
    if (currentUser) {
      for (let i = 0; i < retries; i++) {
        try {
          await refreshProfile();
          // If successful, break out of retry loop
          break;
        } catch (error) {
          console.error(`Profile refresh attempt ${i + 1} failed:`, error);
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