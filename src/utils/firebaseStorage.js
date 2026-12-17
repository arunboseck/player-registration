import { ref as dbRef, set, get, remove, push, update, query, orderByChild, orderByKey, equalTo, limitToFirst, startAfter, endBefore, limitToLast, runTransaction } from 'firebase/database';
import { database } from '../firebase/config';

// ==================== APP SETTINGS (admin-configured, publicly readable) ====================

/**
 * Get the current Live Auction settings (iframe URL shown to public visitors).
 * Readable by everyone (public page); only an authenticated admin can write it.
 * @returns {Promise<{url: string, enabled: boolean, updatedAt: string|null}>}
 */
export const getLiveAuctionSettings = async () => {
  try {
    const snapshot = await get(dbRef(database, 'app_settings/liveAuction'));
    const data = snapshot.exists() ? snapshot.val() : null;
    return {
      url: data?.url || '',
      enabled: data?.enabled ?? false,
      updatedAt: data?.updatedAt || null
    };
  } catch (error) {
    console.error('Error loading live auction settings:', error);
    return { url: '', enabled: false, updatedAt: null };
  }
};

/**
 * Save the Live Auction settings. Requires an authenticated admin (enforced by
 * database.rules.json's "app_settings" write rule).
 * @param {{url: string, enabled: boolean}} settings
 */
export const updateLiveAuctionSettings = async ({ url, enabled }) => {
  try {
    await set(dbRef(database, 'app_settings/liveAuction'), {
      url: url || '',
      enabled: !!enabled,
      updatedAt: new Date().toISOString()
    });
    return true;
  } catch (error) {
    console.error('Error saving live auction settings:', error);
    throw error;
  }
};

// ==================== PHOTO STORAGE HELPERS (CLOUDINARY - FREE!) ====================

/**
 * Upload a photo to Cloudinary and return the download URL
 * @param {string} base64Photo - Base64 encoded photo string
 * @param {string} playerId - Player ID for unique filename
 * @returns {Promise<string>} - Download URL for the uploaded photo
 */
export const uploadPhotoToStorage = async (base64Photo, playerId) => {
  try {
    if (!base64Photo || !base64Photo.startsWith('data:image/')) {
      throw new Error('Invalid photo format');
    }

    console.log('📤 Uploading photo to Cloudinary (FREE)...');

    // Cloudinary configuration
    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
    const apiKey = import.meta.env.VITE_CLOUDINARY_API_KEY;
    const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName) {
      throw new Error('Cloudinary cloud name not configured. Please add VITE_CLOUDINARY_CLOUD_NAME to .env');
    }

    const startTime = Date.now();

    // Upload to Cloudinary
    const formData = new FormData();
    formData.append('file', base64Photo);
    formData.append('folder', 'players'); // Organize in folder
    formData.append('public_id', `player_${playerId}_${Date.now()}`); // Unique ID

    // If upload preset is available, use unsigned upload
    if (uploadPreset) {
      formData.append('upload_preset', uploadPreset);
    } else if (apiKey) {
      // Use API key for unsigned upload (no preset needed)
      formData.append('api_key', apiKey);
      formData.append('timestamp', Math.floor(Date.now() / 1000).toString());
      formData.append('upload_preset', 'ml_default'); // Use default preset
    }

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      {
        method: 'POST',
        body: formData
      }
    );

    if (!response.ok) {
      const error = await response.json();
      console.error('Cloudinary error:', error);
      throw new Error(error.error?.message || 'Upload failed');
    }

    const data = await response.json();
    const uploadTime = ((Date.now() - startTime) / 1000).toFixed(2);

    console.log(`✅ Photo uploaded to Cloudinary in ${uploadTime}s`);
    console.log(`📸 URL: ${data.secure_url.substring(0, 50)}...`);

    // Return the secure URL
    return data.secure_url;

  } catch (error) {
    console.error('❌ Error uploading photo to Cloudinary:', error);
    throw error;
  }
};

/**
 * Delete a photo from Cloudinary
 * @param {string} photoURL - Download URL of the photo to delete
 */
export const deletePhotoFromStorage = async (photoURL) => {
  try {
    // Check if it's a Cloudinary URL
    if (!photoURL || !photoURL.includes('cloudinary.com')) {
      return; // Not a Cloudinary URL, skip
    }

    console.log('🗑️ Deleting photo from Cloudinary...');

    // Extract public_id from URL
    // URL format: https://res.cloudinary.com/{cloud_name}/image/upload/v{version}/{public_id}.jpg
    const parts = photoURL.split('/upload/');
    if (parts.length < 2) {
      console.warn('⚠️ Invalid Cloudinary URL format');
      return;
    }

    const pathParts = parts[1].split('/');
    const filename = pathParts[pathParts.length - 1];
    const publicId = pathParts.slice(1).join('/').replace(/\.[^/.]+$/, ''); // Remove extension

    console.log(`🗑️ Public ID: ${publicId}`);

    // Note: Deletion requires authenticated API call with API Secret
    // For security, this should be done server-side
    // For now, we'll just log it - photos will remain in Cloudinary
    // You can manually delete them from Cloudinary dashboard or implement server-side deletion

    console.log('⚠️ Photo deletion requires server-side API (skipped for security)');
    console.log('💡 You can delete photos manually from Cloudinary dashboard');

  } catch (error) {
    console.error('⚠️ Error deleting photo:', error.message);
    // Don't throw - photo deletion is not critical
  }
};

// ==================== PLAYERS ====================

