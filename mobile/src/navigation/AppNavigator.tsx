import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WelcomeStartScreen } from '../screens/auth/WelcomeStartScreen';
import { SignUpScreen } from '../screens/auth/SignUpScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { PhoneSignUpScreen } from '../screens/auth/PhoneSignUpScreen';
import { PhoneLoginScreen } from '../screens/auth/PhoneLoginScreen';
import { CheckInIntroScreen } from '../screens/auth/CheckInIntroScreen';
import { HowItWorksScreen } from '../screens/auth/HowItWorksScreen';
import { colors, fonts } from '../theme/tokens';
import type { RootStackParamList } from './types';

export type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function AppNavigator() {
    return (
        <SafeAreaProvider>
            <NavigationContainer>
                <Stack.Navigator screenOptions={{
                    headerStyle: { backgroundColor: colors.surface },
                    headerTintColor: colors.text,
                    headerTitleStyle: { fontFamily: fonts.semibold },
                    contentStyle: { backgroundColor: colors.background },
                }}>
                    <Stack.Screen name="WelcomeStart" component={WelcomeStartScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="SignUp" component={SignUpScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="PhoneSignUp" component={PhoneSignUpScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="PhoneLogin" component={PhoneLoginScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CheckInIntro" component={CheckInIntroScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="HowItWorks" component={HowItWorksScreen} options={{ headerShown: false }} />
                </Stack.Navigator>
            </NavigationContainer>
        </SafeAreaProvider>
    );
}
