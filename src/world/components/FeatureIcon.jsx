import {
    Armchair, BadgeCheck, Bell, BellRing, BookOpen, BookOpenText, Bookmark, Calculator, CalendarDays, CalendarHeart, ChartLine, CirclePlus,
    ClipboardList, Clapperboard, Clock, Contrast, Crown, Database, DoorOpen, FlaskConical, Gem, Gift, GraduationCap, Hand, Handshake, History,
    House, Landmark, LayoutGrid, LifeBuoy, ListChecks, Lock, Map, MapPin, MessageCircle, Newspaper, Package, PartyPopper, Receipt, Scale, Search,
    Settings, Spade, Star, Swords, Target, Ticket, TrendingUp, Trophy, UserPen, UserPlus, UserRound, Users, Wallet, Wrench,
} from 'lucide-react';
import styles from './FeatureIcon.module.css';

// One picture per feature. Fifteen features have their own card art; these are
// the rest, which used to borrow the art of the card they belong to.
export const FEATURE_ICONS = {
    'join-club': DoorOpen, 'my-clubs': Users, tournaments: Trophy, freerolls: Ticket, 'home-games': House, 'my-poker-nights': CalendarHeart, 'tournament-results': ListChecks,
    'practice-table': Armchair, 'leak-finder': Search, sandbox: FlaskConical, rules: Scale, glossary: BookOpen, 'training-progress': TrendingUp,
    'trivia-pvp': Swords, 'trivia-stats': ChartLine, 'trivia-leaderboard': Crown, challenges: Target, 'daily-challenge': CalendarDays, 'training-leaderboard': GraduationCap,
    'hand-history': History, stats: ChartLine, 'session-history': Clock, 'equity-calculator': Calculator, 'icm-calculator': Calculator, 'hand-lab': Hand,
    venues: MapPin, map: Map, 'events-calendar': CalendarDays, 'daily-tournaments': Trophy, series: Star, 'saved-venues': Bookmark, 'my-tournaments': Ticket,
    messenger: MessageCircle, friends: Users, 'social-pages': LayoutGrid, 'saved-posts': Bookmark, reels: Clapperboard,
    'watch-later': Clock, 'watch-history': History,
    wallet: Gem, 'player-wallet': Wallet, 'wallet-guide': BookOpenText, cashier: Landmark, transactions: Receipt, 'diamond-store': Gem, 'vip-membership': BadgeCheck, 'daily-rewards': Gift, 'new-player-rewards': PartyPopper, orders: Package,
    'create-club': CirclePlus, players: Users, 'club-data': Database, agents: Handshake, invite: UserPlus,
    hub: Spade, profile: UserRound, 'profile-edit': UserPen, settings: Settings, privacy: Lock, notifications: Bell, 'notification-settings': BellRing, customize: Wrench, shortcuts: Star, display: Contrast, help: LifeBuoy, guides: ClipboardList,
};

export default function FeatureIcon({ id }) {
    const Icon = FEATURE_ICONS[id] || (id.startsWith('train-') ? Target : Newspaper);
    return <span className={styles.tile} aria-hidden="true" data-feature-icon={id}><Icon size={26} strokeWidth={1.9} /></span>;
}