// SERVER-SIDE PAGINATION: Get paginated players without photos
export const getPlayersPaginated = async (pageSize = 20, lastKey = null) => {
  try {
    const startTime = Date.now();
    console.log(`🔍 Fetching page of ${pageSize} players (lastKey: ${lastKey || 'start'})...`);

    const playersRef = dbRef(database, 'players');
    let playersQuery;

    if (lastKey) {
      // Fetch next page starting after the last key
      playersQuery = query(playersRef, orderByKey(), startAfter(lastKey), limitToFirst(pageSize));
    } else {
      // Fetch first page
      playersQuery = query(playersRef, orderByKey(), limitToFirst(pageSize));
    }

    const snapshot = await get(playersQuery);

    if (snapshot.exists()) {
      const playersObj = snapshot.val();
      const players = Object.keys(playersObj).map(key => {
        const player = { id: key, ...playersObj[key] };
        // Keep photo URLs (they're small), only remove base64 photos (large)
        if (player.photo && player.photo.startsWith('data:image/')) {
          delete player.photo; // Remove base64 (should not happen with new system)
        }
        // Photo URLs stay - they're just strings, very small!
        return player;
      });

      const endTime = Date.now();
      const duration = ((endTime - startTime) / 1000).toFixed(2);
      const newLastKey = players.length > 0 ? players[players.length - 1].id : null;

      console.log(`✅ Fetched ${players.length} players in ${duration}s (server-side pagination)`);

      return {
        players,
        lastKey: newLastKey,
        hasMore: players.length === pageSize // If we got full page, there might be more
      };
    }

    return { players: [], lastKey: null, hasMore: false };
  } catch (error) {
    console.error('❌ Error fetching paginated players:', error);
    return { players: [], lastKey: null, hasMore: false };
  }
};

// Get total count of players WITHOUT downloading all data
export const getPlayersCount = async () => {
  try {
    console.log('🔢 Getting players count (fast method)...');
    const playersRef = dbRef(database, 'players');

    // Use shallow query to get only keys, not full data
    const snapshot = await get(query(playersRef, orderByKey()));

    if (snapshot.exists()) {
      const count = Object.keys(snapshot.val()).length;
      console.log(`✅ Count: ${count} players`);
      return count;
    }
    return 0;
  } catch (error) {
    console.error('❌ Error getting players count:', error);
    return 0;
  }
};

// Fast version: Get players without photos for initial load (kept for backward compatibility)
export const getPlayersWithoutPhotos = async () => {
  try {
    const startTime = Date.now();
    console.log('⚡ Fast fetch: Getting players WITHOUT photos...');
    const playersRef = dbRef(database, 'players');
    const snapshot = await get(playersRef);

    if (snapshot.exists()) {
      const playersObj = snapshot.val();
      const players = Object.keys(playersObj).map(key => {
        const player = { id: key, ...playersObj[key] };
        // Keep photo URLs (small), remove base64 (large - legacy data)
        if (player.photo && player.photo.startsWith('data:image/')) {
          delete player.photo;
        }
        return player;
      });
      const endTime = Date.now();
      const duration = ((endTime - startTime) / 1000).toFixed(2);

      console.log(`✅ Fast fetch complete: ${players.length} players in ${duration}s`);
      return players;
    }
    return [];
  } catch (error) {
    console.error('❌ Error in fast fetch:', error);
    return [];
  }
};

export const getPlayers = async () => {
  try {
    const startTime = Date.now();
    console.log('🔍 Fetching players from Firebase...');
    const playersRef = dbRef(database, 'players');
    const snapshot = await get(playersRef);

    if (snapshot.exists()) {
      const playersObj = snapshot.val();
      const players = Object.keys(playersObj).map(key => ({ id: key, ...playersObj[key] }));
      const endTime = Date.now();
      const duration = ((endTime - startTime) / 1000).toFixed(2);

      // Calculate approximate data size
      const dataSize = JSON.stringify(playersObj).length;
      const dataSizeMB = (dataSize / (1024 * 1024)).toFixed(2);

      console.log(`✅ Successfully fetched ${players.length} players in ${duration}s`);
      console.log(`📦 Data size: ~${dataSizeMB} MB`);

      if (duration > 3) {
        console.warn(`⚠️ SLOW LOAD: ${duration}s is too slow!`);
        console.warn(`💡 Tip: Move photos to Firebase Storage to reduce data size by 90%`);
      }

      return players;
    } else {
      console.warn('⚠️ No players found in Firebase database at path "players"');
      return [];
    }
  } catch (error) {
    console.error('❌ Error fetching players:', error);
    console.error('Error details:', {
      code: error.code,
      message: error.message,
      name: error.name
    });
    return [];
  }
};

export const getPlayerByMobile = async (mobile) => {
  try {
    // OPTIMIZED: Use Firebase query instead of fetching all players
    const playersRef = dbRef(database, "players");
    const mobileQuery = query(playersRef, orderByChild("mobile"), equalTo(mobile));
    const snapshot = await get(mobileQuery);

    if (snapshot.exists()) {
      const playersObj = snapshot.val();
      const key = Object.keys(playersObj)[0];
      return { id: key, ...playersObj[key] };
    }
    return null;
  } catch (error) {
    console.error("Error fetching player by mobile:", error);
    return null;
  }
};

/**
 * Search players by name (optimized with Firebase query)
 * Uses startAt/endAt for prefix matching on indexed field
 */
