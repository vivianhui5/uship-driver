import { db, auth } from '../config/firebase';
import { 
  collection, 
  doc, 
  getDocs, 
  addDoc, 
  updateDoc, 
  query, 
  where,
  orderBy,
  getDoc
} from 'firebase/firestore';

// Debug Firebase configuration
console.log('🔥 Firebase config check:', {
  hasDb: !!db,
  hasAuth: !!auth,
  dbType: typeof db,
  authType: typeof auth
});

/**
 * Test basic access to reviews collection
 * @returns {Promise<boolean>} Whether access is working
 */
export const testReviewsAccess = async () => {
  try {
    console.log('🧪 Testing basic reviews collection access...');
    
    if (!auth.currentUser) {
      console.log('❌ No authenticated user for test');
      return false;
    }
    
    const reviewsRef = collection(db, 'reviews');
    console.log('✅ Collection reference created');
    
    // Try to get first 1 document to test permissions
    const simpleQuery = query(reviewsRef);
    console.log('✅ Simple query created');
    
    const snapshot = await getDocs(simpleQuery);
    console.log('✅ Query executed successfully, total docs:', snapshot.size);
    
    return true;
  } catch (error) {
    console.error('❌ Reviews access test failed:', error);
    return false;
  }
};

/**
 * Submit a customer review for a driver
 * @param {Object} reviewData - Review data
 * @returns {Promise<string>} Review ID
 */
export const submitDriverReview = async (reviewData) => {
  try {
    const { orderId, driverId, customerId, stars, note, messageId } = reviewData;
    
    // Validate required fields
    if (!orderId || !driverId || !customerId || !stars) {
      throw new Error('Missing required review fields');
    }
    
    if (stars < 1 || stars > 5) {
      throw new Error('Rating must be between 1 and 5 stars');
    }

    // Check if review already exists for this order
    const reviewsRef = collection(db, 'reviews');
    const existingReviewQuery = query(
      reviewsRef,
      where('orderId', '==', orderId),
      where('customerId', '==', customerId)
    );
    
    const existingReviews = await getDocs(existingReviewQuery);
    if (!existingReviews.empty) {
      throw new Error('Review already submitted for this order');
    }

    // Create review document
    const review = {
      orderId,
      driverId,
      customerId,
      stars,
      note: note || '',
      createdAt: new Date(),
      messageId: messageId || null // Link to the review request message
    };

    const docRef = await addDoc(reviewsRef, review);
    
    // Update the driver's review stats
    await updateDriverReviewStats(driverId);
    
    // Mark the review request message as completed if messageId is provided
    if (messageId) {
      await markReviewRequestCompleted(messageId);
    }

    return docRef.id;
  } catch (error) {
    console.error('Error submitting review:', error);
    throw error;
  }
};

/**
 * Get driver rating from driver document (simplified)
 * @param {string} driverId - Driver ID
 * @returns {Promise<Object>} Driver rating info
 */
export const getDriverRating = async (driverId) => {
  try {
    console.log('⭐ getDriverRating called with driverId:', driverId);
    
    // Check if user is authenticated
    if (!auth.currentUser) {
      console.error('❌ Authentication check failed - no current user');
      throw new Error('User must be authenticated to access driver rating');
    }

    console.log('✅ User authenticated:', {
      uid: auth.currentUser.uid,
      email: auth.currentUser.email
    });

    // Validate input
    if (!driverId) {
      console.error('❌ Validation failed - no driver ID provided');
      throw new Error('Driver ID is required');
    }

    console.log('🔍 Fetching driver document for rating');
    const driverRef = doc(db, 'drivers', driverId);
    const driverDoc = await getDoc(driverRef);
    
    if (!driverDoc.exists()) {
      console.log('⚠️ Driver document does not exist');
      return {
        averageRating: 0,
        totalReviews: 0,
        exists: false
      };
    }

    const data = driverDoc.data();
    console.log('📄 Driver document rating data:', {
      averageRating: data.averageRating || 0,
      totalReviews: data.totalReviews || 0
    });

    return {
      averageRating: data.averageRating || 0,
      totalReviews: data.totalReviews || 0,
      exists: true
    };
  } catch (error) {
    console.error('❌ Error getting driver rating:', {
      message: error.message,
      code: error.code,
      driverId,
      authUser: auth.currentUser ? {
        uid: auth.currentUser.uid,
        email: auth.currentUser.email
      } : 'Not authenticated'
    });
    
    // Return default values on error
    return {
      averageRating: 0,
      totalReviews: 0,
      exists: false,
      error: error.message
    };
  }
};

/**
 * Calculate and update driver's review statistics
 * @param {string} driverId - Driver ID
 * @returns {Promise<void>}
 */
