import React, { useState } from 'react';
import dynamic from 'next/dynamic';

import SEOHead from '../src/components/seo/SEOHead';
import GrowthContextualSeoBridge from '../src/components/growth/GrowthContextualSeoBridge';
import CompareGrowthBridgeSection from '../src/components/compare/CompareGrowthBridgeSection';

// Dynamic import to avoid SSR issues with Phaser
const PokerGame = dynamic(
    () => import('../src/components/game/PokerGame'),
    { ssr: false }
);

/**
 * POKER ROOM DEMO PAGE
 * 
 * Demonstrates the Phaser 3 game engine integration
 * with React for GTO poker training (matching reference design)
 */
function PokerRoomDemoBody() {
    const [eventLog, setEventLog] = useState([]);

    const addLog = (message) => {
        setEventLog(prev => [
            ...prev.slice(-9),
            { time: new Date().toLocaleTimeString(), message }
        ]);
    };

    const handleFold = () => {
        addLog('Action: FOLD');
        console.log('Fold clicked');
    };

    const handleCall = () => {
        addLog('Action: CALL');
        console.log('Call clicked');
    };

    const handleRaise = () => {
        addLog('Action: RAISE to 8BB');
        console.log('Raise clicked');
    };

    const handleAllIn = () => {
        addLog('Action: ALL-IN');
        console.log('All-In clicked');
        // Trigger card deal animation
        if (window.pokerGameAPI) {
            window.pokerGameAPI.dealCards([1, 2, 3, 4, 5, 6, 7, 8]);
        }
    };

    return (
        <div className="w-full h-screen overflow-hidden">
            <PokerGame
                gameTitle="ICM FUNDAMENTALS"
                questionText="You Are On The Button (Last To Act). The Player To Your Right Bets 2.5BB. What Is Your Best Move?"
                questionNumber={1}
                totalQuestions={20}
                heroStack={45}
                timerSeconds={15}
                xp={1250}
                diamonds={500}
                onFold={handleFold}
                onCall={handleCall}
                onRaise={handleRaise}
                onAllIn={handleAllIn}
            />
        </div>
    );
}

/**
 * AEO phase 3 (2026-09-18): this page served 200 with no <title> and no
 * robots meta, so an engine saw a nameless page of no words and had to
 * judge the site on it. An internal table-surface demo. It now names
 * itself and asks not to be indexed, which is what /hub/vip-
 * membership/manage already does.
 */
export default function PokerRoomDemo() {
  return (
    <div style={{ background: '#060d1a', minHeight: '100vh' }}>
      <SEOHead
        title="Poker Room Demo"
        description="An Internal Demo Of The Poker Room Table Surface, Kept For Development Rather Than For Reading."
        canonical="/poker-room-demo"
        noindex
      />
      <PokerRoomDemoBody />
      <div style={{ maxWidth: 980, margin: '0 auto', padding: '16px 18px 48px' }}>
        <CompareGrowthBridgeSection
          vertical="poker_clubs"
          slug="poker-room-demo"
          title="Poker Room & Club Commander Floor Suite"
          utmMedium="tool_bridge"
          bridgeComponent={GrowthContextualSeoBridge}
        />
      </div>
    </div>
  );
}