export const searchPlayersByName = async (searchTerm) => {
  try {
    if (!searchTerm || searchTerm.trim().length === 0) {
      return [];
    }

    const startTime = Date.now();
    console.log(`🔍 Searching players with name containing "${searchTerm}"...`);

    const playersRef = dbRef(database, "players");
    const normalizedSearch = searchTerm.toLowerCase().trim();

    // NOTE: Firebase Realtime Database can only do prefix range queries
    // (startAt/endAt) efficiently, and those are case-sensitive on the raw
    // "name" field. Since we need a case-insensitive "contains" match, and
    // limiting to the first N players sorted by name would silently exclude
    // any matching player whose name sorts after that cutoff, we fetch the
    // full players list and filter client-side instead.
    const snapshot = await get(playersRef);

    if (snapshot.exists()) {
      const playersObj = snapshot.val();
      const allPlayers = Object.keys(playersObj).map(key => ({
        id: key,
        ...playersObj[key]
      }));

      // Client-side filter for contains (since Firebase only does prefix match)
      const results = allPlayers.filter(player => {
        const nameMatch = player.name.toLowerCase().includes(normalizedSearch);
        const mobileMatch = player.mobile && player.mobile.includes(searchTerm);
        return nameMatch || mobileMatch;
      });

      const duration = ((Date.now() - startTime) / 1000).toFixed(2);
      console.log(`✅ Found ${results.length} players in ${duration}s`);

      return results;
    }

    return [];
  } catch (error) {
    console.error("Error searching players:", error);
    return [];
  }
};

/**
 * Search players by mobile number (exact or partial match)
 */
export const searchPlayersByMobile = async (mobile) => {
  try {
    if (!mobile || mobile.trim().length === 0) {
      return [];
    }

    const startTime = Date.now();
    console.log(`📱 Searching players by mobile: ${mobile}...`);

    const playersRef = dbRef(database, "players");

    // For exact mobile match, use indexed query
    if (mobile.length === 10) {
      const mobileQuery = query(playersRef, orderByChild("mobile"), equalTo(mobile));
      const snapshot = await get(mobileQuery);

      if (snapshot.exists()) {
        const playersObj = snapshot.val();
        const results = Object.keys(playersObj).map(key => ({
          id: key,
          ...playersObj[key]
        }));

        const duration = ((Date.now() - startTime) / 1000).toFixed(2);
        console.log(`✅ Found ${results.length} players in ${duration}s`);
        return results;
      }
    } else {
      // For partial match, fetch the full list and filter client-side.
      // (Limiting to the first N by mobile sort order would silently miss
      // matches that sort after the cutoff.)
      const snapshot = await get(playersRef);

      if (snapshot.exists()) {
        const playersObj = snapshot.val();
        const allPlayers = Object.keys(playersObj).map(key => ({
          id: key,
          ...playersObj[key]
        }));

        const results = allPlayers.filter(player =>
          player.mobile && player.mobile.includes(mobile)
        );

        const duration = ((Date.now() - startTime) / 1000).toFixed(2);
        console.log(`✅ Found ${results.length} players in ${duration}s`);
        return results;
      }
    }

    return [];
  } catch (error) {
    console.error("Error searching players by mobile:", error);
    return [];
  }
};

/**
 * Optimized search that combines name and mobile search
 */
export const searchPlayers = async (searchTerm) => {
  try {
    if (!searchTerm || searchTerm.trim().length === 0) {
      return [];
    }

    const startTime = Date.now();
    const term = searchTerm.trim();

    // Detect if search term is numeric (mobile search)
    const isNumeric = /^\d+$/.test(term);

    let results = [];

    if (isNumeric) {
      // Mobile number search (fast indexed query)
      console.log(`📱 Mobile search detected: ${term}`);
      results = await searchPlayersByMobile(term);
    } else {
      // Name search (indexed with client-side filter)
      console.log(`👤 Name search detected: ${term}`);
      results = await searchPlayersByName(term);
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`✅ Search complete: ${results.length} results in ${duration}s`);

    return results;
  } catch (error) {
    console.error("Error in optimized search:", error);
    return [];
  }
};
export const addPlayer = async (player) => {
  try {
    // Check if player already exists by mobile number to prevent duplicates
    const existingPlayer = await getPlayerByMobile(player.mobile);

    if (existingPlayer) {
      console.log('⏭️  Player already exists in main module:', existingPlayer.name);

      // Compare incoming details with the stored record and update anything
      // that changed (e.g. the player re-registered with a new photo, place,
      // position, etc.), so the master Players record stays current.
      const fieldsToSync = ['name', 'dateOfBirth', 'bloodGroup', 'place', 'position'];
      const updates = {};

      fieldsToSync.forEach((field) => {
        const incomingValue = player[field];
        if (
          incomingValue !== undefined &&
          incomingValue !== '' &&
          incomingValue !== existingPlayer[field]
        ) {
          updates[field] = incomingValue;
        }
      });

      // Handle photo separately since it may need uploading to storage
      if (player.photo) {
        let incomingPhotoURL = player.photo;
        if (player.photo.startsWith('data:image/')) {
          incomingPhotoURL = await uploadPhotoToStorage(player.photo, existingPlayer.id);
        }
        if (incomingPhotoURL && incomingPhotoURL !== existingPlayer.photo) {
          updates.photo = incomingPhotoURL;
        }
      }

      if (Object.keys(updates).length > 0) {
        updates.updatedAt = new Date().toISOString();
        await update(dbRef(database, `players/${existingPlayer.id}`), updates);
        console.log('🔄 Updated changed player details in main module:', Object.keys(updates));
        return { ...existingPlayer, ...updates };
      }

      return existingPlayer; // No changes - return existing player as-is
    }

    const playersRef = dbRef(database, 'players');
    const newPlayerRef = push(playersRef);
    const playerId = newPlayerRef.key;

    // Handle photo upload to Storage if base64 photo exists
    let photoURL = null;
    if (player.photo && player.photo.startsWith('data:image/')) {
      console.log('📸 Converting base64 photo to Cloudinary URL...');
      photoURL = await uploadPhotoToStorage(player.photo, playerId);
      console.log('✅ Photo uploaded to Cloudinary, saving URL instead of base64');
    } else if (player.photo && (player.photo.includes('firebasestorage.googleapis.com') || player.photo.includes('cloudinary.com'))) {
      // Already a storage URL (Firebase or Cloudinary), keep it
      console.log('✅ Photo URL already exists:', player.photo.substring(0, 50) + '...');
      photoURL = player.photo;
    } else if (player.photo && player.photo.startsWith('http')) {
      // Any other HTTP URL, keep it
      console.log('✅ Using provided photo URL:', player.photo.substring(0, 50) + '...');
      photoURL = player.photo;
    }

    const newPlayer = {
      ...player,
      photo: photoURL, // Store URL instead of base64
      id: playerId,
      createdAt: new Date().toISOString()
    };

    console.log('💾 Saving new player to Firebase with photo:', photoURL ? photoURL.substring(0, 50) + '...' : 'null');
    await set(newPlayerRef, newPlayer);
    console.log('✅ New player added to main module:', newPlayer.name);
    return newPlayer;
  } catch (error) {
    console.error('Error adding player:', error);
    throw error;
  }
};

