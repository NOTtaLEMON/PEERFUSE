/**
 * PeerFuse configuration.
 *
 * The Firebase web config below is public by design: it only says which project to talk to.
 * What protects the data is database.rules.json, which must be deployed to the project.
 */
(function () {
  const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const params = new URLSearchParams(window.location.search);
  // http://localhost:8000/?emulator uses the local Firebase emulators instead of real data
  const useEmulator = isLocal && params.has('emulator');

  const firebaseConfig = {
    apiKey: "AIzaSyCL4_TNQlEaAXxwfHssGJJTjMDBaMeicFY",
    authDomain: "peerfuse.firebaseapp.com",
    databaseURL: "https://peerfuse-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "peerfuse",
    storageBucket: "peerfuse.firebasestorage.app",
    messagingSenderId: "988908506888",
    appId: "1:988908506888:web:318514adde43a5b327e6bd",
    measurementId: "G-YW68EEWEC9"
  };
  const emulatorConfig = {
    apiKey: 'demo', projectId: 'demo-peerfuse',
    databaseURL: 'https://demo-peerfuse-default-rtdb.firebaseio.com'
  };

  window.PEERFUSE_CONFIG = {
    isLocal,
    useEmulator,
    firebase: useEmulator ? emulatorConfig : firebaseConfig,
    // The deployed backend, and the one START_PEERFUSE.bat runs (used when it is up)
    backendUrl: 'https://peerfuse-1.onrender.com',
    localBackendUrl: 'http://localhost:5000',
    // Jitsi server for video calls. If it is down, change it here (https://meet.jit.si also works, but asks the first person to sign in)
    videoServer: 'https://meet.ffmuc.net',
    app: {
      matchingWeights: {
        compPerMatch: 40,       // Complementary skill matching (40 points each, max 80 total)
        sameSkillPerMatch: 40,  // Shared skill matching (40 points each, max 80 total)
        availability: 50,       // Time of day (scaled by how important the user says timing is)
        preferredMode: 15,      // Preferred study mode
        primaryGoal: 12,        // Primary academic goal
        preferredFrequency: 12, // Session frequency
        partnerPreference: 10,  // Partner type preference
        sessionLength: 10,      // Session length
        timeZone: 10,           // Timezone compatibility
        studyPersonality: 10    // Study personality
      }
    }
  };
})();
