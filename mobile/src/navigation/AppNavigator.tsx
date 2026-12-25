import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { navigationIntegration } from '../services/monitoring';
import { WelcomeStartScreen } from '../screens/auth/WelcomeStartScreen';
import { SignUpScreen } from '../screens/auth/SignUpScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { PhoneSignUpScreen } from '../screens/auth/PhoneSignUpScreen';
import { OtpVerificationScreen } from '../screens/auth/OtpVerificationScreen';
import { PhoneLoginScreen } from '../screens/auth/PhoneLoginScreen';
import { ChooseNicknameScreen } from '../screens/auth/ChooseNicknameScreen';
import { CheckInIntroScreen } from '../screens/auth/CheckInIntroScreen';
import { HowItWorksScreen } from '../screens/auth/HowItWorksScreen';
import { CheckInHomeScreen } from '../screens/check-in/CheckInHomeScreen';
import { LocationVerification } from '../screens/check-in/LocationVerification';
import { CheckInConfirmScreen } from '../screens/check-in/CheckInConfirmScreen';
import { CaptureMomentScreen } from '../screens/check-in/CaptureMomentScreen';
import { CreateMomentScreen } from '../screens/check-in/CreateMomentScreen';
import { CheckedInScreen } from '../screens/check-in/CheckedInScreen';
import DiscoveryScreen from '../screens/discovery/DiscoveryScreen';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import { MatchScreen } from '../screens/matches/MatchScreen';
import { ChatListScreen } from '../screens/chat/ChatListScreen';
import { ChatScreen } from '../screens/chat/ChatScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { PartnerProfileScreen } from '../screens/profile/PartnerProfileScreen';
import { MyMomentsScreen } from '../screens/profile/MyMomentsScreen';
import { EditProfileScreen } from '../screens/profile/EditProfileScreen';
import { PrivacySafetyScreen } from '../screens/profile/PrivacySafetyScreen';
import {
  ApiError,
  getMeApi,
  refreshSessionApi,
  registerAuthRefreshHandler,
  type Session,
} from '../services/api';
import { type ActiveCheckinState, SessionContext } from '../services/session';
import {
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
} from '../services/sessionStorage';
import { colors, fonts } from '../theme/tokens';
import type { RootStackParamList } from './types';

export type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

const tabScreenOptions = {
    headerShown: false,
    animation: 'none' as const,
};