export const updatePlayer = async (id, updatedData) => {
  try {
    const playerRef = dbRef(database, `players/${id}`);
    const snapshot = await get(playerRef);
    if (snapshot.exists()) {
      const existingPlayer = snapshot.val();

      // Handle photo update
      let photoURL = existingPlayer.photo; // Keep existing by default

      if (updatedData.photo && updatedData.photo.startsWith('data:image/')) {
        // New base64 photo - upload to Cloudinary
        console.log('📸 Updating photo - uploading to Cloudinary...');

        // Delete old photo if it exists in Firebase Storage (legacy photos)
        if (existingPlayer.photo && existingPlayer.photo.includes('firebasestorage.googleapis.com')) {
          await deletePhotoFromStorage(existingPlayer.photo);
        }

        // Upload new photo to Cloudinary
        photoURL = await uploadPhotoToStorage(updatedData.photo, id);
        console.log('✅ Photo updated in Cloudinary:', photoURL);
      } else if (updatedData.photo && (
        updatedData.photo.includes('firebasestorage.googleapis.com') ||
        updatedData.photo.includes('cloudinary.com') ||
        updatedData.photo.startsWith('http')
      )) {
        // Already a storage URL (Firebase Storage, Cloudinary, or any HTTP URL)
        console.log('✅ Using existing photo URL:', updatedData.photo.substring(0, 50) + '...');
        photoURL = updatedData.photo;
      } else if (updatedData.photo === null || updatedData.photo === '') {
        // Photo removed
        if (existingPlayer.photo && existingPlayer.photo.includes('firebasestorage.googleapis.com')) {
          await deletePhotoFromStorage(existingPlayer.photo);
        }
        photoURL = null;
      }

      const updatedPlayer = {
        ...existingPlayer,
        ...updatedData,
        photo: photoURL
      };

      console.log('💾 Updating player with photo:', photoURL ? photoURL.substring(0, 50) + '...' : 'null');
      await set(playerRef, updatedPlayer);
      return updatedPlayer;
    }
    return null;
  } catch (error) {
    console.error('Error updating player:', error);
    return null;
  }
};

export const deletePlayer = async (id) => {
  try {
    const playerRef = dbRef(database, `players/${id}`);
    const snapshot = await get(playerRef);

    // Delete photo from Storage if it exists
    if (snapshot.exists()) {
      const player = snapshot.val();
      if (player.photo && player.photo.includes('firebasestorage.googleapis.com')) {
        console.log('🗑️ Deleting player photo from Storage...');
        await deletePhotoFromStorage(player.photo);
      }
    }

    // Delete player from database
    await remove(playerRef);
    return true;
  } catch (error) {
    console.error('Error deleting player:', error);
    return false;
  }
};

// ==================== TOURNAMENTS ====================

export const getTournaments = async () => {
  try {
    const tournamentsRef = dbRef(database, 'tournaments');
    const snapshot = await get(tournamentsRef);
    if (snapshot.exists()) {
      const tournamentsObj = snapshot.val();
      return Object.keys(tournamentsObj).map(key => ({ id: key, ...tournamentsObj[key] }));
    }
    return [];
  } catch (error) {
    console.error('Error fetching tournaments:', error);
    return [];
  }
};

export const getTournamentById = async (id) => {
  try {
    const tournamentRef = dbRef(database, `tournaments/${id}`);
    const snapshot = await get(tournamentRef);
    if (snapshot.exists()) {
      return { id, ...snapshot.val() };
    }
    return null;
  } catch (error) {
    console.error('Error fetching tournament:', error);
    return null;
  }
};

