import React, { memo } from 'react';
import { countLabel } from '../../../lib/format/countLabel.mjs';

export function getArenaUtilityButtonStyle(active = false, tone = 'cyan') {
    const palette = tone === 'green'
        ? { border: '#F4F8FF', bg: 'rgba(244, 248, 255, 0.2)', color: '#F4F8FF' }
        : tone === 'red'
            ? { border: '#EF4444', bg: 'rgba(239, 68, 68, 0.16)', color: '#EF4444' }
            : tone === 'sky'
                ? { border: '#38BDF8', bg: 'rgba(56, 189, 248, 0.18)', color: '#38BDF8' }
                : { border: '#00D4FF', bg: 'rgba(0, 212, 255, 0.18)', color: '#00D4FF' };

    return {
        minHeight: 44,
        padding: '6px 10px',
        borderRadius: 6,
        fontSize: 12,
        fontWeight: 800,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        whiteSpace: 'nowrap',
        border: active ? `1px solid ${palette.border}` : '1px solid rgba(148, 163, 184, 0.35)',
        background: active ? palette.bg : 'rgba(15, 23, 42, 0.78)',
        color: active ? palette.color : '#E4E6EB',
    };
}

function ArenaUtilityToolbar({
    isAudioMuted = false,
    onToggleAudioMute,
    audioPack = 'casino',
    onCycleAudioPack,
    onRestartScenario,
    reduceMotion = false,
    voiceCoachEnabled = false,
    onToggleVoiceCoach,
    textScale = 'normal',
    onToggleTextScale,
    colorblindMatrix = false,
    onToggleColorblind,
    fourColorDeck = false,
    onToggleFourColorDeck,
    speedGrindMode = false,
    onToggleSpeedGrind,
    showHotkeyModal = false,
    onOpenHotkeyModal,
    outboxPendingCount = 0,
    voiceToggleSlot = null,
    textScaleSlot = null,
    outboxStatusSlot = null,
}) {
    const audioPackLabel = audioPack === 'minimal'
        ? 'Minimal'
        : audioPack === 'retro'
            ? 'Retro'
            : 'Casino';

    return (
        <div
            data-arena-utility-toolbar="true"
            data-table-audio-control="true"
            data-audio-muted={String(Boolean(isAudioMuted))}
            data-audio-pack={audioPack}
            data-reduced-motion={String(Boolean(reduceMotion))}
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 6,
            }}
        >
            {typeof onToggleAudioMute === 'function' && (
                <button
                    type="button"
                    data-audio-mute-toggle="true"
                    aria-pressed={Boolean(isAudioMuted)}
                    onClick={onToggleAudioMute}
                    style={getArenaUtilityButtonStyle(true, isAudioMuted ? 'red' : 'sky')}
                >
                    {isAudioMuted ? 'Audio: Muted' : 'Audio: Live'}
                </button>
            )}

            {typeof onCycleAudioPack === 'function' && (
                <button
                    type="button"
                    data-audio-pack-cycle="true"
                    onClick={onCycleAudioPack}
                    style={getArenaUtilityButtonStyle(false, 'cyan')}
                >
                    {`Audio Pack: ${audioPackLabel}`}
                </button>
            )}

            {typeof onRestartScenario === 'function' && (
                <button
                    type="button"
                    data-scenario-restart-btn="true"
                    onClick={onRestartScenario}
                    style={getArenaUtilityButtonStyle(true, 'sky')}
                >
                    Restart Scenario
                </button>
            )}

            {voiceToggleSlot || (typeof onToggleVoiceCoach === 'function' && (
                <button
                    type="button"
                    data-voice-coach-toggle="true"
                    data-arena-voice-toggle="true"
                    data-voice-coach-active={String(Boolean(voiceCoachEnabled))}
                    aria-pressed={Boolean(voiceCoachEnabled)}
                    onClick={onToggleVoiceCoach}
                    style={getArenaUtilityButtonStyle(Boolean(voiceCoachEnabled), 'green')}
                >
                    {voiceCoachEnabled ? 'Voice Readout: On' : 'Voice Readout: Off'}
                </button>
            ))}

            {textScaleSlot || (typeof onToggleTextScale === 'function' && (
                <button
                    type="button"
                    data-arena-text-scale-toggle="true"
                    aria-pressed={textScale === 'large'}
                    onClick={onToggleTextScale}
                    style={getArenaUtilityButtonStyle(textScale === 'large', 'cyan')}
                >
                    {textScale === 'large' ? 'Text Size: Large' : 'Text Size: Normal'}
                </button>
            ))}

            {typeof onToggleColorblind === 'function' && (
                <button
                    type="button"
                    data-arena-colorblind-toggle="true"
                    aria-pressed={Boolean(colorblindMatrix)}
                    onClick={onToggleColorblind}
                    style={getArenaUtilityButtonStyle(Boolean(colorblindMatrix), 'sky')}
                >
                    {colorblindMatrix ? 'Colorblind: On' : 'Colorblind: Off'}
                </button>
            )}

            {typeof onToggleFourColorDeck === 'function' && (
                <button
                    type="button"
                    data-arena-four-color-toggle="true"
                    aria-pressed={Boolean(fourColorDeck)}
                    onClick={onToggleFourColorDeck}
                    style={getArenaUtilityButtonStyle(Boolean(fourColorDeck), 'sky')}
                >
                    {fourColorDeck ? '4-Color Deck: On' : '4-Color Deck: Off'}
                </button>
            )}

            {typeof onToggleSpeedGrind === 'function' && (
                <button
                    type="button"
                    data-arena-speed-grind-toggle="true"
                    aria-pressed={Boolean(speedGrindMode)}
                    onClick={onToggleSpeedGrind}
                    style={getArenaUtilityButtonStyle(Boolean(speedGrindMode), 'green')}
                >
                    {speedGrindMode ? 'Speed Grind: On' : 'Speed Grind: Off'}
                </button>
            )}

            {typeof onOpenHotkeyModal === 'function' && (
                <button
                    type="button"
                    data-arena-hotkeys-toggle="true"
                    aria-pressed={Boolean(showHotkeyModal)}
                    onClick={onOpenHotkeyModal}
                    style={getArenaUtilityButtonStyle(Boolean(showHotkeyModal), 'cyan')}
                >
                    Hotkeys
                </button>
            )}

            {outboxStatusSlot || (
                <span
                    data-offline-outbox-status="true"
                    data-outbox-pending-count={String(outboxPendingCount)}
                    style={{
                        ...getArenaUtilityButtonStyle(true, outboxPendingCount > 0 ? 'sky' : 'green'),
                        cursor: 'default',
                    }}
                >
                    {outboxPendingCount > 0
                        ? `Offline Queue: ${countLabel(outboxPendingCount, 'Item')}`
                        : 'Sync Queue: Live'}
                </span>
            )}
        </div>
    );
}

export default memo(ArenaUtilityToolbar);
