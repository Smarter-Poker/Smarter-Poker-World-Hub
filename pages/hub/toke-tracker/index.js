/**
 * TOKE TRACKER: public landing for logged-out visitors, workspace when signed in.
 * Private shift, analytics, vault and venue pages stay noindex.
 */

import { useState, useEffect } from 'react';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import HamburgerMenu from '../../../src/components/ui/HamburgerMenu';
import { getMenuConfig } from '../../../src/config/hamburgerMenus';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import { useTokePrefs } from '../../../src/components/bankroll/toke/useTokePrefs';
import PageTransition from '../../../src/components/transitions/PageTransition';
import { TokeDestinations, TokeWorkspace } from '../../../src/components/bankroll/toke/TokeWorkspace';
import TokePublicLanding from '../../../src/components/bankroll/toke/TokePublicLanding';
import DealerAmbassadorCard from '../../../src/components/growth/DealerAmbassadorCard';
import GrowthConversionBridge from '../../../src/components/growth/GrowthConversionBridge';
import {
  TOKE_PUBLIC_DESCRIPTION,
  TOKE_PUBLIC_PATH,
  TOKE_PUBLIC_TITLE,
  tokePublicSchema,
} from '../../../src/lib/bankroll/tokePublicPage.mjs';

export default function TokeTrackerLanding() {
    const { user } = useAvatar();
    const userId = user?.id;
    const [mounted, setMounted] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);

    useEffect(() => { setMounted(true); }, []);

    const { prefs: tokePrefs, handlers: prefHandlers } = useTokePrefs(userId);
    const menuConfig = getMenuConfig('toke-tracker', user, tokePrefs, prefHandlers);
    const signedIn = mounted && Boolean(userId);

    const pageHead = (
      <SEOHead
          title={TOKE_PUBLIC_TITLE}
          description={TOKE_PUBLIC_DESCRIPTION}
          canonical={TOKE_PUBLIC_PATH}
          jsonLd={tokePublicSchema()}
      />
    );

    return (
        <PageTransition>
            {pageHead}
            <div>
                <UniversalHeader pageDepth={1} onMenuClick={() => setMenuOpen(true)} />

                <HamburgerMenu
                    isOpen={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    direction="left"
                    theme="dark"
                    user={user}
                    showProfile={true}
                    menuItems={menuConfig.menuItems}
                    bottomLinks={menuConfig.bottomLinks}
                />

                {signedIn ? (
                  <TokeWorkspace>
                      <TokeDestinations />
                      <DealerAmbassadorCard />
                  </TokeWorkspace>
                ) : (
                  <>
                      <GrowthConversionBridge />
                      <TokePublicLanding />
                  </>
                )}
            </div>
        </PageTransition>
    );
}
