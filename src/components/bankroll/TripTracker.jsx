import BankrollHeaderAdd from './BankrollHeaderAdd';
/**
 * TRIP TRACKER COMPONENT
 * ═══════════════════════════════════════════════════════════════
 * Full trip management: create, track active, complete, view history
 * ═══════════════════════════════════════════════════════════════
 */

import { GRADIENTS, METAL } from './metalStyles';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { flushPendingDelete, isHidden, scheduleDelete, usePendingDeletes } from './usePendingDeletes';
import { withoutHidden } from '../../lib/bankroll/pendingDeletes.mjs';
import {
    getActiveTrip,
    fetchTrips,
    createTrip,
    updateTrip,
    completeTrip,
    getTripReport,
    reopenTrip,
    fetchLedgerEntries,
} from '../../lib/bankroll/bankrollSelectors';
import { getUserLocations } from '../../lib/bankroll/locationMemory';
import { formatCurrency, formatCurrencyWithSign } from '../../lib/bankroll/currencyUtils';
import toast from '../../stores/toastStore';
import TripReport from './TripReport';
import VenueSelector from './VenueSelector';
import { localDay, parseLedgerDay } from '../../lib/bankroll/localDates.mjs';
import { entryNet, summarizeByTrip, tripDayLabel } from '../../lib/bankroll/tripMath.mjs';

const CATEGORY_LABELS = {
    poker_cash: 'Cash Games',
    poker_mtt: 'Tournaments',
    casino_table: 'Casino',
    slots: 'Slots',
    sports: 'Sports Betting',
    expense: 'Expenses',
};

