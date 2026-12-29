import { tourCalendarToday, tourStopRange, formatTourStopDates } from '../lib/poker-near-me/tourStopCalendar.mjs';
import { hostPoint, milesFrom } from '../lib/poker-near-me/localDiscovery.mjs';
import { useMemo } from 'react';

import { venueMatchesGameType, venueMatchesStakes } from '../components/poker-near-me/discoveryController.js';

export default function useTourMapStops({ tours, allVenuesForMap, userLocation, selectedCity, filters }) {
    const calendarDay = tourCalendarToday();
    return useMemo(() => { try {
        const today = new Date(calendarDay + 'T00:00:00');
        const currentYear = today.getFullYear();

        // ─── Resolve stop coordinates + host venue info by matching against real venue database ───
        function findStopCoords(stop) {
            const room = hostPoint(stop, allVenuesForMap);
            return room && {lat: room.latitude, lng: room.longitude,
                city: room.city, state: room.state, hostId: room.id, hostLogo: room.logo_url || stop.host_venue_logo_url || '', hostName: room.name || stop.host_venue_name || ''};
        }

        const tourPins = [];
        const seen = new Set();
        const effRad = String(filters.radius).toLowerCase() === 'any' ? Infinity : Number(filters.radius ?? 50);
        let centerLat = null, centerLng = null;
        if (userLocation) {
            centerLat = userLocation.lat; centerLng = userLocation.lng;
        } else if (selectedCity) {
            centerLat = selectedCity.latitude; centerLng = selectedCity.longitude;
        }

        const origin = {lat:centerLat, lng:centerLng};
        const inRange = row => {
            if (!userLocation && !selectedCity) return effRad === Infinity;
            if (!(effRad > 0)) return false;
            const distance = milesFrom(origin, row);
            return Number.isFinite(distance) && distance <= effRad;
        };
        const horizon = new Date(today);
        horizon.setDate(horizon.getDate() + 30);
        const horizonDay = [horizon.getFullYear(), String(horizon.getMonth()+1).padStart(2,'0'), String(horizon.getDate()).padStart(2,'0')].join('-');

        (tours || []).forEach(tour => {
            const allStops = [
                ...[currentYear - 1, currentYear, currentYear + 1].flatMap(year =>
                    [tour[`stops_${year}`], tour[`series_${year}`]].filter(Array.isArray).flat()),
                ...[tour.upcoming_series, tour.series, tour.stops].filter(Array.isArray).flat(),
            ];

            // Rank only resolved, local stops. A distant active stop must not
            // displace the next in-range stop of the same tour.
            let candidate;
            for (const stop of allStops) {
                const dates = tourStopRange(stop);
                if (!dates || dates.end < calendarDay || dates.start > horizonDay) continue;
                const resolved = findStopCoords(stop);
                if (!resolved || !inRange(resolved)) continue;
                if (!candidate || dates.start < candidate.start) {
                    candidate = {stop, resolved, start: dates.start, dates};
                }
            }
            if (!candidate) return;
            const {stop: activeStop, resolved, start} = candidate;
            const {lat, lng} = resolved;
            const distanceMi = userLocation || selectedCity ? milesFrom(origin, resolved) : null;

            // Dedupe by tour code (ONE pin per tour)
            if (seen.has(tour.tour_code)) return;
            seen.add(tour.tour_code);

            const isActive = start <= calendarDay;
            const location = activeStop.location || '';
            const locParts = location.split(',');
            const city = resolved.city || activeStop.city || locParts[0]?.trim() || '';
            const state = resolved.state || activeStop.state || locParts[1]?.trim() || '';

            // No offset — tour pin sits directly on the host venue.
            // The double-label pill + zIndexOffset: 500 ensures the tour takes visual precedence.

            tourPins.push({
                id: `tour-stop-${tour.tour_code}`,
                name: activeStop.name || `${tour.tour_name || tour.tour_code} - ${city}`,
                stop_name: activeStop.name || activeStop.venue || '',
                stop_venue: activeStop.venue || '',
                venue_type: 'tour_stop',
                tour_code: tour.tour_code,
                tour_name: tour.tour_name || tour.tour_code,
                logo_url: resolved.hostLogo || null,
                host_venue_id: resolved.hostId,
                host_venue_logo_url: resolved.hostLogo || '',
                host_venue_name: resolved.hostName || activeStop.venue || '',
                latitude: lat,
                longitude: lng,
                city,
                state,
                location,
                dates: formatTourStopDates(candidate.dates),
                buyin: activeStop.buyin,
                distance_mi: distanceMi,
                is_running: isActive,
                has_tournaments: true,
                // Lean TourCard data — only the fields TourCard.js reads, matching
                // exactly what the Tours tab passes so the card is identical.
                tour_card_data: {
                    tour_code: tour.tour_code,
                    tour_name: tour.tour_name || tour.tour_code,
                    logo_url: tour.logo_url,
                    tour_type: tour.tour_type || (isActive ? 'circuit' : 'regional'),
                    headquarters: activeStop.venue
                        ? `${activeStop.venue}${city ? ' - ' + city : ''}${state ? ', ' + state : ''}`
                        : location || '',
                    typical_buyins: tour.typical_buyins || null,
                    regions: Array.isArray(tour.regions) ? tour.regions : [],
                    established: tour.established || null,
                    upcoming_series: Array.isArray(tour.upcoming_series)
                        ? tour.upcoming_series
                        : [],
                    official_website: tour.official_website || tour.website || null,
                },
            });
        });

        const scopedRooms = allVenuesForMap.filter(inRange);

        // --- NEW: Deduplicate charity venues so they only show ONE pin (the "next" or primary event) ---
        const charityBestIds = new Set();
        const charityGroups = new Map();

        scopedRooms.forEach(v => {
            if (v.venue_type === 'charity' && v.name) {
                let bn = v.name.replace(/\s*\(.*\)/g, ''); // Remove parentheticals like (CCG Poker)
                bn = bn.split(' - ')[0]; // Em dash
                bn = bn.split(' - ')[0]; // En dash / Hyphen
                bn = bn.split(' @ ')[0];
                bn = bn.toLowerCase().trim();
                
                if (!charityGroups.has(bn)) {
                    charityGroups.set(bn, []);
                }
                charityGroups.get(bn).push(v);
            }
        });

        charityGroups.forEach(group => {
            if (group.length === 1) {
                charityBestIds.add(group[0].id);
            } else {
                // Sort to pick the "best" representation — data richness wins over stub records
                const sorted = group.sort((a, b) => {
                    // 1. Prefer venues with actual scrape data (games_offered, tournament_schedule)
                    const aRich = (a.games_offered && a.games_offered.length > 0) || (a.tournament_schedule && a.tournament_schedule.length > 0);
                    const bRich = (b.games_offered && b.games_offered.length > 0) || (b.tournament_schedule && b.tournament_schedule.length > 0);
                    if (aRich && !bRich) return -1;
                    if (bRich && !aRich) return 1;
                    // 2. Prefer complete scrape_status over empty/no_data
                    const statusRank = { complete: 0, verified: 1, scraped_verified: 2, no_data: 99 };
                    const aRank = statusRank[a.scrape_status] ?? 50;
                    const bRank = statusRank[b.scrape_status] ?? 50;
                    if (aRank !== bRank) return aRank - bRank;
                    // 3. Prefer high scrape_confidence
                    const confRank = { high: 0, medium: 1, low: 2, unverified: 99 };
                    const aC = confRank[a.scrape_confidence] ?? 50;
                    const bC = confRank[b.scrape_confidence] ?? 50;
                    if (aC !== bC) return aC - bC;
                    // 4. Highest trust_score, then higher id as final tiebreaker
                    if ((b.trust_score || 0) !== (a.trust_score || 0)) return (b.trust_score || 0) - (a.trust_score || 0);
                    return b.id - a.id;
                });
                charityBestIds.add(sorted[0].id);
            }
        });
        // -------------------------------------------------------------------------------------------------

        // Build copies so distance updates never mutate the shared directory.
        const filteredVenues = [];
        scopedRooms.forEach(v => {
            // Strip out parent tour/series metadata records (e.g. "Illinois Poker Championship")
            // These have coordinates but are NOT playable venues — they're tour containers
            if (v.venue_type === 'series' || v.venue_type === 'tour') return;

            // Charity deduplication (allow only ONE venue per charity brand)
            if (v.venue_type === 'charity' && v.id) {
                if (!charityBestIds.has(v.id)) return;
            }

            const distanceMi = userLocation || selectedCity ? milesFrom(origin, v) : v.distance_mi;
            filteredVenues.push({ ...v, distance_mi: distanceMi });
        });
        const combined = [...filteredVenues, ...tourPins];

        // Apply UI filters to BOTH arrays here so BOTH map feeds and list feeds are correctly filtered
        return combined.filter(v => {
            const isTour = v.venue_type === 'tour_stop' || v.venue_type === 'series';

            // Venue Type filter (symmetric card_room <-> poker_club equivalence)
            if (filters.venueType && filters.venueType !== 'all') {
                if (v.venue_type !== filters.venueType) {
                    const isCardClubPair =
                        (filters.venueType === 'card_room' && v.venue_type === 'poker_club') ||
                        (filters.venueType === 'poker_club' && v.venue_type === 'card_room');
                    if (!isCardClubPair && !(filters.venueType === 'tour_stop' && isTour)) {
                        return false;
                    }
                }
            }

            return venueMatchesGameType(v, filters.gameType) && venueMatchesStakes(v, filters.stakes);
        });
    } catch (err) {
        console.warn('[PNM] allVenuesWithTours crash - returning safe empty array:', err);
        return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [calendarDay, allVenuesForMap, tours, filters.radius, userLocation, selectedCity, filters.venueType, filters.gameType, filters.stakes]);
}