export const updateDriverReviewStats = async (driverId) => {
  try {
    console.log('📈 updateDriverReviewStats called with driverId:', driverId);
    
    // Check authentication
    if (!auth.currentUser) {
      console.error('❌ User not authenticated for updating stats');
      throw new Error('User must be authenticated to update review stats');
    }

    console.log('✅ User authenticated for stats update:', {
      uid: auth.currentUser.uid,
      email: auth.currentUser.email
    });

    // Fetch reviews directly without calling getDriverReviews to avoid recursion
    console.log('🔍 Fetching reviews directly for stats calculation');
    const reviewsRef = collection(db, 'reviews');
    
    // Try the ordered query first, fallback to simple query if it fails
    let querySnapshot;
    try {
      const q = query(
        reviewsRef,
        where('driverId', '==', driverId),
        orderBy('createdAt', 'desc')
      );

      console.log('📤 Executing ordered query for reviews in updateDriverReviewStats');
      querySnapshot = await getDocs(q);
    } catch (indexError) {
      console.warn('⚠️ Stats ordered query failed, trying simple query:', indexError.message);
      
      // Fallback to simple query without orderBy
      const simpleQ = query(
        reviewsRef,
        where('driverId', '==', driverId)
      );

      console.log('📤 Executing fallback query for reviews in updateDriverReviewStats');
      querySnapshot = await getDocs(simpleQ);
    }
    console.log('📥 Retrieved reviews for stats:', querySnapshot.size, 'documents');
    
    const reviews = [];
    
    querySnapshot.forEach((doc) => {
      const reviewData = doc.data();
      console.log('📄 Processing review for stats:', {
        id: doc.id,
        stars: reviewData.stars
      });
      
      reviews.push({
        id: doc.id,
        ...reviewData,
      });
    });
    
    if (reviews.length === 0) {
      console.log('📊 No reviews found - setting default stats');
      // No reviews yet, set default values
      const driverRef = doc(db, 'drivers', driverId);
      
      console.log('📤 Updating driver document with default stats');
      await updateDoc(driverRef, {
        reviewStats: {
          averageRating: 0,
          totalReviews: 0,
          starCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
        },
        updatedAt: new Date()
      });
      console.log('✅ Default stats updated successfully');
      return;
    }

    // Calculate statistics
    console.log('🧮 Calculating review statistics from', reviews.length, 'reviews');
    const totalReviews = reviews.length;
    const totalStars = reviews.reduce((sum, review) => sum + review.stars, 0);
    const averageRating = totalStars / totalReviews;
    
    // Count stars
    const starCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    reviews.forEach(review => {
      starCounts[review.stars]++;
    });

    const calculatedStats = {
      averageRating: Math.round(averageRating * 10) / 10, // Round to 1 decimal place
      totalReviews,
      starCounts
    };

    console.log('📊 Calculated stats:', calculatedStats);

    // Update driver document
    const driverRef = doc(db, 'drivers', driverId);
    console.log('📤 Updating driver document with calculated stats');
    
    await updateDoc(driverRef, {
      reviewStats: calculatedStats,
      updatedAt: new Date()
    });
    
    console.log('✅ Driver review stats updated successfully');

  } catch (error) {
    console.error('❌ Error updating driver review stats:', {
      message: error.message,
      code: error.code,
      stack: error.stack,
      driverId,
      authUser: auth.currentUser ? {
        uid: auth.currentUser.uid,
        email: auth.currentUser.email
      } : 'Not authenticated'
    });
    throw error;
  }
};

/**
 * Mark a review request message as completed
 * @param {string} messageId - Message ID
 * @returns {Promise<void>}
 */
export const markReviewRequestCompleted = async (messageId) => {
  try {
    const messageRef = doc(db, 'messages', messageId);
    await updateDoc(messageRef, {
      'reviewData.status': 'completed',
      updatedAt: new Date()
    });
  } catch (error) {
    console.error('Error marking review request as completed:', error);
    throw error;
  }
};

/**
 * Get driver's review statistics
 * @param {string} driverId - Driver ID
 * @returns {Promise<Object|null>} Review stats or null if not found
 */
export const getDriverReviewStats = async (driverId) => {
  try {
    console.log('📊 getDriverReviewStats called with driverId:', driverId);
    
    // Check if user is authenticated
    if (!auth.currentUser) {
      console.warn('⚠️ User not authenticated for review stats - returning defaults');
      return {
        averageRating: 0,
        totalReviews: 0,
        starCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
      };
    }

    console.log('✅ User authenticated for stats:', {
      uid: auth.currentUser.uid,
      email: auth.currentUser.email
    });

    // Validate input
    if (!driverId) {
      console.error('❌ Validation failed - no driver ID provided for stats');
      throw new Error('Driver ID is required');
    }

    console.log('🔍 Fetching driver document from drivers collection');
    const driverRef = doc(db, 'drivers', driverId);
    
    console.log('📤 Executing getDoc for driver:', driverId);
    const driverDoc = await getDoc(driverRef);
    
    console.log('📥 Driver document fetch result:', {
      exists: driverDoc.exists(),
      id: driverDoc.id
    });
    
    if (driverDoc.exists()) {
      const data = driverDoc.data();
      console.log('📄 Driver document data keys:', Object.keys(data));
      console.log('📊 Review stats in document:', data.reviewStats);
      
      const stats = data.reviewStats || {
        averageRating: 0,
        totalReviews: 0,
        starCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
      };
      
      console.log('✅ Returning review stats:', stats);
      return stats;
    }
    
    console.log('⚠️ Driver document does not exist - returning default stats');
    return {
      averageRating: 0,
      totalReviews: 0,
      starCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
    };
  } catch (error) {
    console.error('❌ Error getting driver review stats:', {
      message: error.message,
      code: error.code,
      stack: error.stack,
      driverId,
      authUser: auth.currentUser ? {
        uid: auth.currentUser.uid,
        email: auth.currentUser.email
      } : 'Not authenticated'
    });
    return {
      averageRating: 0,
      totalReviews: 0,
      starCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
    };
  }
};