export default function TripTracker({ userId, onOpenLog, onEditEntry, onDeleteEntry, refreshTrigger, openTripId, displayEUR = false }) {
    const [loadedActiveTrip, setActiveTrip] = useState(null);
    const [loadedCompletedTrips, setCompletedTrips] = useState([]);
    const [loadedTripEntries, setTripEntries] = useState([]);
    // Deleted entries and trips disappear at once and return on Undo (usePendingDeletes).
    const { hidden: hiddenDeletes } = usePendingDeletes(userId);
    const activeTrip = loadedActiveTrip && !isHidden(hiddenDeletes, 'trip', loadedActiveTrip.id) ? loadedActiveTrip : null;
    const completedTrips = useMemo(() => withoutHidden(loadedCompletedTrips, hiddenDeletes, 'trip'), [loadedCompletedTrips, hiddenDeletes]);
    const tripEntries = useMemo(() => withoutHidden(loadedTripEntries, hiddenDeletes), [loadedTripEntries, hiddenDeletes]);
    const [locations, setLocations] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [entriesError, setEntriesError] = useState(false);
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [selectedTripReport, setSelectedTripReport] = useState(null);
    const [confirmComplete, setConfirmComplete] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [editMode, setEditMode] = useState(false);
    const [saving, setSaving] = useState(false);
    const [editForm, setEditForm] = useState({ name: '', location_id: null, purpose: '', notes: '' });

    // Recompute active-trip totals from visible entries so 8s undo deletes update stats immediately.
    const liveTripStats = useMemo(() => {
        if (!activeTrip) return null;
        if (entriesError) return activeTrip;
        const summary = summarizeByTrip(tripEntries.map(e => ({ ...e, trip_id: activeTrip.id }))).get(activeTrip.id);
        return {
            ...activeTrip,
            totalNet: summary ? summary.totalNet : 0,
            sessionCount: summary ? summary.sessionCount : 0,
            totalExpenses: summary ? summary.totalExpenses : 0,
            categoryBreakdown: summary ? summary.categoryBreakdown : {},
        };
    }, [activeTrip, tripEntries, entriesError]);

    useEffect(() => {
        if (!confirmDelete) return undefined;
        const onKeyDown = (e) => { if (e.key === 'Escape') setConfirmDelete(false); };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [confirmDelete]);

    // Create trip form state
    const [newTrip, setNewTrip] = useState({
        name: '',
        location_id: null,
        location_name: '',
        venue_type: 'casino',
        poker_venue_id: null,
        latitude: null,
        longitude: null,
        start_date: localDay(),
        purpose: '',
        notes: '',
    });

    const loadData = useCallback(async () => {
        if (!userId) {
            setIsLoading(false);
            return;
        }
        setIsLoading(true);
        try {
            const [active, trips, locs] = await Promise.all([
                getActiveTrip(userId),
                fetchTrips(userId),
                getUserLocations(userId).catch(() => []),
            ]);
            setActiveTrip(active);
            setCompletedTrips(trips.filter(t => t.status === 'completed'));
            setLocations(locs || []);
            setLoadError(false);

            // Fetch individual entries for active trip
            if (active && active.id) {
                try {
                    const entries = await fetchLedgerEntries(userId, { tripId: active.id, includeExpenses: true, limit: 500 });
                    setTripEntries(entries || []);
                    setEntriesError(false);
                } catch (entryErr) {
                    console.warn('Could not load trip entries:', entryErr);
                    setTripEntries([]);
                    setEntriesError(true);
                }
            } else {
                setTripEntries([]);
                setEntriesError(false);
            }
        } catch (err) {
            console.warn('Error loading trip data:', err);
            setLoadError(true);
        } finally {
            setIsLoading(false);
        }
    }, [userId]);

    useEffect(() => { loadData(); }, [loadData, refreshTrigger]);

    // Opened from a trip's summary row in Recent Activity: show its report.
    useEffect(() => {
        if (!userId || !openTripId) return;
        let cancelled = false;
        getTripReport(userId, openTripId)
            .then(report => { if (!cancelled && report?.trip?.status === 'completed') setSelectedTripReport(report); })
            .catch(err => console.warn('Could not open trip report:', err));
        return () => { cancelled = true; };
    }, [userId, openTripId]);



    const notifyUpdated = () => {
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('bankroll-updated'));
    };

    const handleCreateTrip = async (e) => {
        e.preventDefault();
        if (saving) return;
        if (!newTrip.name.trim()) {
            toast.error('Please Enter A Trip Name');
            return;
        }
        setSaving(true);
        try {
            if (loadedActiveTrip && isHidden(hiddenDeletes, 'trip', loadedActiveTrip.id)) {
                await flushPendingDelete(userId, 'trip', loadedActiveTrip.id);
            }
            // Handle new location creation with coordinates
            let locationId = newTrip.location_id;
            if (locationId === '__new__' && newTrip.location_name?.trim()) {
                const { getOrCreateLocation } = await import('../../lib/bankroll/locationMemory');
                locationId = await getOrCreateLocation(
                    userId,
                    newTrip.location_name.trim(),
                    newTrip.venue_type || 'casino',
                    newTrip.latitude,
                    newTrip.longitude,
                    newTrip.poker_venue_id
                );
            } else if (locationId === '__new__') {
                locationId = null;
            }

            await createTrip(userId, { ...newTrip, location_id: locationId });
            toast.success('Trip Started!');
            setShowCreateForm(false);
            setNewTrip({ name: '', location_id: null, location_name: '', venue_type: 'casino', poker_venue_id: null, latitude: null, longitude: null, start_date: localDay(), purpose: '', notes: '' });
            notifyUpdated();
            await loadData();
        } catch (err) {
            toast.error(err.message || 'Failed To Create Trip');
        } finally {
            setSaving(false);
        }
    };

    const handleCompleteTrip = async () => {
        if (!activeTrip || saving) return;
        setSaving(true);
        try {
            await completeTrip(userId, activeTrip.id);
            toast.success('Trip Completed!');
            setConfirmComplete(false);
            notifyUpdated();
            await loadData();
        } catch (err) {
            toast.error(err.message || 'Failed To Complete Trip');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteTrip = () => {
        if (!activeTrip) return;
        scheduleDelete(userId, 'trip', activeTrip.id, 'Trip Deleted');
        setConfirmDelete(false);
    };

    const startEditing = () => {
        if (!activeTrip) return;
        setEditForm({
            name: activeTrip.name || '',
            location_id: activeTrip.location_id || null,
            purpose: activeTrip.purpose || '',
            notes: activeTrip.notes || '',
        });
        setEditMode(true);
    };

    const handleSaveEdit = async () => {
        if (!activeTrip || saving) return;
        if (!editForm.name.trim()) {
            toast.error('Trip Name Is Required');
            return;
        }
        setSaving(true);
        try {
            await updateTrip(userId, activeTrip.id, editForm);
            toast.success('Trip Updated!');
            setEditMode(false);
            notifyUpdated();
            await loadData();
        } catch (err) {
            toast.error(err.message || 'Failed To Update Trip');
        } finally {
            setSaving(false);
        }
    };

    const handleViewReport = async (tripId) => {
        try {
            const report = await getTripReport(userId, tripId);
            setSelectedTripReport(report);
        } catch (err) {
            toast.error('Could Not Load The Trip Report. Please Try Again.');
        }
    };

    const handleReopenTrip = async (tripId) => {
        if (saving) return;
        setSaving(true);
        try {
            if (loadedActiveTrip && isHidden(hiddenDeletes, 'trip', loadedActiveTrip.id)) {
                await flushPendingDelete(userId, 'trip', loadedActiveTrip.id);
            }
            await reopenTrip(userId, tripId);
            toast.success('Trip Reopened');
            setSelectedTripReport(null);
            notifyUpdated();
            await loadData();
        } catch (err) {
            toast.error(err.message || 'Failed To Reopen Trip');
        } finally {
            setSaving(false);
        }
    };

    if (selectedTripReport) {
        return (
            <TripReport
                displayEUR={displayEUR}
                report={selectedTripReport}
                onBack={() => setSelectedTripReport(null)}
                onReopen={!activeTrip && selectedTripReport.trip?.status === 'completed'
                    ? () => handleReopenTrip(selectedTripReport.trip.id)
                    : null}
            />
        );
    }

    const dayLabel = activeTrip ? tripDayLabel(activeTrip.start_date) : '';

    return (
        <div className="sd-panel" style={styles.container}>
            {activeTrip && onOpenLog && <BankrollHeaderAdd label="Add Trip Entry" onClick={onOpenLog} />}
            {/* --- ACTIVE TRIP BANNER --- */}
            {activeTrip && (
                <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={styles.activeTripCard}
                >
                    {/* Delete X — upper right corner */}
                    <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        style={styles.deleteX}
                        title="Delete Trip"
                        aria-label="Delete Trip"
                    >✕</button>

                    <div style={styles.activeTripHeader}>
                        <div style={styles.activeLed} />
                        <span style={styles.activeLabel}>LIVE TRIP</span>
                    </div>

                    {/* Trip Info (view vs edit) */}
                    {!editMode ? (
                        <>
                            <h2 style={styles.activeTripName}>{activeTrip.name}</h2>
                            <p style={styles.activeTripMeta}>
                                {activeTrip.location_name && `${activeTrip.location_name} · `}
                                {dayLabel.startsWith('Day') ? 'Started' : 'Starts'} {parseLedgerDay(activeTrip.start_date).toLocaleDateString()}{dayLabel.startsWith('Day') ? ` · ${dayLabel}` : ''}
                            </p>
                        </>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '8px 0 12px' }}>
                            <input
                                type="text"
                                value={editForm.name}
                                onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                                placeholder="Trip Name"
                                style={styles.formInput}
                                autoFocus
                            />
                            <select
                                value={editForm.location_id || ''}
                                onChange={e => setEditForm({ ...editForm, location_id: e.target.value || null })}
                                style={styles.formInput}
                            >
                                <option value="">- Select Location -</option>
                                {locations.map(loc => (
                                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                                ))}
                            </select>
                            <input
                                type="text"
                                value={editForm.purpose}
                                onChange={e => setEditForm({ ...editForm, purpose: e.target.value })}
                                placeholder="Purpose (e.g. WSOP Series)"
                                style={styles.formInput}
                            />
                            <textarea
                                value={editForm.notes}
                                onChange={e => setEditForm({ ...editForm, notes: e.target.value })}
                                placeholder="Notes"
                                style={{ ...styles.formInput, minHeight: 60, resize: 'vertical' }}
                            />
                        </div>
                    )}

                    {/* Running Totals */}
                    {!editMode && liveTripStats && (
                        <div style={styles.runningStats}>
                            <div style={styles.runningStat}>
                                <span style={styles.runningStatLabel}>Net P/L</span>
                                <span style={{
                                    ...styles.runningStatValue,
                                    color: (liveTripStats.totalNet || 0) >= 0 ? '#10b981' : '#ef4444',
                                }}>
                                    {formatCurrency(liveTripStats.totalNet || 0, displayEUR)}
                                </span>
                            </div>
                            <div style={styles.runningStat}>
                                <span style={styles.runningStatLabel}>Sessions</span>
                                <span style={styles.runningStatValue}>{liveTripStats.sessionCount || 0}</span>
                            </div>
                            <div style={styles.runningStat}>
                                <span style={styles.runningStatLabel}>Expenses</span>
                                <span style={{ ...styles.runningStatValue, color: '#ef4444' }}>
                                    {formatCurrency(liveTripStats.totalExpenses || 0, displayEUR)}
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Category Breakdown */}
                    {!editMode && liveTripStats?.categoryBreakdown && Object.keys(liveTripStats.categoryBreakdown || {}).length > 0 && (
                        <div style={styles.breakdownRow}>
                            {Object.entries(liveTripStats.categoryBreakdown || {}).map(([cat, data]) => (
                                <span key={cat} style={styles.breakdownTag}>
                                    {CATEGORY_LABELS[cat] || cat}: {formatCurrency(data.net, displayEUR)}
                                </span>
                            ))}
                        </div>
                    )}

                    {!editMode && entriesError && (
                        <div role="alert" style={styles.inlineError}>
                            Could Not Load This Trip's Entries.
                            <button type="button" onClick={loadData} style={styles.retryBtn}>Retry</button>
                        </div>
                    )}

                    {/* --- TRIP ENTRIES LIST --- */}
                    {!editMode && tripEntries.length > 0 && (
                        <div style={styles.entriesSection}>
                            <h4 style={styles.entriesSectionTitle}>Trip Entries ({tripEntries.length})</h4>
                            <div style={styles.entriesScroll}>
                                {tripEntries.map(entry => {
                                    const net = entry.category === 'expense' ? -Math.abs(entryNet(entry)) : entryNet(entry);
                                    const catLabel = CATEGORY_LABELS[entry.category] || entry.category || 'Entry';
                                    return (
                                        <div key={entry.id} style={styles.entryRow}>
                                            <div style={styles.entryInfo}>
                                                <span style={styles.entryDate}>
                                                    {entry.entry_date ? parseLedgerDay(entry.entry_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '-'}
                                                </span>
                                                <span style={styles.entryCat}>{catLabel}</span>
                                                {entry.stakes && <span style={styles.entryStakes}>{entry.stakes}</span>}
                                            </div>
                                            <div style={styles.entryRight}>
                                                <span style={{ ...styles.entryNet, color: net >= 0 ? '#10b981' : '#ef4444' }}>
                                                    {formatCurrencyWithSign(net, displayEUR)}
                                                </span>
                                                <div style={styles.entryActions}>
                                                    {onEditEntry && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onEditEntry(entry)}
                                                            style={styles.entryEditBtn}
                                                            title="Edit Entry"
                                                            aria-label={`Edit ${catLabel} Entry`}
                                                        >✏</button>
                                                    )}
                                                    {onDeleteEntry && (
                                                        <button
                                                            onClick={async () => {
                                                                if (confirm('Delete this entry?')) {
                                                                    await onDeleteEntry(entry.id);
                                                                }
                                                            }}
                                                            type="button"
                                                            style={styles.entryDeleteBtn}
                                                            title="Delete Entry"
                                                            aria-label={`Delete ${catLabel} Entry`}
                                                        >✕</button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Actions */}
                    <div style={styles.activeTripActions}>
                        {editMode ? (
                            <>
                                <button type="button" disabled={saving} onClick={handleSaveEdit} style={styles.completeBtn}>Save Changes</button>
                                <button type="button" disabled={saving} onClick={() => setEditMode(false)} style={styles.cancelEditBtn}>Cancel</button>
                            </>
                        ) : !confirmComplete ? (
                            <>
                                <button type="button" onClick={startEditing} style={styles.editBtn}>✏ Edit Trip</button>
                                {onOpenLog && (
                                    <button type="button" onClick={onOpenLog} style={styles.addEntryBtn}>＋ Add Entry</button>
                                )}
                                <button type="button" onClick={() => setConfirmComplete(true)} style={styles.completeBtn}>
                                    ✓ Complete Trip
                                </button>
                            </>
                        ) : (
                            <div style={styles.confirmRow}>
                                <span style={styles.confirmText}>Finalize This Trip?</span>
                                <button type="button" disabled={saving} onClick={handleCompleteTrip} style={styles.confirmYes}>Yes, Complete</button>
                                <button type="button" disabled={saving} onClick={() => setConfirmComplete(false)} style={styles.confirmNo}>Cancel</button>
                            </div>
                        )}
                    </div>

                    {/* Delete Confirmation Overlay */}
                    <AnimatePresence>
                        {confirmDelete && (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                style={styles.deleteOverlay}
                                onClick={() => setConfirmDelete(false)}
                            >
                                <div
                                    role="dialog"
                                    aria-modal="true"
                                    aria-labelledby="trip-delete-title"
                                    style={styles.deletePopup}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <p id="trip-delete-title" style={styles.deletePopupText}>Are You Sure You Want To Delete This Trip?</p>
                                    <p style={styles.deletePopupSub}>All Entries Will Be Unlinked From This Trip.</p>
                                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                                        <button type="button" onClick={handleDeleteTrip} style={styles.deleteConfirmBtn}>Yes, Delete</button>
                                        <button type="button" onClick={() => setConfirmDelete(false)} style={styles.deleteCancelBtn}>Cancel</button>
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </motion.div>
            )}

            {/* --- CREATE TRIP --- */}
            {!activeTrip && !showCreateForm && (
                <BankrollHeaderAdd label="Start A New Trip" onClick={() => setShowCreateForm(true)}>
                    <motion.button
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        onClick={() => setShowCreateForm(true)}
                        style={styles.createTripBtn}
                    >
                        <span style={{ fontSize: 14, fontWeight: 500, color: 'rgba(255,255,255,0.4)' }}>No Active Trip</span>
                        <div>
                            <div style={styles.createTripTitle}>Start A New Trip</div>
                            <div style={styles.createTripSub}>Track All Sessions And Expenses In One Place</div>
                        </div>
                    </motion.button>
                </BankrollHeaderAdd>
            )}

            <AnimatePresence>
                {showCreateForm && (
                    <motion.form
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        onSubmit={handleCreateTrip}
                        style={styles.createForm}
                    >
                        <h3 style={styles.formTitle}>New Trip</h3>

                        <label style={styles.formLabel}>Trip Name *</label>
                        <input
                            type="text"
                            value={newTrip.name}
                            onChange={e => setNewTrip({ ...newTrip, name: e.target.value })}
                            placeholder="e.g. Vegas Feb 2026"
                            style={styles.formInput}
                            autoFocus
                        />

                        <label style={styles.formLabel}>Location</label>
                        <VenueSelector
                            value={newTrip.location_name}
                            venueType={newTrip.venue_type}
                            userId={userId}
                            onChange={(name, venueType, pokerVenueId, lat, lng) => {
                                const match = locations.find(l => l.name.toLowerCase() === (name || '').toLowerCase());
                                setNewTrip(prev => ({
                                    ...prev,
                                    location_name: name,
                                    location_id: match ? match.id : (name ? '__new__' : null),
                                    venue_type: venueType,
                                    poker_venue_id: pokerVenueId,
                                    latitude: lat,
                                    longitude: lng,
                                }));
                            }}
                        />

                        <label style={styles.formLabel}>Start Date</label>
                        <input
                            type="date"
                            value={newTrip.start_date}
                            onChange={e => setNewTrip({ ...newTrip, start_date: e.target.value })}
                            style={styles.formInput}
                        />

                        <label style={styles.formLabel}>Purpose</label>
                        <input
                            type="text"
                            value={newTrip.purpose}
                            onChange={e => setNewTrip({ ...newTrip, purpose: e.target.value })}
                            placeholder="e.g. WSOP Series, Weekend Getaway"
                            style={styles.formInput}
                        />

                        <label style={styles.formLabel}>Notes</label>
                        <textarea
                            value={newTrip.notes}
                            onChange={e => setNewTrip({ ...newTrip, notes: e.target.value })}
                            placeholder="Any Notes..."
                            style={{ ...styles.formInput, minHeight: 60, resize: 'vertical' }}
                        />

                        <div style={styles.formActions}>
                            <button type="submit" style={styles.formSubmitBtn}>Start Trip</button>
                            <button type="button" onClick={() => setShowCreateForm(false)} style={styles.formCancelBtn}>Cancel</button>
                        </div>
                    </motion.form>
                )}
            </AnimatePresence>

            {/* --- COMPLETED TRIPS --- */}
            <div style={styles.historySection}>
                <h3 style={styles.historyTitle}>Completed Trips</h3>
                {isLoading ? (
                    <div style={styles.loadingPlaceholder}>Loading Trips...</div>
                ) : loadError ? (
                    <div role="alert" style={styles.emptyState}>
                        Could Not Load Your Trips.
                        <button type="button" onClick={loadData} style={styles.retryBtn}>Retry</button>
                    </div>
                ) : completedTrips.length === 0 ? (
                    <div style={styles.emptyState}>No Completed Trips Yet. Start Your First Trip Above!</div>
                ) : (
                    <div style={styles.tripGrid}>
                        {completedTrips.map(trip => (
                            <motion.button type="button"
                                key={trip.id}
                                aria-label={`View Report For ${trip.name}`}
                                onClick={() => handleViewReport(trip.id)}
                                style={styles.tripCard}
                            >
                                <span style={styles.tripCardHeader}>
                                    <span style={styles.tripCardName}>{trip.name}</span>
                                    <span style={{
                                        ...styles.tripCardPL,
                                        color: (trip.totalNet || 0) >= 0 ? '#10b981' : '#ef4444',
                                    }}>
                                        {formatCurrency(trip.totalNet || 0, displayEUR)}
                                    </span>
                                </span>
                                <span style={styles.tripCardMeta}>
                                    {trip.location_name && <span>{trip.location_name}</span>}
                                    <span>
                                        {parseLedgerDay(trip.start_date).toLocaleDateString()}
                                        {trip.end_date && ` - ${parseLedgerDay(trip.end_date).toLocaleDateString()}`}
                                    </span>
                                </span>
                                <span style={styles.tripCardFooter}>
                                    <span>{trip.sessionCount || 0} {trip.sessionCount === 1 ? 'Session' : 'Sessions'}</span>
                                    <span style={styles.viewReportLink}>View Report →</span>
                                </span>
                            </motion.button>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

const styles = {
    container: {
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
    },

    // Active Trip
    activeTripCard: {
        background: GRADIENTS.darkPanel,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 12,
        padding: 20,
        position: 'relative',
    },
    activeTripHeader: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        marginBottom: 8,
    },
    activeLed: {
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: '#10b981',
        boxShadow: '0 0 8px rgba(16, 185, 129, 0.6)',
        animation: 'pulse 2s infinite',
    },
    activeLabel: {
        fontSize: 14,
        fontWeight: 700,
        letterSpacing: 1.5,
        color: '#10b981',
        textTransform: 'uppercase',
    },
    activeTripName: {
        fontSize: 22,
        fontWeight: 700,
        color: '#fff',
        margin: '4px 0',
        paddingRight: 36,
        overflowWrap: 'anywhere',
    },
    activeTripMeta: {
        fontSize: 14,
        color: '#94a3b8',
        margin: '0 0 16px',
    },

    // Running stats
    runningStats: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 112px), 1fr))',
        gap: 12,
        marginBottom: 16,
    },
    runningStat: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: 'rgba(0,0,0,0.2)',
        borderRadius: 8,
        padding: '10px 8px',
    },
    runningStatLabel: {
        fontSize: 14,
        color: '#94a3b8',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        marginBottom: 4,
    },
    runningStatValue: {
        fontSize: 18,
        fontWeight: 700,
        color: '#fff',
    },

    // Breakdown
    breakdownRow: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 6,
        marginBottom: 16,
    },
    breakdownTag: {
        fontSize: 14,
        background: 'rgba(255,255,255,0.15)',
        border: '2px solid rgba(255,255,255,0.1)',
        borderRadius: 4,
        padding: '3px 8px',
        color: '#94a3b8',
    },

    // Entry list
    entriesSection: {
        marginBottom: 16,
    },
    entriesSectionTitle: {
        fontSize: 14,
        fontWeight: 600,
        color: '#94a3b8',
        marginBottom: 8,
        letterSpacing: 0.5,
    },
    entriesScroll: {
        maxHeight: 240,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
    },
    entryRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: 'rgba(0,0,0,0.25)',
        borderRadius: 6,
        padding: '8px 10px',
        border: '2px solid rgba(255,255,255,0.15)',
    },
    entryInfo: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
        minWidth: 0,
        flex: 1,
    },
    entryDate: {
        fontSize: 14,
        color: '#9aaec3',
        fontWeight: 500,
        whiteSpace: 'nowrap',
    },
    entryCat: {
        fontSize: 14,
        color: '#cbd5e1',
        fontWeight: 500,
    },
    entryStakes: {
        fontSize: 14,
        color: '#9aaec3',
        background: 'rgba(255,255,255,0.15)',
        borderRadius: 3,
        padding: '1px 5px',
    },
    entryRight: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexShrink: 0,
    },
    entryNet: {
        fontSize: 14,
        fontWeight: 700,
        whiteSpace: 'nowrap',
    },
    entryActions: {
        display: 'flex',
        gap: 4,
    },
    entryEditBtn: {
        background: 'rgba(59,130,246,0.15)',
        border: '2px solid rgba(59,130,246,0.3)',
        borderRadius: 4,
        padding: '2px 6px',
        fontSize: 14,
        cursor: 'pointer',
        color: '#3b82f6',
        lineHeight: 1,
    },
    entryDeleteBtn: {
        background: 'rgba(239,68,68,0.15)',
        border: '2px solid rgba(239,68,68,0.3)',
        borderRadius: 4,
        padding: '2px 6px',
        fontSize: 14,
        cursor: 'pointer',
        color: '#ef4444',
        lineHeight: 1,
    },

    // Active trip actions
    activeTripActions: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        alignItems: 'center',
    },
    logEntryBtn: {
        background: GRADIENTS.cyanAction,
        color: '#edf6ff',
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        padding: '10px 18px',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    completeBtn: {
        background: 'rgba(16, 185, 129, 0.15)',
        color: '#10b981',
        border: '2px solid rgba(16, 185, 129, 0.3)',
        borderRadius: 8,
        padding: '10px 18px',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    editBtn: {
        background: GRADIENTS.metalButton,
        color: '#edf6ff',
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        padding: '10px 18px',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    addEntryBtn: {
        background: GRADIENTS.cyanAction,
        color: '#edf6ff',
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        padding: '10px 18px',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    cancelEditBtn: {
        background: 'transparent',
        color: '#94a3b8',
        border: '2px solid rgba(255,255,255,0.15)',
        borderRadius: 8,
        padding: '10px 18px',
        fontSize: 14,
        cursor: 'pointer',
    },
    deleteX: {
        position: 'absolute',
        top: 10,
        right: 10,
        width: 28,
        height: 28,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(255,255,255,0.15)',
        border: '2px solid rgba(255,255,255,0.1)',
        borderRadius: 6,
        color: '#a1b4c7',
        fontSize: 14,
        cursor: 'pointer',
    },
    deleteOverlay: {
        position: 'absolute',
        inset: 0,
        background: 'rgba(0,0,0,0.8)',
        borderRadius: 12,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10,
    },
    deletePopup: {
        textAlign: 'center',
        padding: 24,
    },
    deletePopupText: {
        fontSize: 16,
        fontWeight: 600,
        color: '#fff',
        margin: '0 0 6px',
    },
    deletePopupSub: {
        fontSize: 14,
        color: '#94a3b8',
        margin: '0 0 20px',
    },
    deleteConfirmBtn: {
        background: '#ef4444',
        color: '#fff',
        border: 'none',
        borderRadius: 8,
        padding: '10px 20px',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    deleteCancelBtn: {
        background: 'transparent',
        color: '#94a3b8',
        border: '2px solid rgba(255,255,255,0.15)',
        borderRadius: 8,
        padding: '10px 20px',
        fontSize: 14,
        cursor: 'pointer',
    },
    confirmRow: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
    },
    inlineError: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 10,
        fontSize: 14,
        color: '#fca5a5',
        marginBottom: 16,
    },
    retryBtn: {
        background: 'transparent',
        color: '#edf6ff',
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        padding: '6px 14px',
        marginLeft: 10,
        fontSize: 14,
        cursor: 'pointer',
    },
    confirmText: {
        fontSize: 14,
        color: '#94a3b8',
    },
    confirmYes: {
        background: '#10b981',
        color: '#fff',
        border: 'none',
        borderRadius: 6,
        padding: '6px 14px',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    confirmNo: {
        background: 'transparent',
        color: '#94a3b8',
        border: '2px solid rgba(255,255,255,0.15)',
        borderRadius: 6,
        padding: '6px 14px',
        fontSize: 14,
        cursor: 'pointer',
    },

    // Create Trip
    createTripBtn: {
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        background: GRADIENTS.cyanAction,
        border: '2px dashed rgba(59, 130, 246, 0.3)',
        borderRadius: 12,
        padding: '20px 24px',
        cursor: 'pointer',
        textAlign: 'left',
        width: '100%',
    },
    createTripTitle: {
        fontSize: 16,
        fontWeight: 600,
        color: '#fff',
    },
    createTripSub: {
        fontSize: 14,
        color: '#94a3b8',
        marginTop: 2,
    },

    // Create Form
    createForm: {
        background: 'rgba(30, 58, 95, 0.3)',
        border: '2px solid rgba(59, 130, 246, 0.2)',
        borderRadius: 12,
        padding: 20,
        overflow: 'hidden',
    },
    formTitle: {
        fontSize: 18,
        fontWeight: 600,
        color: '#fff',
        margin: '0 0 16px',
    },
    formLabel: {
        display: 'block',
        fontSize: 14,
        fontWeight: 600,
        color: '#94a3b8',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        marginBottom: 6,
        marginTop: 12,
    },
    formInput: {
        width: '100%',
        background: 'rgba(0,0,0,0.2)',
        border: '2px solid rgba(255,255,255,0.1)',
        borderRadius: 8,
        padding: '10px 12px',
        color: '#fff',
        fontSize: 14,
        outline: 'none',
        boxSizing: 'border-box',
    },
    formActions: {
        display: 'flex',
        gap: 10,
        marginTop: 20,
    },
    formSubmitBtn: {
        background: GRADIENTS.cyanAction,
        color: '#edf6ff',
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        padding: '10px 24px',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    formCancelBtn: {
        background: 'transparent',
        color: '#94a3b8',
        border: '2px solid rgba(255,255,255,0.15)',
        borderRadius: 8,
        padding: '10px 24px',
        fontSize: 14,
        cursor: 'pointer',
    },

    // History
    historySection: {
        marginTop: 8,
    },
    historyTitle: {
        fontSize: 16,
        fontWeight: 600,
        color: '#fff',
        margin: '0 0 14px',
    },
    loadingPlaceholder: {
        color: '#9aaec3',
        fontSize: 14,
        textAlign: 'center',
        padding: 32,
    },
    emptyState: {
        color: '#9aaec3',
        fontSize: 14,
        textAlign: 'center',
        padding: 32,
        background: 'rgba(0,0,0,0.1)',
        borderRadius: 8,
    },

    // Trip Cards
    tripGrid: {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
    },
    tripCard: {
        width: '100%',
        textAlign: 'left',
        background: GRADIENTS.darkPanel,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 10,
        padding: 16,
        cursor: 'pointer',
        transition: 'border-color 0.2s',
    },
    tripCardHeader: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 10,
        marginBottom: 6,
    },
    tripCardName: {
        fontSize: 15,
        fontWeight: 600,
        color: '#fff',
        margin: 0,
        minWidth: 0,
        overflowWrap: 'anywhere',
    },
    tripCardPL: {
        fontSize: 16,
        fontWeight: 700,
    },
    tripCardMeta: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        fontSize: 14,
        color: '#94a3b8',
        marginBottom: 8,
    },
    tripCardFooter: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        fontSize: 14,
        color: '#9aaec3',
    },
    viewReportLink: {
        color: '#3b82f6',
        fontWeight: 500,
    },
};
