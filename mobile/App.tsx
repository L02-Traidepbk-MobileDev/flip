import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
  BeVietnamPro_700Bold_Italic,
  useFonts,
} from '@expo-google-fonts/be-vietnam-pro';
import AppNavigator from './src/navigation/AppNavigator';
import { Sentry } from './src/services/monitoring';

function App() {
  const [fontsLoaded, fontError] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
    BeVietnamPro_700Bold_Italic,
  });

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return <AppNavigator />;
}

export default Sentry.wrap(App);
