import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CheckInVenue } from '../screens/check-in/CheckInShared';
import type { DiscoveryCard } from '../services/api';

export type RootStackParamList = {
    WelcomeStart: undefined;
    SignUp: undefined;
    Login: undefined;
    PhoneSignUp:
        | {
              phone?: string;
              notice?: string;
              /** When the next OTP may be requested for this phone (ISO time). */
              resendAvailableAt?: string;
          }
        | undefined;
    OtpVerification: {
        phone: string;
        e164Phone: string;
        nickname?: string;
        resendAvailableAt?: string;
    };
    PhoneLogin: undefined;
    /** After a new Google/Facebook account: confirm or change the nickname. */
    ChooseNickname: undefined;
    CheckInIntro: undefined;
    HowItWorks: undefined;
    CheckInHome: undefined;
    LocationVerification: undefined;
    CheckInConfirm: CheckInVenue;
    CaptureMoment: CheckInVenue;
    CreateMoment: CheckInVenue & {
        photoUri: string;
        mimeType?: string;
        fileName?: string;
    };
    CheckedIn:
        | (CheckInVenue & { momentCount?: number; fromProfile?: boolean })
        | { fromProfile: true; empty: true };
    Discovery: {
        venueName?: string;
        remainingTime?: string;
        fromLikedNotification?: boolean;
        unavailable?: boolean;
        /** Shown first: the Moment of someone who liked mine (from a notification). */
        focusMoment?: DiscoveryCard;
    } | undefined;
    Notifications: undefined;
    Match:
        | {
              partnerName?: string;
              matchId?: string;
              partnerAvatarUrl?: string | null;
              partnerMomentUrl?: string | null;
              myMomentUrl?: string | null;
          }
        | undefined;
    ChatList: { removedId?: string; statusNotice?: string } | undefined;
    Chat: { matchId: string; partnerName?: string; initial?: string; partnerAvatarUrl?: string | null };
    Profile: undefined;
    PartnerProfile: {
        matchId: string;
        partnerName: string;
        partnerAvatarUrl?: string | null;
        bio?: string | null;
        interests?: string[];
    };
    MyMoments: { momentId?: string } | undefined;
    EditProfile: undefined;
    PrivacySafety: undefined;
};

export type ScreenProps<Route extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, Route>;