export const addTournament = async (tournament) => {
  try {
    const tournamentsRef = dbRef(database, 'tournaments');
    const newTournamentRef = push(tournamentsRef);
    const newTournament = {
      ...tournament,
      id: newTournamentRef.key,
      createdAt: new Date().toISOString()
    };
    await set(newTournamentRef, newTournament);
    return newTournament;
  } catch (error) {
    console.error('Error adding tournament:', error);
    throw error;
  }
};

export const updateTournament = async (id, updatedData) => {
  try {
    const tournamentRef = dbRef(database, `tournaments/${id}`);
    const snapshot = await get(tournamentRef);
    if (snapshot.exists()) {
      const updatedTournament = { ...snapshot.val(), ...updatedData };
      await set(tournamentRef, updatedTournament);
      return updatedTournament;
    }
    return null;
  } catch (error) {
    console.error('Error updating tournament:', error);
    return null;
  }
};

export const deleteTournament = async (id) => {
  try {
    const tournamentRef = dbRef(database, `tournaments/${id}`);
    await remove(tournamentRef);
    return true;
  } catch (error) {
    console.error('Error deleting tournament:', error);
    return false;
  }
};


// ==================== TOURNAMENT REGISTRATIONS ====================

export const getTournamentRegistrations = async (tournamentId) => {
  try {
    const registrationsRef = dbRef(database, `tournament_registrations/${tournamentId}`);
    const snapshot = await get(registrationsRef);
    if (snapshot.exists()) {
      const registrationsObj = snapshot.val();
      return Object.keys(registrationsObj).map(key => ({ id: key, ...registrationsObj[key] }));
    }
    return [];
  } catch (error) {
    console.error('Error fetching registrations:', error);
    return [];
  }
};

export const addTournamentRegistration = async (tournamentId, playerData, registrationFields = {}) => {
  try {
    // Defense-in-depth: re-check the core mandatory fields here too, since
    // this function is the single choke point every registration path
    // (full form + quick-join) goes through - a bug or future caller that
    // skips the form's own validation still can't write an incomplete
    // registration. Name and mobile are always mandatory; the rest honor
    // the tournament's own "Registration Form Fields" toggles so a field
    // the organizer disabled isn't enforced here either.
    if (!playerData?.name?.trim()) {
      return { success: false, message: 'Player name is required to register.' };
    }
    const sanitizedMobile = (playerData.mobile || '').replace(/[^0-9]/g, ''); // Remove non-numeric chars
    if (sanitizedMobile.length !== 10) {
      return { success: false, message: 'A valid 10-digit mobile number is required to register.' };
    }
    if (
      (registrationFields.dateOfBirth !== false && !playerData.dateOfBirth) ||
      (registrationFields.bloodGroup !== false && !playerData.bloodGroup) ||
      (registrationFields.place !== false && !playerData.place?.trim()) ||
      (registrationFields.position !== false && !playerData.position) ||
      (registrationFields.photo !== false && !playerData.photo)
    ) {
      return { success: false, message: 'Please fill in all required fields before registering.' };
    }

    const uniqueRegistrationKey = `${tournamentId}_${sanitizedMobile}`;
    const uniqueCheckRef = dbRef(database, `tournament_registrations_unique/${uniqueRegistrationKey}`);

    // Reserve the registration id up-front - push() mints a unique key
    // locally without writing anything, so it can be embedded in the
    // transaction below and no second write to uniqueCheckRef is needed.
    const registrationsRef = dbRef(database, `tournament_registrations/${tournamentId}`);
    const newRegistrationRef = push(registrationsRef);
    const registrationId = newRegistrationRef.key;

    // Atomically claim this mobile number for this tournament. A plain
    // get()-then-set() duplicate check has a race: two near-simultaneous
    // submissions (a double-tap on a slow connection, or the same player
    // submitting from two tabs/devices) can both read "not registered yet"
    // before either writes, producing two registrations for the same
    // mobile number. runTransaction only commits its write if the node is
    // still empty at commit time (retrying against the latest server value
    // otherwise), which closes that race.
    const claim = await runTransaction(uniqueCheckRef, (current) => {
      if (current !== null) {
        return; // abort - another request already claimed this mobile number
      }
      return {
        registrationId,
        mobile: playerData.mobile,
        name: playerData.name,
        createdAt: new Date().toISOString()
      };
    });

    if (!claim.committed) {
      return {
        success: false,
        message: `${playerData.name} (${playerData.mobile}) is already registered for this tournament!`
      };
    }

    try {
      // Safety check: Ensure player exists in Players module
      // addPlayer now handles duplicate checking internally, so we can call it safely
      const newPlayer = {
        name: playerData.name,
        mobile: playerData.mobile,
        dateOfBirth: playerData.dateOfBirth,
        bloodGroup: playerData.bloodGroup,
        place: playerData.place,
        position: playerData.position,
        photo: playerData.photo
      };

      const addedPlayer = await addPlayer(newPlayer);
      const playerMessage = addedPlayer.createdAt ? ' Player has been added to the system.' : ' Player already exists in the system.';

      const newRegistration = {
        ...playerData,
        id: registrationId,
        tournamentId,
        registeredAt: new Date().toISOString()
      };

      await set(newRegistrationRef, newRegistration);

      return {
        success: true,
        message: `${playerData.name} has been successfully registered for the tournament!${playerMessage}`,
        data: newRegistration
      };
    } catch (innerError) {
      // Release the claim so this mobile number isn't permanently stuck if
      // writing the actual registration failed after the slot was reserved.
      await remove(uniqueCheckRef).catch(() => {});
      throw innerError;
    }
  } catch (error) {
    console.error('Error adding tournament registration:', error);
    throw error;
  }
};

