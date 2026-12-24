import { registerRootComponent } from 'expo';

// Start Sentry before anything else so early crashes are reported.
import './src/services/monitoring';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