export default function AppNavigator() {
    const [session, setSessionState] = useState<Session | null>(null);
    const [activeCheckin, setActiveCheckin] = useState<ActiveCheckinState | null>(null);
    const [bootstrapping, setBootstrapping] = useState(true);
    const [initialRoute, setInitialRoute] = useState<'WelcomeStart' | 'CheckInHome'>('WelcomeStart');
    const refreshTokenRef = useRef<string | undefined>(undefined);

    const setSession = useCallback((next: Session | null) => {
        refreshTokenRef.current = next?.refreshToken;
        setSessionState(next);
        if (next) {
            void saveStoredSession(next);
        } else {
            setActiveCheckin(null);
            void clearStoredSession();
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        async function restoreSession() {
            const saved = await loadStoredSession();
            if (cancelled) return;
            if (!saved) {
                setBootstrapping(false);
                return;
            }

            if (saved.refreshToken) {
                try {
                    const refreshed = await refreshSessionApi(saved.refreshToken);
                    if (cancelled) return;
                    const me = await getMeApi(refreshed.accessToken).catch(() => saved.user);
                    if (cancelled) return;
                    const restored: Session = {
                        token: refreshed.accessToken,
                        refreshToken: refreshed.refreshToken,
                        account: me?.displayName ?? saved.account,
                        user: me,
                    };
                    refreshTokenRef.current = restored.refreshToken;
                    setSessionState(restored);
                    void saveStoredSession(restored);
                    setInitialRoute('CheckInHome');
                } catch (err) {
                    if (cancelled) return;
                    if (err instanceof ApiError && err.status === 401) {
                        void clearStoredSession();
                    } else {
                        // Offline or backend temporarily down: keep cached session so user stays logged in.
                        refreshTokenRef.current = saved.refreshToken;
                        setSessionState(saved);
                        setInitialRoute('CheckInHome');
                    }
                } finally {
                    if (!cancelled) setBootstrapping(false);
                }
                return;
            }

            refreshTokenRef.current = saved.refreshToken;
            setSessionState(saved);
            setInitialRoute('CheckInHome');
            setBootstrapping(false);
        }

        void restoreSession();
        return () => {
            cancelled = true;
        };
    }, []);

    // One refresh at a time: requests that get 401 together share it. A second
    // refresh with the same token would look like a reused (stolen) token to the
    // backend, which then ends the session.
    const refreshInFlightRef = useRef<Promise<string | null> | null>(null);

    useEffect(() => {
        async function refresh(): Promise<string | null> {
            const currentRefresh = refreshTokenRef.current;
            if (!currentRefresh) return null;
            try {
                const next = await refreshSessionApi(currentRefresh);
                // Set now, not on the next render, so a 401 right after uses the new token.
                refreshTokenRef.current = next.refreshToken;
                setSessionState((prev) => {
                    if (!prev) return null;
                    const updated: Session = {
                        ...prev,
                        token: next.accessToken,
                        refreshToken: next.refreshToken,
                    };
                    void saveStoredSession(updated);
                    return updated;
                });
                return next.accessToken;
            } catch (error) {
                // The backend rejected the session (expired or revoked): back to login.
                // A network error keeps the session so the user can try again.
                if (error instanceof ApiError && error.status === 401) {
                    refreshTokenRef.current = undefined;
                    setSessionState(null);
                    setActiveCheckin(null);
                    void clearStoredSession();
                    if (navigationRef.isReady()) {
                        navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
                    }
                }
                return null;
            }
        }

        registerAuthRefreshHandler(() => {
            refreshInFlightRef.current ??= refresh().finally(() => {
                refreshInFlightRef.current = null;
            });
            return refreshInFlightRef.current;
        });
        return () => registerAuthRefreshHandler(null);
    }, []);

    if (bootstrapping) {
        return (
            <SafeAreaProvider>
                <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
                    <ActivityIndicator color={colors.primary} size="large" />
                </View>
            </SafeAreaProvider>
        );
    }

    return (
        <SafeAreaProvider>
            <SessionContext.Provider value={{ session, setSession, activeCheckin, setActiveCheckin }}>
                <NavigationContainer
                    ref={navigationRef}
                    onReady={() => navigationIntegration.registerNavigationContainer(navigationRef)}
                >
                <Stack.Navigator
                    initialRouteName={initialRoute}
                    screenOptions={{
                    headerStyle: { backgroundColor: colors.surface },
                    headerTintColor: colors.text,
                    headerTitleStyle: { fontFamily: fonts.semibold },
                    contentStyle: { backgroundColor: colors.background },
                }}>
                    <Stack.Screen name="WelcomeStart" component={WelcomeStartScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="SignUp" component={SignUpScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="PhoneSignUp" component={PhoneSignUpScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="OtpVerification" component={OtpVerificationScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="PhoneLogin" component={PhoneLoginScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="ChooseNickname" component={ChooseNicknameScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CheckInIntro" component={CheckInIntroScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="HowItWorks" component={HowItWorksScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CheckInHome" component={CheckInHomeScreen} options={tabScreenOptions} />
                    <Stack.Screen name="LocationVerification" component={LocationVerification} options={{ headerShown: false }} />
                    <Stack.Screen name="CheckInConfirm" component={CheckInConfirmScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CaptureMoment" component={CaptureMomentScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CreateMoment" component={CreateMomentScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="CheckedIn" component={CheckedInScreen} options={tabScreenOptions} />
                    <Stack.Screen name="Discovery" component={DiscoveryScreen} options={tabScreenOptions} />
                    <Stack.Screen name="Notifications" component={NotificationsScreen} options={tabScreenOptions} />
                    <Stack.Screen name="Match" component={MatchScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="ChatList" component={ChatListScreen} options={tabScreenOptions} />
                    <Stack.Screen name="Chat" component={ChatScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="Profile" component={ProfileScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="PartnerProfile" component={PartnerProfileScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="MyMoments" component={MyMomentsScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ headerShown: false }} />
                    <Stack.Screen name="PrivacySafety" component={PrivacySafetyScreen} options={{ headerShown: false }} />
                </Stack.Navigator>
                </NavigationContainer>
            </SessionContext.Provider>
        </SafeAreaProvider>
    );
}