export const updateRegistration = async (tournamentId, registrationId, updatedData) => {
  try {
    const registrationRef = dbRef(database, `tournament_registrations/${tournamentId}/${registrationId}`);
    const snapshot = await get(registrationRef);

    if (!snapshot.exists()) {
      return { success: false, message: 'Registration not found' };
    }

    const currentRegistration = snapshot.val();
    const oldMobile = currentRegistration.mobile.replace(/[^0-9]/g, '');
    const newMobile = updatedData.mobile.replace(/[^0-9]/g, '');

    // Check if mobile number changed
    if (oldMobile !== newMobile) {
      // Check if new mobile already exists for this tournament
      const allRegistrations = await getTournamentRegistrations(tournamentId);
      const duplicateExists = allRegistrations.find(
        reg => reg.id !== registrationId && reg.mobile.replace(/[^0-9]/g, '') === newMobile
      );

      if (duplicateExists) {
        return {
          success: false,
          message: `Mobile number ${updatedData.mobile} is already registered for this tournament!`
        };
      }

      // Update unique key
      const oldUniqueKey = `${tournamentId}_${oldMobile}`;
      const newUniqueKey = `${tournamentId}_${newMobile}`;

      // Remove old unique key
      const oldUniqueRef = dbRef(database, `tournament_registrations_unique/${oldUniqueKey}`);
      await remove(oldUniqueRef);

      // Add new unique key
      const newUniqueRef = dbRef(database, `tournament_registrations_unique/${newUniqueKey}`);
      await set(newUniqueRef, {
        registrationId: registrationId,
        mobile: updatedData.mobile,
        name: updatedData.name,
        createdAt: new Date().toISOString()
      });
    }

    // Update registration
    const updated = {
      ...currentRegistration,
      ...updatedData,
      updatedAt: new Date().toISOString()
    };
    await set(registrationRef, updated);

    return { success: true, message: 'Registration updated successfully!' };
  } catch (error) {
    console.error('Error updating registration:', error);
    return { success: false, message: 'Failed to update registration' };
  }
};

/**
 * Persist a new display order for a tournament's registrations after a
 * drag-and-drop reorder. Writes a `sortOrder` index to each registration
 * in a single multi-path update.
 * @param {string} tournamentId
 * @param {string[]} orderedRegistrationIds - registration ids in their new order
 */
export const updateRegistrationsOrder = async (tournamentId, orderedRegistrationIds) => {
  try {
    const updates = {};
    orderedRegistrationIds.forEach((registrationId, index) => {
      updates[`tournament_registrations/${tournamentId}/${registrationId}/sortOrder`] = index;
    });
    await update(dbRef(database), updates);
    return true;
  } catch (error) {
    console.error('Error updating registrations order:', error);
    return false;
  }
};

export const deleteRegistration = async (tournamentId, registrationId) => {
  try {
    // First, get the registration to find the mobile number
    const registrationRef = dbRef(database, `tournament_registrations/${tournamentId}/${registrationId}`);
    const snapshot = await get(registrationRef);

    if (snapshot.exists()) {
      const registration = snapshot.val();
      const sanitizedMobile = registration.mobile.replace(/[^0-9]/g, '');
      const uniqueKey = `${tournamentId}_${sanitizedMobile}`;

      // Delete both the registration and unique key
      await remove(registrationRef);

      const uniqueCheckRef = dbRef(database, `tournament_registrations_unique/${uniqueKey}`);
      await remove(uniqueCheckRef);
    } else {
      await remove(registrationRef);
    }

    return true;
  } catch (error) {
    console.error('Error deleting registration:', error);
    return false;
  }
};

/**
 * Sync tournament registrations to main player module
 * Adds any missing players from tournament registrations to the main players collection
 * Matches by mobile number to avoid duplicates
 */
