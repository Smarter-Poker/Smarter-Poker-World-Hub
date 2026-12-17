import Link from 'next/link';
import NightlyReminderButton from '../NightlyReminderButton';
import { TriviaGlassAction } from '../console/TriviaConsole';
import PvpInviteCard from '../pvp/PvpInviteCard';

const PVP_HREF = '/hub/trivia/pvp';

const linkStyle = {
    minHeight: '44px',
    padding: '8px 12px',
    border: '1px solid #86daff',
    borderRadius: '8px',
    background: '#0a1829',
    display: 'inline-flex',
    alignItems: 'center',
    textDecoration: 'none',
    fontSize: '0.84rem',
    fontWeight: 700,
};

/**
 * Shown on the Nightly page to an entrant whose run is over (knocked out,
 * paid or settled). Four one-tap next steps, each reusing what already exists:
 * the reminder for the next Nightly (the same /api/trivia/nightly-reminder
 * toggle, aimed at the next event's id from the schedule the page already
 * read), following the bracket, sharing the finish, and an invitation into a
 * 1v1 right now (2026-12-17: a full PvP invitation card with First Match Free
 * when the account is eligible, shown only while PvP is released).
 */
export default function NightlyKnockedOutNextSteps({
    steps, signedIn, onSignIn, onFollowBracket, onShare, onEnterNext = null,
    pvpEnabled = false, authState = null, accountKey = null,
}) {
    if (!steps) return null;
    const nextSlotTitle = steps.next?.slotName ? `Next ${steps.next.slotName}` : 'Next Tournament';
    const nextReminderClock = steps.next?.reminderClockLabel || '7:57 PM CT';
    const canEnterNext = Boolean(
        steps.next
        && steps.next.registrationOpen
        && !steps.next.entered
        && typeof onEnterNext === 'function',
    );
    return (
        <section
            className="tt-section"
            data-nightly-knocked-out-next="true"
            aria-labelledby="tt-knocked-out-title"
            style={{
                marginTop: '10px',
                padding: '12px',
                border: '1px solid #86daff',
                borderRadius: '8px',
                background: '#0a1829',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
            }}
        >
            <h2 id="tt-knocked-out-title" className="tc-label tc-ink--blue" style={{ margin: 0 }}>
                {steps.eliminated ? 'Your Run Is Over. What Is Next' : 'What Is Next'}
            </h2>
            {steps.next ? (
                <div data-nightly-remind-next="true" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0 }}>
                        {`${nextSlotTitle}: ${steps.next.label}. One Tap Sets The ${nextReminderClock} Push.`}
                    </p>
                    <div className="tt-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        {canEnterNext ? (
                            <TriviaGlassAction
                                label="Enter Next Slot"
                                ink="green"
                                data-nightly-enter-next="true"
                                onClick={() => onEnterNext(steps.next.tournamentId)}
                            />
                        ) : null}
                        <NightlyReminderButton
                            tournamentId={steps.next.tournamentId}
                            signedIn={signedIn}
                            entered={steps.next.entered}
                            onSignIn={onSignIn}
                            offLabel={steps.remindLabel}
                            onLabel={steps.remindOnLabel}
                        />
                    </div>
                </div>
            ) : (
                <p className="trivia-console-copy tc-ink--muted" style={{ margin: 0 }}>
                    The Next Nightly Is Not Published Yet. Check Back Tomorrow To Set Its Reminder.
                </p>
            )}
            <div className="tt-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {typeof onFollowBracket === 'function' ? (
                    <TriviaGlassAction
                        label={steps.followLabel}
                        ink={steps.following ? 'green' : 'blue'}
                        data-nightly-follow-bracket="true"
                        onClick={onFollowBracket}
                    />
                ) : null}
                {typeof onShare === 'function' ? (
                    <TriviaGlassAction
                        label="Share My Finish"
                        ink="blue"
                        data-nightly-share-finish="true"
                        onClick={onShare}
                    />
                ) : null}
            </div>
            <div data-nightly-play-pvp="true">
                <PvpInviteCard
                    pvpEnabled={pvpEnabled}
                    authState={authState || (signedIn ? 'authenticated' : 'signed-out')}
                    accountKey={accountKey}
                    surface="nightly"
                />
            </div>
        </section>
    );
}

/** Before 8 PM CT (and while watching), a visible path to a 1v1 match. */
export function NightlyPvpShortcut() {
    return (
        <div
            className="tt-actions"
            data-nightly-pvp-shortcut="true"
            style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}
        >
            <span className="trivia-console-copy tc-ink--muted" style={{ margin: 0 }}>
                Waiting On The Nightly?
            </span>
            <Link
                href={PVP_HREF}
                prefetch={false}
                className="tc-word tc-ink--blue"
                data-nightly-play-pvp="true"
                style={linkStyle}
            >
                Play A 1v1 Now
            </Link>
        </div>
    );
}