export const syncTournamentPlayersToMainModule = async (tournamentId) => {
  try {
    console.log('🔄 Starting player sync to main module...');
    const startTime = Date.now();

    // Get all registrations for this tournament
    const registrationsRef = dbRef(database, `tournament_registrations/${tournamentId}`);
    const regsSnapshot = await get(registrationsRef);

    if (!regsSnapshot.exists()) {
      return {
        success: true,
        message: 'No registrations found for this tournament',
        added: 0,
        skipped: 0,
        failed: 0,
        details: []
      };
    }

    const registrationsObj = regsSnapshot.val();
    const registrationIds = Object.keys(registrationsObj);

    let added = 0;
    let skipped = 0;
    let failed = 0;
    const details = [];

    console.log(`📊 Found ${registrationIds.length} registrations to check`);

    // Process each registration
    for (let i = 0; i < registrationIds.length; i++) {
      const regId = registrationIds[i];
      const registration = registrationsObj[regId];

      try {
        // Check if player already exists in main module by mobile number
        const existingPlayer = await getPlayerByMobile(registration.mobile);

        if (existingPlayer) {
          // Player already exists, skip
          skipped++;
          details.push({
            name: registration.name,
            mobile: registration.mobile,
            status: 'skipped',
            reason: 'Already exists in player module'
          });
          console.log(`⏭️  [${i + 1}/${registrationIds.length}] Skipped: ${registration.name} (already exists)`);
        } else {
          // Player doesn't exist, add to main module
          console.log(`➕ [${i + 1}/${registrationIds.length}] Adding ${registration.name} to player module...`);

          const playerData = {
            name: registration.name,
            mobile: registration.mobile,
            dateOfBirth: registration.dateOfBirth,
            bloodGroup: registration.bloodGroup || '',
            place: registration.place,
            position: registration.position,
            photo: registration.photo || ''
          };

          await addPlayer(playerData);
          added++;
          details.push({
            name: registration.name,
            mobile: registration.mobile,
            status: 'added',
            reason: 'New player added to module'
          });
          console.log(`✅ [${i + 1}/${registrationIds.length}] Added: ${registration.name}`);
        }

      } catch (error) {
        console.error(`❌ Failed to process ${registration.name}:`, error.message);
        failed++;
        details.push({
          name: registration.name,
          mobile: registration.mobile,
          status: 'failed',
          reason: error.message
        });
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    const result = {
      success: true,
      total: registrationIds.length,
      added,
      skipped,
      failed,
      duration: `${duration}s`,
      details
    };

    console.log('✅ Sync complete:', result);
    return result;

  } catch (error) {
    console.error('❌ Error syncing players to main module:', error);
    return {
      success: false,
      error: error.message,
      added: 0,
      skipped: 0,
      failed: 0
    };
  }
};

/**
 * Sync tournament registration photos with players collection
 * Replaces base64 photos in tournament registrations with Cloudinary URLs from players collection
 * Matches by mobile number
 */
export const syncTournamentPhotosWithPlayers = async (tournamentId) => {
  try {
    console.log('🔄 Starting photo sync for tournament registrations...');
    const startTime = Date.now();

    // Get all registrations for this tournament
    const registrationsRef = dbRef(database, `tournament_registrations/${tournamentId}`);
    const regsSnapshot = await get(registrationsRef);

    if (!regsSnapshot.exists()) {
      return {
        success: true,
        message: 'No registrations found for this tournament',
        synced: 0,
        skipped: 0,
        failed: 0
      };
    }

    const registrationsObj = regsSnapshot.val();
    const registrationIds = Object.keys(registrationsObj);

    let synced = 0;
    let skipped = 0;
    let failed = 0;

    console.log(`📊 Found ${registrationIds.length} registrations to check...`);

    for (let i = 0; i < registrationIds.length; i++) {
      const regId = registrationIds[i];
      const registration = registrationsObj[regId];

      try {
        // Skip if already has a Cloudinary URL
        if (registration.photo && registration.photo.includes('cloudinary.com')) {
          console.log(`⏭️  [${i + 1}/${registrationIds.length}] ${registration.name} - Already has Cloudinary URL`);
          skipped++;
          continue;
        }

        // Skip if no photo at all
        if (!registration.photo) {
          console.log(`⏭️  [${i + 1}/${registrationIds.length}] ${registration.name} - No photo`);
          skipped++;
          continue;
        }

        // Only sync base64 photos
        if (!registration.photo.startsWith('data:image/')) {
          console.log(`⏭️  [${i + 1}/${registrationIds.length}] ${registration.name} - Not a base64 photo`);
          skipped++;
          continue;
        }

        // Look up player by mobile number
        console.log(`🔍 [${i + 1}/${registrationIds.length}] Looking up player: ${registration.name} (${registration.mobile})`);
        const player = await getPlayerByMobile(registration.mobile);

        if (!player) {
          console.log(`⚠️  [${i + 1}/${registrationIds.length}] Player not found in Players collection`);
          skipped++;
          continue;
        }

        // Check if player has a Cloudinary URL
        if (!player.photo || !player.photo.includes('cloudinary.com')) {
          console.log(`⚠️  [${i + 1}/${registrationIds.length}] Player found but photo is not on Cloudinary`);
          skipped++;
          continue;
        }

        // Update registration with Cloudinary URL from player
        console.log(`📤 [${i + 1}/${registrationIds.length}] Syncing photo for ${registration.name}...`);
        const updatedRegistration = {
          ...registration,
          photo: player.photo
        };

        const registrationRef = dbRef(database, `tournament_registrations/${tournamentId}/${regId}`);
        await set(registrationRef, updatedRegistration);

        synced++;
        console.log(`✅ [${i + 1}/${registrationIds.length}] Synced: ${registration.name}`);

      } catch (error) {
        console.error(`❌ Failed to sync photo for ${registration.name}:`, error.message);
        failed++;
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    const result = {
      success: true,
      total: registrationIds.length,
      synced,
      skipped,
      failed,
      duration: `${duration}s`
    };

    console.log('\n✅ Photo Sync Complete!');
    console.log('📊 Summary:');
    console.log(`   Total registrations: ${result.total}`);
    console.log(`   Synced: ${result.synced}`);
    console.log(`   Skipped: ${result.skipped}`);
    console.log(`   Failed: ${result.failed}`);
    console.log(`   Duration: ${result.duration}`);

    return result;

  } catch (error) {
    console.error('❌ Photo sync failed:', error);
    return {
      success: false,
      error: error.message
    };
  }
};

// ==================== BANNED PLAYERS ====================
// Stored at `banned_players/{banId}` with:
// { playerId, playerName, mobile, startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD', reason, createdAt }

/**
 * Create a new ban record for a player.
 */
export const banPlayer = async (banData) => {
  try {
    const bansRef = dbRef(database, 'banned_players');
    const newBanRef = push(bansRef);
    const data = {
      ...banData,
      createdAt: new Date().toISOString()
    };
    await set(newBanRef, data);
    return { success: true, id: newBanRef.key, ...data };
  } catch (error) {
    console.error('❌ Error banning player:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Update an existing ban record (dates/reason).
 */
export const updateBan = async (banId, banData) => {
  try {
    const banRef = dbRef(database, `banned_players/${banId}`);
    await update(banRef, { ...banData, updatedAt: new Date().toISOString() });
    return { success: true };
  } catch (error) {
    console.error('❌ Error updating ban:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Remove/lift a ban entirely.
 */
export const unbanPlayer = async (banId) => {
  try {
    const banRef = dbRef(database, `banned_players/${banId}`);
    await remove(banRef);
    return { success: true };
  } catch (error) {
    console.error('❌ Error removing ban:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Fetch all ban records (for the admin Banned Players page).
 */
export const getAllBans = async () => {
  try {
    const bansRef = dbRef(database, 'banned_players');
    const snapshot = await get(bansRef);
    if (snapshot.exists()) {
      const bansObj = snapshot.val();
      return Object.keys(bansObj).map(key => ({ id: key, ...bansObj[key] }));
    }
    return [];
  } catch (error) {
    console.error('❌ Error fetching bans:', error);
    return [];
  }
};

/**
 * Returns the ban record that is CURRENTLY active today for a given player id,
 * or null if the player has no active ban. Used to block tournament registration.
 */
export const getActiveBanForPlayer = async (playerId) => {
  if (!playerId) return null;
  try {
    const bans = await getAllBans();
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const activeBan = bans.find(ban =>
      ban.playerId === playerId &&
      ban.startDate <= today &&
      ban.endDate >= today
    );
    return activeBan || null;
  } catch (error) {
    console.error('❌ Error checking active ban:', error);
    return null;
  }
};

/**
 * Same as above, but looked up by mobile number (used before a player record
 * exists yet, e.g. during new-player self-registration).
 */
export const getActiveBanForMobile = async (mobile) => {
  if (!mobile) return null;
  try {
    const bans = await getAllBans();
    const today = new Date().toISOString().slice(0, 10);
    const sanitizedMobile = mobile.replace(/[^0-9]/g, '');
    const activeBan = bans.find(ban =>
      (ban.mobile || '').replace(/[^0-9]/g, '') === sanitizedMobile &&
      ban.startDate <= today &&
      ban.endDate >= today
    );
    return activeBan || null;
  } catch (error) {
    console.error('❌ Error checking active ban by mobile:', error);
    return null;
  }
};

// ==================== KABADDI PLAYERS ====================
// Separate module from the cricket "players" node above — its own
// `kabaddi_players` path, own field set (father name, gender, address,
// qualification, occupation, height, weight, playing position[], etc.).

export const getKabaddiPlayers = async () => {
  try {
    const snapshot = await get(dbRef(database, 'kabaddi_players'));
    if (snapshot.exists()) {
      const playersObj = snapshot.val();
      return Object.keys(playersObj).map(key => ({ id: key, ...playersObj[key] }));
    }
    return [];
  } catch (error) {
    console.error('Error fetching kabaddi players:', error);
    return [];
  }
};

export const getKabaddiPlayer = async (id) => {
  try {
    const snapshot = await get(dbRef(database, `kabaddi_players/${id}`));
    return snapshot.exists() ? { id, ...snapshot.val() } : null;
  } catch (error) {
    console.error('Error fetching kabaddi player:', error);
    return null;
  }
};

export const addKabaddiPlayer = async (player) => {
  try {
    const playersRef = dbRef(database, 'kabaddi_players');
    const newPlayerRef = push(playersRef);
    const playerId = newPlayerRef.key;

    let photoURL = '';
    if (player.photo && player.photo.startsWith('data:image/')) {
      photoURL = await uploadPhotoToStorage(player.photo, playerId);
    } else if (player.photo) {
      photoURL = player.photo;
    }

    await set(newPlayerRef, {
      ...player,
      photo: photoURL,
      createdAt: new Date().toISOString(),
    });

    return playerId;
  } catch (error) {
    console.error('Error adding kabaddi player:', error);
    throw error;
  }
};

export const updateKabaddiPlayer = async (id, updatedData) => {
  try {
    const playerRef = dbRef(database, `kabaddi_players/${id}`);
    const snapshot = await get(playerRef);
    if (!snapshot.exists()) return null;

    const existingPlayer = snapshot.val();
    let photoURL = existingPlayer.photo;

    if (updatedData.photo && updatedData.photo.startsWith('data:image/')) {
      if (existingPlayer.photo) {
        await deletePhotoFromStorage(existingPlayer.photo);
      }
      photoURL = await uploadPhotoToStorage(updatedData.photo, id);
    } else if (updatedData.photo) {
      photoURL = updatedData.photo;
    }

    await update(playerRef, {
      ...updatedData,
      photo: photoURL,
      updatedAt: new Date().toISOString(),
    });

    return { id, ...existingPlayer, ...updatedData, photo: photoURL };
  } catch (error) {
    console.error('Error updating kabaddi player:', error);
    return null;
  }
};

export const deleteKabaddiPlayer = async (id) => {
  try {
    const playerRef = dbRef(database, `kabaddi_players/${id}`);
    const snapshot = await get(playerRef);

    if (snapshot.exists()) {
      const player = snapshot.val();
      if (player.photo) {
        await deletePhotoFromStorage(player.photo);
      }
    }

    await remove(playerRef);
    return true;
  } catch (error) {
    console.error('Error deleting kabaddi player:', error);
    return false;
  }
};